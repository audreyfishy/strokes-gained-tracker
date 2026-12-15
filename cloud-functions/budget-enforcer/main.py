import base64
import json
import os
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime
from google.cloud import run_v2
from google.api_core import exceptions


def stop_cloud_run(event, context):
    """
    予算アラートを受け取り、メール通知 + 必要なら Cloud Run を停止する

    Args:
        event: Pub/Subメッセージ
        context: イベントコンテキスト
    """
    # Pub/Subメッセージをデコード
    pubsub_message = base64.b64decode(event['data']).decode('utf-8')
    budget_notification = json.loads(pubsub_message)

    # 予算情報を取得
    cost_amount = float(budget_notification.get('costAmount', 0))
    budget_amount = float(budget_notification.get('budgetAmount', 0))
    budget_name = budget_notification.get('budgetDisplayName', 'SG Tracker')
    currency_code = budget_notification.get('currencyCode', 'JPY')
    alert_threshold_exceeded = budget_notification.get('alertThresholdExceeded', 0)

    print(f"Budget notification received: cost={cost_amount} {currency_code}, "
          f"budget={budget_amount} {currency_code}, threshold={alert_threshold_exceeded}")

    # 通知メール送信（常に送信）
    try:
        send_notification_email(
            cost=cost_amount,
            budget=budget_amount,
            currency=currency_code,
            budget_name=budget_name,
            threshold_percent=alert_threshold_exceeded,
        )
    except Exception as e:
        print(f"Failed to send email: {e}")
        # メール失敗はログだけ、処理は続ける

    # 予算の100%を超えた場合のみ Cloud Run を停止
    hard_limit = float(os.getenv('HARD_STOP_THRESHOLD', '100.0'))  # JPY
    if cost_amount >= hard_limit:
        _stop_cloud_run_service()
    else:
        print(f"Cloud Run not stopped. Current: ¥{cost_amount:.0f}, hard limit: ¥{hard_limit:.0f}")


def _stop_cloud_run_service():
    """Cloud Run サービスを停止（スケールゼロ）"""
    project_id = os.getenv('GCP_PROJECT_ID', 'sg-tracker-prod')
    service_name = os.getenv('CLOUD_RUN_SERVICE', 'sg-tracker-backend')
    region = os.getenv('CLOUD_RUN_REGION', 'asia-northeast1')

    try:
        client = run_v2.ServicesClient()
        service_path = f"projects/{project_id}/locations/{region}/services/{service_name}"

        print(f"Attempting to scale down service to 0: {service_path}")

        # サービスを取得して最大インスタンスを0に設定
        service = client.get_service(name=service_path)
        if service.template.annotations is None:
            service.template.annotations = {}
        service.template.annotations['autoscaling.knative.dev/maxScale'] = '0'

        update_request = run_v2.UpdateServiceRequest(service=service)
        operation = client.update_service(request=update_request)
        operation.result()

        print(f"Successfully scaled down Cloud Run service: {service_name}")

    except exceptions.NotFound:
        print(f"Service {service_name} not found. May already be stopped.")
    except Exception as e:
        print(f"Error stopping Cloud Run service: {str(e)}")
        raise


def send_notification_email(cost: float, budget: float, currency: str,
                             budget_name: str, threshold_percent: float):
    """
    Gmail SMTP を使って予算アラートメールを送信する

    環境変数:
        GMAIL_USER       - 送信元Gmailアドレス (例: bot@gmail.com)
        GMAIL_APP_PASSWORD - Gmailアプリパスワード (2段階認証用)
        ALERT_EMAIL_TO   - 送信先メールアドレス
    """
    gmail_user = os.getenv('GMAIL_USER', '')
    gmail_password = os.getenv('GMAIL_APP_PASSWORD', '')
    to_email = os.getenv('ALERT_EMAIL_TO', '')

    if not gmail_user or not gmail_password:
        print("GMAIL_USER or GMAIL_APP_PASSWORD not set. Skipping email.")
        return

    currency_symbol = '¥' if currency == 'JPY' else currency
    percent_used = (cost / budget * 100) if budget > 0 else 0
    now_jst = datetime.utcnow().strftime('%Y年%m月%d日 %H:%M') + ' (UTC)'

    subject = f"⚠️ SG Tracker 費用アラート: {currency_symbol}{cost:.0f} / {currency_symbol}{budget:.0f}"

    html_body = f"""
<html>
<body style="font-family: -apple-system, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: linear-gradient(135deg, #1a1a2e, #16213e); border-radius: 12px; padding: 30px; color: white;">
    <h1 style="margin: 0 0 8px; font-size: 24px;">⛳ SG Tracker</h1>
    <p style="margin: 0; opacity: 0.7; font-size: 14px;">費用アラート通知</p>
  </div>

  <div style="background: #fff8e1; border-left: 4px solid #f59e0b; padding: 16px 20px; margin: 20px 0; border-radius: 0 8px 8px 0;">
    <p style="margin: 0; font-weight: bold; color: #92400e; font-size: 16px;">
      ⚠️ 予算の {threshold_percent * 100:.0f}% を超えました
    </p>
  </div>

  <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
    <tr style="background: #f9fafb;">
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; font-weight: bold; color: #374151;">現在の費用</td>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; color: #dc2626; font-size: 20px; font-weight: bold;">
        {currency_symbol}{cost:.0f}
      </td>
    </tr>
    <tr>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; font-weight: bold; color: #374151;">予算上限</td>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; color: #374151;">
        {currency_symbol}{budget:.0f}
      </td>
    </tr>
    <tr style="background: #f9fafb;">
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; font-weight: bold; color: #374151;">使用率</td>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; color: #374151;">
        {percent_used:.1f}%
      </td>
    </tr>
    <tr>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; font-weight: bold; color: #374151;">プロジェクト</td>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; color: #374151;">{budget_name}</td>
    </tr>
    <tr style="background: #f9fafb;">
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; font-weight: bold; color: #374151;">通知時刻</td>
      <td style="padding: 12px 16px; border: 1px solid #e5e7eb; color: #374151;">{now_jst}</td>
    </tr>
  </table>

  <div style="background: #eff6ff; border-radius: 8px; padding: 16px 20px; margin: 20px 0;">
    <p style="margin: 0 0 8px; font-weight: bold; color: #1d4ed8;">📊 GCP コンソールで確認</p>
    <a href="https://console.cloud.google.com/billing" 
       style="color: #2563eb; text-decoration: none; font-size: 14px;">
      → https://console.cloud.google.com/billing
    </a>
  </div>

  <p style="color: #9ca3af; font-size: 12px; text-align: center; margin-top: 24px;">
    このメールは SG Tracker Budget Enforcer が自動送信しました
  </p>
</body>
</html>
"""

    text_body = (
        f"SG Tracker 費用アラート\n\n"
        f"現在の費用: {currency_symbol}{cost:.0f}\n"
        f"予算上限: {currency_symbol}{budget:.0f}\n"
        f"使用率: {percent_used:.1f}%\n"
        f"通知時刻: {now_jst}\n\n"
        f"GCP コンソール: https://console.cloud.google.com/billing\n"
    )

    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = gmail_user
    msg['To'] = to_email
    msg.attach(MIMEText(text_body, 'plain', 'utf-8'))
    msg.attach(MIMEText(html_body, 'html', 'utf-8'))

    with smtplib.SMTP_SSL('smtp.gmail.com', 465) as server:
        server.login(gmail_user, gmail_password)
        server.sendmail(gmail_user, to_email, msg.as_string())

    print(f"Alert email sent to {to_email}: cost={currency_symbol}{cost:.0f}")
