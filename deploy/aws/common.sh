# Shared settings for the AWS scripts. Everything we create is tagged Project=street-saathi.
set -euo pipefail
export AWS_PAGER=""
AWS=${AWS:-$(command -v aws || echo "$HOME/.local/bin/aws")}
REGION=${REGION:-ap-south-1}
TYPE=${TYPE:-t4g.small}
NAME=street-saathi
KEY_FILE=${KEY_FILE:-$HOME/.ssh/street-saathi.pem}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
aws_() { "$AWS" --region "$REGION" "$@"; }
instance_id() {
  aws_ ec2 describe-instances --filters "Name=tag:Project,Values=$NAME" \
    "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[].Instances[].InstanceId' --output text
}
public_ip() { aws_ ec2 describe-instances --instance-ids "$1" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text; }
