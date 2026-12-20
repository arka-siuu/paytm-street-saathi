#!/usr/bin/env bash
# deploy/aws/down.sh stop     -> stop the server (disk, Elastic IP and CloudFront link kept; ~$5/month)
# deploy/aws/down.sh destroy  -> delete the server, disk, Elastic IP, CloudFront, SSH tunnel endpoint,
#                                firewalls, key pair and alarm ($0 afterwards)
source "$(dirname "$0")/common.sh"
MODE=${1:-stop}
ID=$(instance_id)
if [ "$MODE" = "stop" ]; then
  if [ -n "$ID" ]; then aws_ ec2 stop-instances --instance-ids $ID >/dev/null && aws_ ec2 wait instance-stopped --instance-ids $ID; fi
  echo "Stopped ${ID:-nothing}. Start again with deploy/aws/up.sh (same link)."
elif [ "$MODE" = "destroy" ]; then
  # CloudFront must be disabled and fully deployed before it can be deleted (a few minutes).
  DIST=$("$AWS" cloudfront list-distributions --query "DistributionList.Items[?Comment=='$NAME'].Id | [0]" --output text)
  if [ -n "$DIST" ] && [ "$DIST" != "None" ]; then
    "$AWS" cloudfront get-distribution-config --id "$DIST" --output json > /tmp/$NAME-cf-del.json
    python3 - /tmp/$NAME-cf-del.json <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); cfg = d["DistributionConfig"]; cfg["Enabled"] = False
json.dump(cfg, open(sys.argv[1] + ".cfg", "w")); open(sys.argv[1] + ".etag", "w").write(d["ETag"])
PY
    "$AWS" cloudfront update-distribution --id "$DIST" --if-match "$(cat /tmp/$NAME-cf-del.json.etag)" \
      --distribution-config "file:///tmp/$NAME-cf-del.json.cfg" >/dev/null || true
    echo "Disabling CloudFront $DIST (waits until AWS finishes)..."
    "$AWS" cloudfront wait distribution-deployed --id "$DIST"
    ETAG=$("$AWS" cloudfront get-distribution --id "$DIST" --query ETag --output text)
    "$AWS" cloudfront delete-distribution --id "$DIST" --if-match "$ETAG" && echo "Deleted CloudFront $DIST"
  fi
  if [ -n "$ID" ]; then aws_ ec2 terminate-instances --instance-ids $ID >/dev/null; aws_ ec2 wait instance-terminated --instance-ids $ID; fi
  for A in $(aws_ ec2 describe-addresses --filters "Name=tag:Project,Values=$NAME" --query 'Addresses[].AllocationId' --output text); do
    aws_ ec2 release-address --allocation-id "$A" && echo "Released Elastic IP $A"
  done
  for E in $(aws_ ec2 describe-instance-connect-endpoints --filters "Name=tag:Project,Values=$NAME" \
      --query 'InstanceConnectEndpoints[?State!=`delete-complete`].InstanceConnectEndpointId' --output text); do
    aws_ ec2 delete-instance-connect-endpoint --instance-connect-endpoint-id "$E" >/dev/null && echo "Deleting SSH tunnel endpoint $E"
    for _ in $(seq 1 30); do
      st=$(aws_ ec2 describe-instance-connect-endpoints --instance-connect-endpoint-ids "$E" --query 'InstanceConnectEndpoints[0].State' --output text 2>/dev/null || echo gone)
      { [ "$st" = "delete-complete" ] || [ "$st" = "gone" ]; } && break; sleep 10
    done
  done
  aws_ cloudwatch delete-alarms --alarm-names "$NAME-idle-stop" || true
  for g in "$NAME" "$NAME-eice"; do
    SG=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$g" --query 'SecurityGroups[0].GroupId' --output text)
    if [ "$SG" != "None" ]; then aws_ ec2 delete-security-group --group-id "$SG" 2>/dev/null || echo "Firewall $g still in use; retry destroy in a minute"; fi
  done
  aws_ ec2 delete-key-pair --key-name "$NAME" || true
  echo "Deleted the server and everything around it. The \$50 budget cap stays (free)."
else
  echo "usage: $0 stop|destroy"; exit 1
fi
