"""
Seleniumを使用したショット入力・保存の統合テスト

使用方法:
    python test_shot_save.py
"""

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException
import time
import os
from datetime import datetime

# 設定
BASE_URL = os.getenv("BASE_URL", "http://localhost:5173")
TEST_EMAIL = os.getenv("TEST_EMAIL", "test@sgtracker.com")
TEST_PASSWORD = os.getenv("TEST_PASSWORD", "TestPassword123!")
SCREENSHOT_DIR = "/tmp/selenium_screenshots"

# スクリーンショット保存ディレクトリの作成
os.makedirs(SCREENSHOT_DIR, exist_ok=True)


class ShotInputTest:
    """ショット入力テストクラス"""
    
    def __init__(self, headless=False):
        """初期化"""
        options = webdriver.ChromeOptions()
        if headless:
            options.add_argument("--headless")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--window-size=1920,1080")
        
        self.driver = webdriver.Chrome(options=options)
        self.wait = WebDriverWait(self.driver, 15)
        self.test_start_time = datetime.now().strftime("%Y%m%d_%H%M%S")
        
    def save_screenshot(self, name):
        """スクリーンショットを保存"""
        filename = f"{SCREENSHOT_DIR}/{self.test_start_time}_{name}.png"
        self.driver.save_screenshot(filename)
        print(f"   📸 Screenshot: {filename}")
        return filename
        
    def login(self):
        """ログイン"""
        print("\n=== Step 1: Login ===")
        self.driver.get(BASE_URL)
        time.sleep(2)
        self.save_screenshot("01_login_page")
        
        # メールとパスワードを入力
        email_input = self.wait.until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "input[type='email']"))
        )
        password_input = self.driver.find_element(By.CSS_SELECTOR, "input[type='password']")
        
        email_input.clear()
        email_input.send_keys(TEST_EMAIL)
        password_input.clear()
        password_input.send_keys(TEST_PASSWORD)
        
        print(f"   Email: {TEST_EMAIL}")
        print(f"   Password: {'*' * len(TEST_PASSWORD)}")
        self.save_screenshot("02_credentials_entered")
        
        # ログインボタンをクリック
        login_button = self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']")
        login_button.click()
        
        # ログイン完了を待つ（最大15秒）
        for i in range(15):
            time.sleep(1)
            current_url = self.driver.current_url
            print(f"   [{i+1}] URL: {current_url}")
            
            # コンソールログを確認
            if i == 2:  # 3秒後にログを確認
                logs = self.driver.get_log('browser')
                for log in logs[-5:]:
                    level = log.get('level', '')
                    message = log.get('message', '')
                    if 'SEVERE' in level or 'ERROR' in level:
                        print(f"      ❌ Console Error: {message[:200]}")
            
            if '/login' not in current_url:
                break
        
        if '/login' in self.driver.current_url:
            print("   ⚠️ ログインに失敗しました。ページに留まっています。")
            # エラーメッセージがあれば表示
            try:
                error_msg = self.driver.find_element(By.CSS_SELECTOR, '.error-message, .alert, [role="alert"]')
                print(f"   Error: {error_msg.text}")
            except:
                pass
        
        print(f"   ✅ Current URL: {self.driver.current_url}")
        self.save_screenshot("03_after_login")
        
    def navigate_to_tracker(self, round_id):
        """トラッカーページに移動"""
        print(f"\n=== Step 2: Navigate to Tracker (Round: {round_id}) ===")
        
        tracker_url = f"{BASE_URL}/rounds/{round_id}/tracker"
        self.driver.get(tracker_url)
        time.sleep(3)
        
        print(f"   Current URL: {self.driver.current_url}")
        self.save_screenshot("04_tracker_page")
        
        # トラッカーページが表示されているか確認
        if '/login' in self.driver.current_url:
            raise Exception("❌ ログインページにリダイレクトされました。認証に問題があります。")
        
        if '/tracker' not in self.driver.current_url:
            raise Exception(f"❌ トラッカーページに遷移できませんでした: {self.driver.current_url}")
        
        print("   ✅ トラッカーページに到達")
        
    def input_shot(self, club="DW", distance=150, lie="Fairway"):
        """ショットを入力"""
        print(f"\n=== Step 3: Input Shot (Club: {club}, Distance: {distance}, Lie: {lie}) ===")
        
        # ページが完全に読み込まれるまで待つ
        time.sleep(2)
        
        # 現在のショット数を取得（ベースライン）
        shot_items_before = self.driver.find_elements(By.CSS_SELECTOR, ".shot-item, .shot-record, .shot-history-item, li")
        print(f"   現在のショット数: {len(shot_items_before)}")
        
        # クラブを選択
        print(f"   クラブを選択: {club}")
        club_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button")
        club_btn = None
        for btn in club_buttons:
            if club.upper() in btn.text.upper():
                club_btn = btn
                break
        
        if club_btn:
            # JavaScriptで直接クリック（重なっている要素を回避）
            self.driver.execute_script("arguments[0].click();", club_btn)
            print(f"   ✅ {club} を選択")
            time.sleep(0.5)
        else:
            print(f"   ⚠️ {club} ボタンが見つかりません")
        
        self.save_screenshot("05_club_selected")
        
        # 距離を入力（数値パッドを使用）
        print(f"   距離を入力: {distance}y")
        distance_str = str(distance)
        
        # 数値パッドのボタンを探す
        num_pad_buttons = self.driver.find_elements(By.CSS_SELECTOR, ".num-btn")
        if num_pad_buttons:
            print(f"   数値パッドが見つかりました: {len(num_pad_buttons)}個のボタン")
            
            # まず既存の値をクリア（バックスペースを3回押す）
            backspace_btn = None
            for btn in num_pad_buttons:
                if '⌫' in btn.text or 'backspace' in btn.get_attribute('class'):
                    backspace_btn = btn
                    break
            
            if backspace_btn:
                print("   既存の値をクリア中...")
                for _ in range(5):  # 5回押して確実にクリア
                    self.driver.execute_script("arguments[0].click();", backspace_btn)
                    time.sleep(0.1)
            
            # 各桁をクリック
            for digit in distance_str:
                for btn in num_pad_buttons:
                    if btn.text == digit:
                        self.driver.execute_script("arguments[0].click();", btn)
                        time.sleep(0.2)
                        break
            
            print(f"   ✅ 距離を{distance}yに設定（数値パッド使用）")
            time.sleep(0.5)
        else:
            print("   ⚠️ 数値パッドが見つかりません")
        
        self.save_screenshot("06_distance_entered")
        
        # ライを選択
        print(f"   ライを選択: {lie}")
        lie_labels = self.driver.find_elements(By.CSS_SELECTOR, "label.lie-btn")
        print(f"   見つかったライラベル: {len(lie_labels)}個")
        
        lie_btn = None
        for label in lie_labels:
            if lie.upper() in label.text.upper():
                lie_btn = label
                break
        
        if lie_btn:
            # JavaScriptで直接クリック
            self.driver.execute_script("arguments[0].click();", lie_btn)
            print(f"   ✅ {lie} を選択")
            time.sleep(0.5)
        else:
            print(f"   ⚠️ {lie} ラベルが見つかりません")
            # デバッグ: 利用可能なライを表示
            for label in lie_labels[:5]:
                print(f"      - {label.text[:50]}")
        
        self.save_screenshot("07_lie_selected")
        
        # ショットを記録ボタンをクリック
        print("   ショットを記録...")
        submit_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button[type='submit'], .btn-submit")
        submit_btn = None
        for btn in submit_buttons:
            btn_text = btn.text.upper()
            if 'ショット' in btn.text or 'SHOT' in btn_text or '記録' in btn.text:
                submit_btn = btn
                break
        
        if submit_btn:
            # フォームの状態を確認
            print("   フォームの状態を確認中...")
            try:
                # JavaScriptでフォームの値を取得
                club_value = self.driver.execute_script("""
                    const clubBtn = document.querySelector('.club-btn.active');
                    return clubBtn ? clubBtn.textContent : 'none';
                """)
                lie_value = self.driver.execute_script("""
                    const lieRadio = document.querySelector('input[name="lie"]:checked');
                    return lieRadio ? lieRadio.value : 'none';
                """)
                distance_value = self.driver.execute_script("""
                    const distanceDisplay = document.querySelector('.distance-display-box');
                    return distanceDisplay ? distanceDisplay.textContent : 'none';
                """)
                
                print(f"      Club: {club_value}")
                print(f"      Lie: {lie_value}")
                print(f"      Distance: {distance_value}")
            except:
                print("      ⚠️ フォームの状態確認に失敗")
            
            self.save_screenshot("08_before_submit")
            
            # フォームを直接送信
            form = self.driver.find_element(By.CSS_SELECTOR, "form.shot-form-compact")
            if form:
                self.driver.execute_script("arguments[0].submit();", form)
                print("   ✅ フォームを送信しました（直接submit）")
            else:
                # フォームが見つからない場合はボタンをクリック
                self.driver.execute_script("arguments[0].click();", submit_btn)
                print("   ✅ ショット記録ボタンをクリック")
            
            # 送信後の待機
            time.sleep(3)
            self.save_screenshot("09_after_submit")
            
            # 送信後のコンソールログを確認
            print("   送信後のコンソールログを確認...")
            logs = self.driver.get_log('browser')
            recent_logs = logs[-10:]  # 最新10件
            for log in recent_logs:
                level = log.get('level', '')
                message = log.get('message', '')
                if 'SEVERE' in level or 'ERROR' in level or 'shots' in message:
                    print(f"      {level}: {message[:200]}")
            
            # ショット数が増えたか確認
            shot_items_after = self.driver.find_elements(By.CSS_SELECTOR, ".shot-item, .shot-record, .shot-history-item, li")
            print(f"   送信後のショット数: {len(shot_items_after)}")
            
            if len(shot_items_after) > len(shot_items_before):
                print("   ✅ ショットが追加されました！")
                return True
            else:
                print("   ⚠️ ショット数が増えていません")
                return False
        else:
            print("   ❌ ショット記録ボタンが見つかりません")
            return False
    
    def check_console_logs(self):
        """ブラウザコンソールのエラーを確認"""
        print("\n=== Step 4: Check Console Logs ===")
        logs = self.driver.get_log('browser')
        
        errors = []
        warnings = []
        
        for log in logs:
            level = log.get('level', 'INFO')
            message = log.get('message', '')
            
            if 'SEVERE' in level or 'ERROR' in level:
                errors.append(message)
            elif 'WARNING' in level:
                warnings.append(message)
        
        if errors:
            print(f"   ❌ エラー: {len(errors)}件")
            for i, err in enumerate(errors[:5], 1):  # 最初の5件
                print(f"      {i}. {err[:200]}")
        else:
            print("   ✅ エラーなし")
        
        if warnings:
            print(f"   ⚠️  警告: {len(warnings)}件")
        
        return len(errors) == 0
    
    def cleanup(self):
        """クリーンアップ"""
        self.driver.quit()
        print("\n🔚 ブラウザを閉じました")


def main():
    """メイン処理"""
    print("=" * 80)
    print("🧪 ショット入力・保存テスト")
    print("=" * 80)
    
    test = ShotInputTest(headless=False)
    
    try:
        # 1. ログイン
        test.login()
        
        # 2. トラッカーページに移動
        ROUND_ID = os.environ['TEST_ROUND_ID']  # a round owned by the test account
        test.navigate_to_tracker(ROUND_ID)
        
        # 3. ショットを入力
        success = test.input_shot(club="DW", distance=150, lie="Fairway")
        
        # 4. コンソールログを確認
        no_errors = test.check_console_logs()
        
        # 結果
        print("\n" + "=" * 80)
        if success and no_errors:
            print("✅ テスト成功！")
            print("=" * 80)
            return 0
        else:
            print("❌ テスト失敗")
            if not success:
                print("   - ショットが保存されませんでした")
            if not no_errors:
                print("   - コンソールにエラーがあります")
            print("=" * 80)
            return 1
        
    except Exception as e:
        print(f"\n❌ エラーが発生しました: {e}")
        import traceback
        traceback.print_exc()
        test.save_screenshot("99_error")
        return 1
        
    finally:
        test.cleanup()


if __name__ == "__main__":
    exit(main())

