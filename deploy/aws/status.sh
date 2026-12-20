#!/usr/bin/env bash
# What is running, and this month's AWS cost so far (Cost Explorer: ~$0.01 per call).
source "$(dirname "$0")/common.sh"
aws_ ec2 describe-instances --filters "Name=tag:Project,Values=$NAME" \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name,PublicIpAddress,LaunchTime]' --output table
DIST=$("$AWS" cloudfront list-distributions --query "DistributionList.Items[?Comment=='$NAME'].[DomainName,Status]" --output text 2>/dev/null)
[ -n "$DIST" ] && echo "Link: https://$(echo "$DIST" | cut -f1)  (CloudFront: $(echo "$DIST" | cut -f2))"
START=$(date +%Y-%m-01); END=$(date -d tomorrow +%Y-%m-%d)
"$AWS" ce get-cost-and-usage --time-period Start=$START,End=$END --granularity MONTHLY --metrics UnblendedCost \
  --query 'ResultsByTime[0].Total.UnblendedCost' --output text 2>/dev/null | awk '{printf "Month to date (before credits): $%.2f\n", $1}' || true
