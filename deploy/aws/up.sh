#!/usr/bin/env bash
# Launch (or restart) one small server and deploy the app.
#
# Default (CDN=1): the site is served at https://<id>.cloudfront.net with Amazon's certificate, so it opens
# on strict office/college networks that block new or wildcard-DNS sites. The server keeps one fixed
# Elastic IP (same price as the public IP it already has), so the link survives stop/start, and only
# CloudFront may reach it on port 80. CloudFront's always-free tier (1 TB, 10M requests/month) covers a demo.
# CDN=0: the older direct mode, https://<ip>.sslip.io with Let's Encrypt.
#
# If this network blocks SSH, deployment tunnels SSH through an EC2 Instance Connect Endpoint (HTTPS to
# the AWS API; free; needs your AWS login), so nothing extra is opened to the internet.
#
# Usage: deploy/aws/up.sh            # app only
#        METRICS=1 GRAFANA_PASSWORD=... deploy/aws/up.sh   # + Prometheus/Grafana (direct mode only)
source "$(dirname "$0")/common.sh"
CDN=${CDN:-1}
"$AWS" sts get-caller-identity --query Arn --output text >/dev/null || { echo "Log in first: aws login"; exit 1; }

ID=$(instance_id)
SG=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$NAME" --query 'SecurityGroups[0].GroupId' --output text)
if [ -z "$ID" ]; then
  # Key pair (private key stays on this laptop)
  if [ ! -f "$KEY_FILE" ]; then
    mkdir -p "$(dirname "$KEY_FILE")"
    aws_ ec2 create-key-pair --key-name "$NAME" --key-type ed25519 --query KeyMaterial --output text > "$KEY_FILE"
    chmod 600 "$KEY_FILE"
  fi
  # Firewall: SSH only from this laptop's IP; web ports are set below per mode
  VPC=$(aws_ ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
  if [ "$SG" = "None" ]; then
    SG=$(aws_ ec2 create-security-group --group-name "$NAME" --description "Street Saathi web + ssh" --vpc-id "$VPC" \
      --tag-specifications "ResourceType=security-group,Tags=[{Key=Project,Value=$NAME}]" --query GroupId --output text)
    MYIP=$(curl -fs https://checkip.amazonaws.com)
    aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr "$MYIP/32" >/dev/null
  fi
  AMI=$(aws_ ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id --query Parameter.Value --output text)
  ID=$(aws_ ec2 run-instances --image-id "$AMI" --instance-type "$TYPE" --key-name "$NAME" --security-group-ids "$SG" \
    --block-device-mappings '[{"DeviceName":"/dev/sda1","Ebs":{"VolumeSize":20,"VolumeType":"gp3","DeleteOnTermination":true}}]' \
    --metadata-options HttpTokens=required --instance-initiated-shutdown-behavior stop \
    --user-data "$(printf '#!/bin/bash\ncurl -fsSL https://get.docker.com | sh\nusermod -aG docker ubuntu\n')" \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NAME},{Key=Project,Value=$NAME}]" "ResourceType=volume,Tags=[{Key=Project,Value=$NAME}]" \
    --query 'Instances[0].InstanceId' --output text)
  echo "Launched $ID ($TYPE in $REGION)"
else
  STATE=$(aws_ ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].State.Name' --output text)
  if [ "$STATE" = "stopped" ]; then aws_ ec2 start-instances --instance-ids "$ID" >/dev/null; echo "Starting $ID"; fi
fi
aws_ ec2 wait instance-running --instance-ids "$ID"

# Safety net: stop the server automatically after 3 hours of near-zero CPU (EC2 alarm actions are free).
aws_ cloudwatch put-metric-alarm --alarm-name "$NAME-idle-stop" --namespace AWS/EC2 --metric-name CPUUtilization \
  --dimensions Name=InstanceId,Value="$ID" --statistic Average --period 3600 --evaluation-periods 3 \
  --threshold 2 --comparison-operator LessThanThreshold --treat-missing-data notBreaching \
  --alarm-actions "arn:aws:automate:$REGION:ec2:stop"

# Fixed address: one Elastic IP, tagged, kept across stop/start.
ALLOC=$(aws_ ec2 describe-addresses --filters "Name=tag:Project,Values=$NAME" --query 'Addresses[0].AllocationId' --output text)
if [ "$ALLOC" = "None" ]; then
  ALLOC=$(aws_ ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Project,Value=$NAME}]" \
    --query AllocationId --output text)
