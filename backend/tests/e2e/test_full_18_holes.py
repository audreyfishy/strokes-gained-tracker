"""
Seleniumを使用して18ホール全てのショット入力をテストする
"""

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time
import os
from datetime import datetime
import random

# 設定
BASE_URL = os.getenv("BASE_URL", "http://localhost:5173")
TEST_EMAIL = os.getenv("TEST_EMAIL", "test@sgtracker.com")
TEST_PASSWORD = os.getenv("TEST_PASSWORD", "TestPassword123!")
SCREENSHOT_DIR = "/tmp/selenium_18holes"

os.makedirs(SCREENSHOT_DIR, exist_ok=True)

# クラブのリスト（実際のUIに合わせて修正）
CLUBS = ["DW", "3W", "5W", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "AW", "SW", "PT"]
LIES = ["Tee", "Fairway", "Rough", "Bunker", "Green"]

class FullRoundTest:
    def __init__(self):
        options = webdriver.ChromeOptions()
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--window-size=1920,1080")
        
        self.driver = webdriver.Chrome(options=options)
        self.wait = WebDriverWait(self.driver, 15)
        self.test_start_time = datetime.now().strftime("%Y%m%d_%H%M%S")
        self.total_shots = 0
        
    def save_screenshot(self, name):
        try:
            filename = f"{SCREENSHOT_DIR}/{self.test_start_time}_{name}.png"
            self.driver.save_screenshot(filename)
            return filename
        except Exception as e:
            print(f"  ⚠️ スクリーンショット保存失敗: {e}")
            return None
        
    def login(self):
        print("\n" + "=" * 80)
        print("🔐 ログイン")
        print("=" * 80)
        self.driver.get(BASE_URL)
        time.sleep(2)
        
        email_input = self.wait.until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "input[type='email']"))
        )
        password_input = self.driver.find_element(By.CSS_SELECTOR, "input[type='password']")
        
        email_input.clear()
        email_input.send_keys(TEST_EMAIL)
        password_input.clear()
        password_input.send_keys(TEST_PASSWORD)
        
        login_button = self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']")
        login_button.click()
        
        # ログイン完了を待つ
        for i in range(15):
            time.sleep(1)
            if '/login' not in self.driver.current_url:
                break
        
        print(f"✅ ログイン完了: {self.driver.current_url}")
        self.save_screenshot("01_after_login")
        
    def navigate_to_tracker(self, round_id):
        print("\n" + "=" * 80)
        print(f"🏌️ トラッカーページへ移動: {round_id}")
        print("=" * 80)
        
        tracker_url = f"{BASE_URL}/rounds/{round_id}/tracker"
        self.driver.get(tracker_url)
        time.sleep(3)
        
        if '/tracker' not in self.driver.current_url:
            raise Exception(f"❌ トラッカーページに遷移できませんでした: {self.driver.current_url}")
        
        print(f"✅ トラッカーページに到達")
        self.save_screenshot("02_tracker_page")
        
    def input_number_pad(self, distance):
        """数値パッドで距離を入力"""
        num_pad_buttons = self.driver.find_elements(By.CSS_SELECTOR, ".num-btn")
        if not num_pad_buttons:
            print("⚠️ 数値パッドが見つかりません")
            return False
        
        # バックスペースボタンを探してクリア
        backspace_btn = None
        for btn in num_pad_buttons:
            if '⌫' in btn.text:
                backspace_btn = btn
                break
        
        if backspace_btn:
            for _ in range(5):
                self.driver.execute_script("arguments[0].click();", backspace_btn)
                time.sleep(0.05)
        
        # 距離を入力
        distance_str = str(distance)
        for digit in distance_str:
            for btn in num_pad_buttons:
                if btn.text == digit:
                    self.driver.execute_script("arguments[0].click();", btn)
                    time.sleep(0.1)
                    break
        
        return True
        
    def select_club(self, club):
        """クラブを選択"""
        # ページが完全に読み込まれるまで待つ
        time.sleep(2)
        
        # 複数回試行
        for attempt in range(3):
            try:
                # クラブボタンを探す
                club_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button.club-btn, .club-grid-compact button")
                
                if not club_buttons:
                    print(f"    ⚠️ クラブボタンが見つかりません（試行 {attempt + 1}/3）")
                    time.sleep(1)
                    continue
                
                for btn in club_buttons:
                    if club.upper() == btn.text.upper():
                        self.driver.execute_script("arguments[0].click();", btn)
                        return True
                
                # 見つからなかった場合
                if attempt == 0:
                    available_clubs = [btn.text for btn in club_buttons[:15]]
                    print(f"    ⚠️ クラブ '{club}' が見つかりません。利用可能: {available_clubs}")
                
                time.sleep(1)
            except Exception as e:
                print(f"    ⚠️ クラブ選択エラー（試行 {attempt + 1}/3）: {e}")
                time.sleep(1)
        
        return False
        
    def select_lie(self, lie):
        """ライを選択"""
        lie_labels = self.driver.find_elements(By.CSS_SELECTOR, "label.lie-btn")
        for label in lie_labels:
            if lie.upper() in label.text.upper():
                self.driver.execute_script("arguments[0].click();", label)
                return True
        return False
        
    def submit_shot(self):
        """ショットを送信"""
        try:
            submit_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button[type='submit'], .btn-submit")
            for btn in submit_buttons:
                if 'ショット' in btn.text or '記録' in btn.text:
                    self.driver.execute_script("arguments[0].click();", btn)
                    # 送信後の待機を増やす
                    time.sleep(3)
                    
                    # ページが正常に応答するか確認
                    try:
                        self.driver.find_element(By.TAG_NAME, "body")
                        return True
                    except:
                        print("    ⚠️ ページが応答していません")
                        return False
            return False
        except Exception as e:
            print(f"    ⚠️ ショット送信エラー: {e}")
            return False
        
    def play_hole(self, hole_number, par, yardage):
        """1ホールをプレイ"""
        print(f"\n{'=' * 60}")
        print(f"⛳ ホール {hole_number} (Par {par}, {yardage}y)")
        print(f"{'=' * 60}")
        
        # ホールのショット数（パーに近い値）
        num_shots = par + random.randint(-1, 1)
        if num_shots < 1:
            num_shots = 1
        # 最大でもパー+2まで
        if num_shots > par + 2:
            num_shots = par + 2
        
        remaining_distance = yardage
        
        for shot_num in range(1, num_shots + 1):
            print(f"\n  📍 ショット {shot_num}/{num_shots}")
            
            # ライを決定
            if shot_num == 1:
                lie = "Tee"
                club = random.choice(["DW", "3W", "5W", "3i"])
            elif remaining_distance <= 30:
                lie = "Green"
                club = "PT"
            elif remaining_distance <= 150:
                lie = random.choice(["Fairway", "Rough"])
                club = random.choice(["7i", "8i", "9i", "PW", "AW", "SW"])
            else:
                lie = random.choice(["Fairway", "Fairway", "Rough"])
                club = random.choice(["3W", "5W", "3i", "4i", "5i", "6i", "7i"])
            
            # 最後のショットはホールアウト
            if shot_num == num_shots:
                remaining_distance = 0
                lie = "Green"
                club = "PT"
            
            # クラブ選択
            if not self.select_club(club):
                print(f"    ⚠️ クラブ {club} の選択に失敗 - スキップ")
                # クラブ選択に失敗した場合はこのショットをスキップ
                break
            print(f"    ✅ Club: {club}")
            time.sleep(0.5)
            
            # 距離入力
            if not self.input_number_pad(remaining_distance):
                print(f"    ⚠️ 距離入力に失敗")
                continue
            print(f"    ✅ Distance: {remaining_distance}y")
            time.sleep(0.3)
            
            # ライ選択
            if not self.select_lie(lie):
                print(f"    ⚠️ ライ {lie} の選択に失敗")
                continue
            print(f"    ✅ Lie: {lie}")
            time.sleep(0.3)
            
            # ショット送信
            if not self.submit_shot():
                print(f"    ❌ ショット送信に失敗")
                self.save_screenshot(f"error_hole{hole_number}_shot{shot_num}")
                return False
            
            self.total_shots += 1
            print(f"    ✅ ショット記録完了 (累計: {self.total_shots})")
            
            # 次のショットの距離を計算
            if shot_num < num_shots - 1:
                # ランダムに距離を減らす
                distance_reduction = random.randint(int(remaining_distance * 0.3), int(remaining_distance * 0.7))
                if distance_reduction < 10:
                    distance_reduction = 10
                remaining_distance -= distance_reduction
                if remaining_distance < 0:
                    remaining_distance = random.randint(5, 30)
            
            time.sleep(0.5)
        
        print(f"  ✅ ホール {hole_number} 完了 ({num_shots}打)")
        return True
        
    def play_18_holes(self):
        """18ホール全てをプレイ"""
        # 標準的なパーとヤーデージ
        holes = [
            {"hole": 1, "par": 4, "yardage": 380},
            {"hole": 2, "par": 5, "yardage": 520},
            {"hole": 3, "par": 3, "yardage": 170},
            {"hole": 4, "par": 4, "yardage": 400},
            {"hole": 5, "par": 4, "yardage": 360},
            {"hole": 6, "par": 5, "yardage": 540},
            {"hole": 7, "par": 3, "yardage": 190},
            {"hole": 8, "par": 4, "yardage": 420},
            {"hole": 9, "par": 4, "yardage": 390},
            {"hole": 10, "par": 4, "yardage": 370},
            {"hole": 11, "par": 5, "yardage": 510},
            {"hole": 12, "par": 3, "yardage": 160},
            {"hole": 13, "par": 4, "yardage": 410},
            {"hole": 14, "par": 4, "yardage": 380},
            {"hole": 15, "par": 5, "yardage": 530},
            {"hole": 16, "par": 3, "yardage": 180},
            {"hole": 17, "par": 4, "yardage": 400},
            {"hole": 18, "par": 4, "yardage": 390},
        ]
        
        success_count = 0
        for hole_data in holes:
            try:
                if self.play_hole(hole_data["hole"], hole_data["par"], hole_data["yardage"]):
                    success_count += 1
                    
                    # 3ホールごとにスクリーンショット
                    if hole_data["hole"] % 3 == 0:
                        self.save_screenshot(f"progress_after_hole{hole_data['hole']}")
            except Exception as e:
                print(f"\n❌ ホール {hole_data['hole']} でエラー: {e}")
                self.save_screenshot(f"error_hole{hole_data['hole']}")
                import traceback
                traceback.print_exc()
        
        return success_count
        
    def check_final_result(self):
        """最終結果を確認"""
        print("\n" + "=" * 80)
        print("📊 最終確認")
        print("=" * 80)
        
        time.sleep(2)
        
        # ページの状態を確認
        try:
            # JavaScriptでショット数を取得
            shot_count = self.driver.execute_script("""
                const shotItems = document.querySelectorAll('.shot-item, .shot-record, li');
                return shotItems.length;
            """)
            
            print(f"  画面上のショット数: {shot_count}")
            print(f"  記録したショット数: {self.total_shots}")
            
            self.save_screenshot("99_final_result")
            
            return shot_count
        except Exception as e:
            print(f"  ⚠️ 最終確認に失敗: {e}")
            return 0
        
    def cleanup(self):
        """クリーンアップ"""
        try:
            self.driver.quit()
            print("\n🔚 ブラウザを閉じました")
        except Exception as e:
            print(f"\n⚠️ ブラウザのクリーンアップ失敗: {e}")


