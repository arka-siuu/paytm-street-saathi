#!/usr/bin/env bash
# One spending cap that counts from today (not a monthly reset), with email alerts at 50%, 80%, 100%
# and when the forecast passes the cap. Usage counts before credits, i.e. what eats the credits.
# Usage: deploy/aws/budget.sh you@example.com [cap_usd=50]
source "$(dirname "$0")/common.sh"
EMAIL=${1:?email for alerts}; LIMIT=${2:-50}
ACCOUNT=$("$AWS" sts get-caller-identity --query Account --output text)
START=$(date -u +%Y-%m-%dT00:00:00Z)
"$AWS" budgets create-budget --region us-east-1 --account-id "$ACCOUNT" --budget "{
  \"BudgetName\": \"$NAME-total-cap\", \"BudgetType\": \"COST\", \"TimeUnit\": \"ANNUALLY\",
  \"TimePeriod\": {\"Start\": \"$START\"},
  \"BudgetLimit\": {\"Amount\": \"$LIMIT\", \"Unit\": \"USD\"},
  \"CostTypes\": {\"IncludeCredit\": false, \"IncludeRefund\": false}
}" --notifications-with-subscribers "[
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":50,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":80,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"FORECASTED\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]}
]"
echo "Budget $NAME-total-cap: \$$LIMIT from $START (12 months), alerts to $EMAIL"