fi
aws_ ec2 associate-address --instance-id "$ID" --allocation-id "$ALLOC" >/dev/null
sleep 5
IP=$(public_ip "$ID")
DNS=$(aws_ ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].PublicDnsName' --output text)

# ---- SSH: direct if this network allows it, otherwise through an EC2 Instance Connect Endpoint
SSH_OPTS=(-i "$KEY_FILE" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20 -o ServerAliveInterval=30)
HOST="$IP"
if ! timeout 8 bash -c "</dev/tcp/$IP/22" 2>/dev/null; then
  echo "Direct SSH is blocked on this network; using an EC2 Instance Connect Endpoint tunnel."
  SUBNET=$(aws_ ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].SubnetId' --output text)
  VPC=$(aws_ ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].VpcId' --output text)
  EICE_SG=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$NAME-eice" --query 'SecurityGroups[0].GroupId' --output text)
  if [ "$EICE_SG" = "None" ]; then
    EICE_SG=$(aws_ ec2 create-security-group --group-name "$NAME-eice" --description "Street Saathi SSH tunnel endpoint" --vpc-id "$VPC" \
      --tag-specifications "ResourceType=security-group,Tags=[{Key=Project,Value=$NAME}]" --query GroupId --output text)
  fi
  aws_ ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    "IpProtocol=tcp,FromPort=22,ToPort=22,UserIdGroupPairs=[{GroupId=$EICE_SG}]" >/dev/null 2>&1 || true
  EICE=$(aws_ ec2 describe-instance-connect-endpoints --filters "Name=tag:Project,Values=$NAME" \
    --query 'InstanceConnectEndpoints[?State!=`delete-complete`]|[0].InstanceConnectEndpointId' --output text)
  if [ "$EICE" = "None" ] || [ -z "$EICE" ]; then
    EICE=$(aws_ ec2 create-instance-connect-endpoint --subnet-id "$SUBNET" --security-group-ids "$EICE_SG" \
      --tag-specifications "ResourceType=instance-connect-endpoint,Tags=[{Key=Project,Value=$NAME}]" \
      --query 'InstanceConnectEndpoint.InstanceConnectEndpointId' --output text)
  fi
  for _ in $(seq 1 60); do
    st=$(aws_ ec2 describe-instance-connect-endpoints --instance-connect-endpoint-ids "$EICE" --query 'InstanceConnectEndpoints[0].State' --output text)
    [ "$st" = "create-complete" ] && break; sleep 10
  done
  SSH_OPTS+=(-o "ProxyCommand=$AWS ec2-instance-connect open-tunnel --instance-id $ID --region $REGION")
  HOST="$ID"
fi
ssh_() { ssh "${SSH_OPTS[@]}" "ubuntu@$HOST" "$@"; }

echo "Waiting for SSH and Docker on $ID ..."
for _ in $(seq 1 60); do ssh_ 'command -v docker >/dev/null && docker info >/dev/null 2>&1' 2>/dev/null && break; sleep 10; done

# Ship the committed code (no GitHub credentials needed on the server) and the keys file.
(cd "$ROOT" && git archive --format=tar HEAD) | ssh_ 'rm -rf ~/app.new && mkdir -p ~/app.new && tar -x -C ~/app.new && rsync -a --delete --exclude .env ~/app.new/ ~/app/ 2>/dev/null || cp -a ~/app.new/. ~/app/'
scp "${SSH_OPTS[@]}" -q "$ROOT/.env" "ubuntu@$HOST:app/.env" && ssh_ 'chmod 600 ~/app/.env'
PROFILE=""; GP=$(head -c 18 /dev/urandom | base64 | tr -d '/+=')   # unused unless metrics are on
if [ "${METRICS:-0}" = "1" ]; then
  PROFILE="--profile metrics"; GP=${GRAFANA_PASSWORD:?set GRAFANA_PASSWORD for Grafana}
fi