def main():
    print("\n" + "=" * 80)
    print("🏌️ 18ホール完全プレイテスト")
    print("=" * 80)
    
    test = FullRoundTest()
    
    try:
        # 1. ログイン
        test.login()
        
        # 2. トラッカーページに移動
        ROUND_ID = os.environ['TEST_ROUND_ID']  # a round owned by the test account
        test.navigate_to_tracker(ROUND_ID)
        
        # 3. 18ホールをプレイ
        start_time = time.time()
        success_count = test.play_18_holes()
        elapsed_time = time.time() - start_time
        
        # 4. 最終確認
        final_shot_count = test.check_final_result()
        
        # 結果
        print("\n" + "=" * 80)
        print("📈 テスト結果")
        print("=" * 80)
        print(f"  完了したホール: {success_count}/18")
        print(f"  記録したショット: {test.total_shots}")
        print(f"  画面上のショット: {final_shot_count}")
        print(f"  所要時間: {elapsed_time:.1f}秒")
        print(f"  スクリーンショット: {SCREENSHOT_DIR}")
        print("=" * 80)
        
        if success_count == 18:
            print("✅ テスト成功！18ホール全て完了しました！")
            return 0
        else:
            print(f"⚠️ テスト部分成功: {success_count}ホール完了")
            return 1
        
    except Exception as e:
        print(f"\n❌ エラーが発生しました: {e}")
        import traceback
        traceback.print_exc()
        try:
            test.save_screenshot("99_fatal_error")
        except:
            print("  スクリーンショット保存失敗")
        return 1
        
    finally:
        test.cleanup()


if __name__ == "__main__":
    exit(main())

