#!/bin/bash
# budget-enforcer Cloud Function のデプロイスクリプト
# 使用前に: Gmail アプリパスワードを Secret Manager に設定済みであること

set -e

PROJECT_ID="your-project-id"
REGION="asia-northeast1"
FUNCTION_NAME="budget-enforcer"
TOPIC="projects/${PROJECT_ID}/topics/budget-alerts"

echo "🚀 Deploying Budget Enforcer Cloud Function..."
echo "   Project: ${PROJECT_ID}"
echo "   Region:  ${REGION}"
echo "   Topic:   ${TOPIC}"
echo ""

cd "$(dirname "$0")"

gcloud functions deploy ${FUNCTION_NAME} \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --runtime=python311 \
  --trigger-topic=budget-alerts \
  --entry-point=stop_cloud_run \
  --memory=256MB \
  --timeout=120s \
  --set-env-vars="GCP_PROJECT_ID=${PROJECT_ID},CLOUD_RUN_SERVICE=sg-tracker-backend,CLOUD_RUN_REGION=${REGION},HARD_STOP_THRESHOLD=100,ALERT_EMAIL_TO=${ALERT_EMAIL_TO:?set ALERT_EMAIL_TO}" \
  --set-secrets="GMAIL_USER=gmail-sender-user:latest,GMAIL_APP_PASSWORD=gmail-app-password:latest" \
  --gen2 \
  2>&1

echo ""
echo "✅ Cloud Function deployed successfully!"
echo ""
echo "📋 Next steps:"
echo "   1. Make sure gmail-app-password secret is set:"
echo "      echo -n 'YOUR_APP_PASSWORD' | gcloud secrets versions add gmail-app-password --project=${PROJECT_ID} --data-file=-"
echo ""
echo "   2. Test by publishing a mock message:"
echo "      gcloud pubsub topics publish budget-alerts \\"
echo "        --project=${PROJECT_ID} \\"
echo "        --message='{\"costAmount\":55,\"budgetAmount\":50,\"currencyCode\":\"JPY\",\"budgetDisplayName\":\"SG Tracker Budget Alert 50JPY\",\"alertThresholdExceeded\":1.0}'"