if [ "$CDN" = "1" ]; then
  ssh_ "cd ~/app && CADDYFILE=Caddyfile.cdn SITE=:80 GRAFANA_PASSWORD='$GP' docker compose $PROFILE up -d --build --remove-orphans"

  # Only CloudFront may reach port 80; nothing else is open to the web.
  PL=$(aws_ ec2 describe-managed-prefix-lists --filters Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing \
    --query 'PrefixLists[0].PrefixListId' --output text)
  aws_ ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    "IpProtocol=tcp,FromPort=80,ToPort=80,PrefixListIds=[{PrefixListId=$PL}]" >/dev/null 2>&1 || true
  for port in 80 443; do
    aws_ ec2 revoke-security-group-ingress --group-id "$SG" --protocol tcp --port "$port" --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
  done

  # CloudFront in front: HTTPS with Amazon's certificate; caching off so every request reaches the app.
  DIST=$("$AWS" cloudfront list-distributions --query "DistributionList.Items[?Comment=='$NAME'].Id | [0]" --output text)
  ORIGIN_CFG="{\"Id\":\"$NAME-origin\",\"DomainName\":\"$DNS\",\"CustomOriginConfig\":{\"HTTPPort\":80,\"HTTPSPort\":443,\"OriginProtocolPolicy\":\"http-only\",\"OriginReadTimeout\":60,\"OriginKeepaliveTimeout\":5,\"OriginSslProtocols\":{\"Quantity\":1,\"Items\":[\"TLSv1.2\"]}}}"
  if [ "$DIST" = "None" ] || [ -z "$DIST" ]; then
    cat > /tmp/$NAME-cf.json <<EOF
{"DistributionConfig":{"CallerReference":"$NAME-$(date +%s)","Comment":"$NAME","Enabled":true,"PriceClass":"PriceClass_200","HttpVersion":"http2and3",
 "Origins":{"Quantity":1,"Items":[$ORIGIN_CFG]},
 "DefaultCacheBehavior":{"TargetOriginId":"$NAME-origin","ViewerProtocolPolicy":"redirect-to-https","Compress":true,
   "AllowedMethods":{"Quantity":7,"Items":["GET","HEAD","OPTIONS","PUT","POST","PATCH","DELETE"],"CachedMethods":{"Quantity":2,"Items":["GET","HEAD"]}},
   "CachePolicyId":"4135ea2d-6df8-44a3-9df3-4b5a84be39ad","OriginRequestPolicyId":"b689b0a8-53d0-40ab-baf2-68738e2966ac"}},
 "Tags":{"Items":[{"Key":"Project","Value":"$NAME"}]}}
EOF
    DIST=$("$AWS" cloudfront create-distribution-with-tags --distribution-config-with-tags "file:///tmp/$NAME-cf.json" --query Distribution.Id --output text)
    echo "Created CloudFront distribution $DIST (takes a few minutes to go live)"
  else
    # Keep the origin pointed at this server (its public DNS follows the Elastic IP).
    "$AWS" cloudfront get-distribution-config --id "$DIST" --output json > /tmp/$NAME-cf-cur.json
    python3 - "$DNS" "/tmp/$NAME-cf-cur.json" <<'PY'
import json, sys
dns, path = sys.argv[1], sys.argv[2]
d = json.load(open(path))
cfg = d["DistributionConfig"]
cfg["Origins"]["Items"][0]["DomainName"] = dns
json.dump(cfg, open(path + ".cfg", "w"))
open(path + ".etag", "w").write(d["ETag"])
PY
    "$AWS" cloudfront update-distribution --id "$DIST" --if-match "$(cat /tmp/$NAME-cf-cur.json.etag)" \
      --distribution-config "file:///tmp/$NAME-cf-cur.json.cfg" >/dev/null
  fi
  CF=$("$AWS" cloudfront get-distribution --id "$DIST" --query Distribution.DomainName --output text)
  echo
  echo "App:      https://$CF"
else
  aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 80 --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
  aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 443 --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
  SITE="$(echo "$IP" | tr . -).sslip.io"
  ssh_ "cd ~/app && SITE=$SITE GRAFANA_PASSWORD='$GP' docker compose $PROFILE up -d --build --remove-orphans"
  echo
  echo "App:      https://$SITE"
  [ -n "$PROFILE" ] && echo "Grafana:  https://grafana.$SITE  (admin / your GRAFANA_PASSWORD)"
fi
echo "Stop:     deploy/aws/down.sh stop     (keeps data and the link; ~\$5/month while stopped)"
echo "Delete:   deploy/aws/down.sh destroy  (removes everything, \$0)"
