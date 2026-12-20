#!/usr/bin/env bash
# Monthly cost budget with email alerts at 50%, 80% and 100% (and 100% forecast). Two budgets are free.
# Usage: deploy/aws/budget.sh you@example.com [limit_usd=40]
source "$(dirname "$0")/common.sh"
EMAIL=${1:?email for alerts}; LIMIT=${2:-40}
ACCOUNT=$(aws_ sts get-caller-identity --query Account --output text)
# Credits are excluded so the alerts track real usage (which is what eats the credits).
aws_ budgets create-budget --account-id "$ACCOUNT" --budget "{
  \"BudgetName\": \"$NAME-monthly\", \"BudgetType\": \"COST\", \"TimeUnit\": \"MONTHLY\",
  \"BudgetLimit\": {\"Amount\": \"$LIMIT\", \"Unit\": \"USD\"},
  \"CostTypes\": {\"IncludeCredit\": false, \"IncludeRefund\": false}
}" --notifications-with-subscribers "[
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":50,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":80,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]},
  {\"Notification\":{\"NotificationType\":\"FORECASTED\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$EMAIL\"}]}
]"
echo "Budget $NAME-monthly: \$$LIMIT/month, alerts to $EMAIL"
