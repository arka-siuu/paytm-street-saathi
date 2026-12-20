#!/usr/bin/env bash
# deploy/aws/down.sh stop     -> stop the server (disk + IP kept, ~$5/month)
# deploy/aws/down.sh destroy  -> delete the server, its disk, firewall, key pair and alarm ($0 afterwards)
source "$(dirname "$0")/common.sh"
MODE=${1:-stop}
ID=$(instance_id)
if [ "$MODE" = "stop" ]; then
  [ -n "$ID" ] && aws_ ec2 stop-instances --instance-ids $ID >/dev/null && aws_ ec2 wait instance-stopped --instance-ids $ID
  echo "Stopped ${ID:-nothing}"
elif [ "$MODE" = "destroy" ]; then
  if [ -n "$ID" ]; then aws_ ec2 terminate-instances --instance-ids $ID >/dev/null; aws_ ec2 wait instance-terminated --instance-ids $ID; fi
  aws_ cloudwatch delete-alarms --alarm-names "$NAME-idle-stop" || true
  SG=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$NAME" --query 'SecurityGroups[0].GroupId' --output text)
  [ "$SG" != "None" ] && aws_ ec2 delete-security-group --group-id "$SG"
  aws_ ec2 delete-key-pair --key-name "$NAME" || true
  echo "Deleted instance ${ID:-none}, firewall, key pair and alarm. (The budget alarm is kept; it costs nothing.)"
else
  echo "usage: $0 stop|destroy"; exit 1
fi
