#!/usr/bin/env bash
# Launch (or restart) one small server and deploy the app with HTTPS.
# Usage: deploy/aws/up.sh            # app only
#        METRICS=1 GRAFANA_PASSWORD=... deploy/aws/up.sh   # + Prometheus/Grafana
source "$(dirname "$0")/common.sh"
"$AWS" sts get-caller-identity --query Arn --output text >/dev/null || { echo "Log in first: aws configure"; exit 1; }

ID=$(instance_id)
if [ -z "$ID" ]; then
  # Key pair (private key stays on this laptop)
  if [ ! -f "$KEY_FILE" ]; then
    mkdir -p "$(dirname "$KEY_FILE")"
    aws_ ec2 create-key-pair --key-name "$NAME" --key-type ed25519 --query KeyMaterial --output text > "$KEY_FILE"
    chmod 600 "$KEY_FILE"
  fi
  # Firewall: SSH only from this laptop's IP, web from anywhere
  VPC=$(aws_ ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
  SG=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$NAME" --query 'SecurityGroups[0].GroupId' --output text)
  if [ "$SG" = "None" ]; then
    SG=$(aws_ ec2 create-security-group --group-name "$NAME" --description "Street Saathi web + ssh" --vpc-id "$VPC" \
      --tag-specifications "ResourceType=security-group,Tags=[{Key=Project,Value=$NAME}]" --query GroupId --output text)
    MYIP=$(curl -fs https://checkip.amazonaws.com)
    aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr "$MYIP/32" >/dev/null
    aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 80 --cidr 0.0.0.0/0 >/dev/null
    aws_ ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 443 --cidr 0.0.0.0/0 >/dev/null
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
  [ "$STATE" = "stopped" ] && aws_ ec2 start-instances --instance-ids "$ID" >/dev/null && echo "Starting $ID"
fi
aws_ ec2 wait instance-running --instance-ids "$ID"

# Safety net: stop the server automatically after 3 hours of near-zero CPU (EC2 alarm actions are free).
aws_ cloudwatch put-metric-alarm --alarm-name "$NAME-idle-stop" --namespace AWS/EC2 --metric-name CPUUtilization \
  --dimensions Name=InstanceId,Value="$ID" --statistic Average --period 3600 --evaluation-periods 3 \
  --threshold 2 --comparison-operator LessThanThreshold --treat-missing-data notBreaching \
  --alarm-actions "arn:aws:automate:$REGION:ec2:stop"

IP=$(public_ip "$ID"); SITE="$(echo "$IP" | tr . -).sslip.io"
SSH="ssh -i $KEY_FILE -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 ubuntu@$IP"
echo "Waiting for SSH and Docker on $IP ..."
for _ in $(seq 1 60); do $SSH 'command -v docker >/dev/null && docker info >/dev/null 2>&1' 2>/dev/null && break; sleep 10; done

# Ship the committed code (no GitHub credentials needed on the server) and the keys file.
(cd "$ROOT" && git archive --format=tar HEAD) | $SSH 'mkdir -p ~/app && tar -x -C ~/app'
scp -i "$KEY_FILE" -q "$ROOT/.env" "ubuntu@$IP:app/.env" && $SSH 'chmod 600 ~/app/.env'
PROFILE=""; GP=$(head -c 18 /dev/urandom | base64 | tr -d '/+=')   # unused unless metrics are on
if [ "${METRICS:-0}" = "1" ]; then
  PROFILE="--profile metrics"; GP=${GRAFANA_PASSWORD:?set GRAFANA_PASSWORD for Grafana}
fi
$SSH "cd ~/app && SITE=$SITE GRAFANA_PASSWORD='$GP' docker compose $PROFILE up -d --build"
echo
echo "App:      https://$SITE"
[ -n "$PROFILE" ] && echo "Grafana:  https://grafana.$SITE  (admin / your GRAFANA_PASSWORD)"
echo "Stop:     deploy/aws/down.sh stop     (keeps data, ~\$5/month while stopped)"
echo "Delete:   deploy/aws/down.sh destroy  (removes everything, \$0)"
