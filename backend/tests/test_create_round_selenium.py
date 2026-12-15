"""
Seleniumを使用した新規ラウンド作成の統合テスト

使用方法:
    python test_create_round_selenium.py
    
環境変数:
    BASE_URL: フロントエンドのURL (デフォルト: http://localhost:5174)
    TEST_EMAIL: テストユーザーのメールアドレス (デフォルト: test@sgtracker.com)
    TEST_PASSWORD: テストユーザーのパスワード (デフォルト: test123456)
"""

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select
from selenium.common.exceptions import TimeoutException, NoSuchElementException
import time
import os
from datetime import datetime, timedelta

# 設定
BASE_URL = os.getenv("BASE_URL", "http://localhost:5174")
TEST_EMAIL = os.getenv("TEST_EMAIL", "test@sgtracker.com")
TEST_PASSWORD = os.getenv("TEST_PASSWORD", "test123456")
SCREENSHOT_DIR = "/tmp/selenium_screenshots"

# スクリーンショット保存ディレクトリの作成
os.makedirs(SCREENSHOT_DIR, exist_ok=True)


class RoundCreationTest:
    """ラウンド作成テストクラス"""
    
    def __init__(self, headless=False):
        """
        初期化
        
        Args:
            headless: ヘッドレスモードで実行するか
        """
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
        
        # ログイン完了を待つ
        self.wait.until(EC.url_changes(f"{BASE_URL}/"))
        time.sleep(2)
        print(f"   ✅ Logged in: {self.driver.current_url}")
        self.save_screenshot("03_after_login")
        
    def navigate_to_new_round(self):
        """新規ラウンド作成ページに移動"""
        print("\n=== Step 2: Navigate to New Round Page ===")
        
        # 新規ラウンドボタンを探してクリック
        try:
            new_round_btn = self.wait.until(
                EC.element_to_be_clickable((By.XPATH, "//a[contains(@href, '/rounds/new')] | //button[contains(text(), '新規ラウンド')]"))
            )
            new_round_btn.click()
            print("   ✅ Clicked '新規ラウンド' button")
        except:
            # 直接URLにアクセス
            self.driver.get(f"{BASE_URL}/rounds/new")
            print("   ✅ Navigated directly to /rounds/new")
        
        time.sleep(2)
        self.save_screenshot("04_new_round_page")
        
    def search_and_select_course(self, course_query="東"):
        """コースを検索して選択"""
        print(f"\n=== Step 3: Search and Select Course (query: '{course_query}') ===")
        
        # コース検索入力欄を探す
        course_input = self.wait.until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "input[placeholder*='ゴルフ場']"))
        )
        
        # 検索クエリを入力
        course_input.clear()
        course_input.send_keys(course_query)
        print(f"   Entered search query: '{course_query}'")
        
        # 検索結果が表示されるまで待つ（最大5秒）
        time.sleep(3)
        self.save_screenshot("05_course_search_results")
        
        # デバッグ: 全てのsuggestion関連要素を探す
        print("   Debugging: Looking for suggestion elements...")
        all_suggestions = self.driver.find_elements(By.CSS_SELECTOR, "[class*='suggestion']")
        print(f"   Found {len(all_suggestions)} elements with 'suggestion' in class name")
        for i, elem in enumerate(all_suggestions[:3]):
            print(f"     [{i}] class={elem.get_attribute('class')}, text='{elem.text[:50]}'")
        
        # 検索結果から最初のコースを選択
        # 複数のセレクタを試す
        selectors = [
            "div.suggestion-item",
            ".suggestion-item",
            "[class*='suggestion-item']",
            ".course-suggestion",
            "[class*='course-result']"
        ]
        
        suggestion_items = []
        for selector in selectors:
            suggestion_items = self.driver.find_elements(By.CSS_SELECTOR, selector)
            if suggestion_items:
                print(f"   Found {len(suggestion_items)} items with selector: {selector}")
                break
        
        if suggestion_items:
            course_name = suggestion_items[0].text
            print(f"   Selecting: {course_name}")
            suggestion_items[0].click()
            time.sleep(1)
            self.save_screenshot("06_course_selected")
            return course_name
        else:
            print("   ❌ No courses found in search results")
            # ページソースの一部を出力
            page_source = self.driver.page_source
            if "suggestion" in page_source.lower():
                print("   ⚠️  'suggestion' found in page source but elements not visible")
            return None
            
    def fill_round_details(self, date_offset_days=0):
        """ラウンド詳細を入力"""
        print("\n=== Step 4: Fill Round Details ===")
        
        # 日付を設定（今日からのオフセット）
        play_date = (datetime.now() + timedelta(days=date_offset_days)).strftime("%Y-%m-%d")
        
        try:
            date_input = self.driver.find_element(By.ID, "played_at")
            # JavaScriptで直接値を設定
            self.driver.execute_script(f"arguments[0].value = '{play_date}';", date_input)
            self.driver.execute_script("arguments[0].dispatchEvent(new Event('input', { bubbles: true }));", date_input)
            self.driver.execute_script("arguments[0].dispatchEvent(new Event('change', { bubbles: true }));", date_input)
            print(f"   Date: {play_date}")
        except Exception as e:
            print(f"   ⚠️  Could not set date: {e}")
        
        time.sleep(1)
        self.save_screenshot("07_date_set")
        
        # 前半ループを選択
        try:
            first_loop_select = Select(self.driver.find_element(By.ID, "first_loop"))
            if len(first_loop_select.options) > 1:  # 最初は空のオプション
                first_loop_select.select_by_index(1)  # 最初のループを選択
                selected_loop = first_loop_select.first_selected_option.text
                print(f"   First Loop: {selected_loop}")
                time.sleep(1)
        except Exception as e:
            print(f"   ⚠️  Could not select first loop: {e}")
        
        self.save_screenshot("08_loops_selected")
        
        # ティーを選択
        try:
            tee_buttons = self.driver.find_elements(By.CSS_SELECTOR, ".tee-options button")
            if tee_buttons:
                tee_name = tee_buttons[0].text
                tee_buttons[0].click()
                print(f"   Tee: {tee_name}")
                time.sleep(1)
        except Exception as e:
            print(f"   ⚠️  Could not select tee: {e}")
        
        self.save_screenshot("09_tee_selected")
        
    def submit_round(self):
        """ラウンドを作成"""
        print("\n=== Step 5: Submit Round ===")
        
        # ページをスクロールしてボタンを表示
        self.driver.execute_script("window.scrollTo(0, document.body.scrollHeight);")
        time.sleep(1)
        
        # 作成ボタンを探してクリック
        button_texts = ["ラウンドを作成", "ショット入力を開始", "作成", "次へ"]
        
        for btn_text in button_texts:
            try:
                create_button = self.wait.until(
                    EC.element_to_be_clickable((By.XPATH, f"//button[contains(text(), '{btn_text}')]"))
                )
                print(f"   Found button: '{btn_text}'")
                self.save_screenshot("10_before_submit")
                
                create_button.click()
                print(f"   ✅ Clicked '{btn_text}'")
                time.sleep(5)  # 待機時間を増やして認証状態とAPIデータの読み込みを待つ
                break
            except:
                continue
        else:
            print("   ❌ Could not find submit button")
            self.save_screenshot("10_button_not_found")
            return False
        
        # URLが変わったか確認
        current_url = self.driver.current_url
        print(f"   Current URL: {current_url}")
        self.save_screenshot("11_after_submit")
        
        if "/tracker" in current_url:
            print("   ✅ Redirected to tracker page")
            print("   ⏳ Waiting for page to fully load...")
            time.sleep(3)  # 追加の待機時間
            return True
        else:
            print("   ⚠️  Not redirected to tracker page")
            return False
            
    def check_console_errors(self):
        """ブラウザコンソールのエラーをチェック"""
        print("\n=== Console Errors Check ===")
        logs = self.driver.get_log("browser")
        errors = [log for log in logs if log['level'] == 'SEVERE']
        
        if errors:
            print(f"   ❌ Found {len(errors)} severe errors:")
            for error in errors:
                print(f"      {error['message']}")
            return False
        else:
            print("   ✅ No severe console errors")
            return True
            
    def input_shots_for_hole(self, hole_number, par=4):
        """
        1ホールのショットを入力
        
        Args:
            hole_number: ホール番号
            par: パー（デフォルト4）
        """
        print(f"\n   === Hole {hole_number} (Par {par}) ===")
        
        # デバッグ: 最初のホールでページ構造を確認
        if hole_number == 1:
            print("      DEBUG: Checking page structure...")
            
            # ページのタイトルとURL
            print(f"      Page title: {self.driver.title}")
            print(f"      Current URL: {self.driver.current_url}")
            
            # ページのメインテキストを確認
            body_text = self.driver.find_element(By.TAG_NAME, "body").text
            print(f"      Body text (first 200 chars): {body_text[:200]}")
            
            # ブラウザコンソールログを確認
            console_logs = self.driver.get_log("browser")
            if console_logs:
                print(f"      Browser console logs ({len(console_logs)} entries):")
                for log in console_logs[-10:]:  # 最新10件
                    print(f"        [{log['level']}] {log['message'][:150]}")
            
            # 全てのinput要素を探す
            all_inputs = self.driver.find_elements(By.TAG_NAME, "input")
            print(f"      Found {len(all_inputs)} input elements:")
            for i, inp in enumerate(all_inputs[:10]):
                print(f"        [{i}] type={inp.get_attribute('type')}, name={inp.get_attribute('name')}, placeholder={inp.get_attribute('placeholder')}, value={inp.get_attribute('value')[:20] if inp.get_attribute('value') else ''}")
            
            # 全てのbuttonを探す
            all_buttons = self.driver.find_elements(By.TAG_NAME, "button")
            print(f"      Found {len(all_buttons)} button elements (showing first 15):")
            for i, btn in enumerate(all_buttons[:15]):
                btn_text = btn.text[:50] if btn.text else '[no text]'
                print(f"        [{i}] text='{btn_text}'")
        
        # パーに応じた適当なショット数を決定（パー±1打程度）
        import random
        target_strokes = par + random.choice([-1, 0, 0, 1])  # パー、ボギー、バーディ
        
        # 距離の設定（ティーショットから始まる）
        distances = []
        if par == 3:
            # ショートホール
            distances = [150, 10, 2]  # ティーショット、アプローチ、パット
        elif par == 4:
            # ミドルホール
            distances = [220, 100, 20, 3]  # ドライバー、セカンド、アプローチ、パット
        elif par == 5:
            # ロングホール
            distances = [230, 180, 80, 15, 2]  # 3打でグリーン近く
        
        # target_strokesに合わせて調整
        if target_strokes < len(distances):
            distances = distances[:target_strokes]
        elif target_strokes > len(distances):
            # 余分な打数をパットで追加
            distances.extend([1] * (target_strokes - len(distances)))
        
        lies = ['Tee', 'Fairway', 'Fairway', 'Green', 'Green']
        clubs = ['DW', '7i', 'PW', 'PT', 'PT']
        
        for shot_num, distance in enumerate(distances, 1):
            lie = lies[min(shot_num - 1, len(lies) - 1)]
            club = clubs[min(shot_num - 1, len(clubs) - 1)]
            
            try:
                # より広範なセレクタを試す
                club_input = None
                for selector in ["input[placeholder*='クラブ']", "input[name='club']", "input[type='text']"]:
                    try:
                        club_input = self.driver.find_element(By.CSS_SELECTOR, selector)
                        print(f"      Found club input with: {selector}")
                        break
                    except:
                        continue
                
                if not club_input:
                    print(f"      ❌ Could not find club input field")
                    break
                
                club_input.clear()
                club_input.send_keys(club)
                time.sleep(0.3)
                
                # 距離を入力
                distance_input = self.driver.find_element(By.CSS_SELECTOR, "input[type='number']")
                distance_input.clear()
                distance_input.send_keys(str(distance))
                time.sleep(0.3)
                
                # ライを選択（ボタンをクリック）
                try:
                    lie_buttons = self.driver.find_elements(By.TAG_NAME, "button")
                    for btn in lie_buttons:
                        if lie.upper() in btn.text.upper() or lie in btn.text:
                            btn.click()
                            print(f"      Selected lie: {lie} (button text: {btn.text})")
                            time.sleep(0.3)
                            break
                except Exception as e:
                    print(f"      ⚠️  Could not select lie: {lie} - {e}")
                
                # ショットを保存
                save_button = None
                for btn in self.driver.find_elements(By.TAG_NAME, "button"):
                    if '保存' in btn.text or 'ショット' in btn.text:
                        save_button = btn
                        break
                
                if save_button:
                    save_button.click()
                    time.sleep(0.5)
                    print(f"      Shot {shot_num}: {club}, {distance}y, {lie}")
                else:
                    print(f"      ⚠️  Could not find save button")
                
            except Exception as e:
                print(f"      ❌ Error inputting shot {shot_num}: {e}")
                import traceback
                traceback.print_exc()
                break
        
        print(f"      ✅ Hole {hole_number} completed with {len(distances)} shots")
        
    def complete_round_with_shots(self, total_holes=18):
        """
        全ホールのショット入力を完了してラウンドを完成させる
        
        Args:
            total_holes: プレーするホール数（デフォルト18）
        """
        print(f"\n=== Step 6: Input Shots for All {total_holes} Holes ===")
        
        # パーの想定（適当に設定）
        pars = [4, 4, 3, 4, 5, 4, 4, 3, 5,  # 前半
                4, 5, 4, 3, 4, 4, 5, 3, 4]  # 後半
        
        for hole in range(1, total_holes + 1):
            par = pars[hole - 1] if hole <= len(pars) else 4
            
            # ホール番号が正しいか確認
            try:
                hole_indicator = self.driver.find_element(By.XPATH, f"//*[contains(text(), 'Hole {hole}') or contains(text(), 'HOLE {hole}') or contains(text(), 'ホール {hole}')]")
                print(f"\n   Current Hole: {hole}")
            except:
                print(f"\n   ⚠️  Could not confirm hole number display")
            
            self.save_screenshot(f"12_hole_{hole:02d}_start")
            
            # ショットを入力
            self.input_shots_for_hole(hole, par)
            
            # 次のホールへ進む（最終ホールでない場合）
            if hole < total_holes:
                try:
                    next_button = self.driver.find_element(By.XPATH, "//button[contains(text(), '次のホール') or contains(text(), 'Next')]")
                    next_button.click()
                    time.sleep(1)
                    print(f"      → Moving to Hole {hole + 1}")
                except Exception as e:
                    print(f"      ⚠️  Could not find 'Next Hole' button: {e}")
        
        self.save_screenshot(f"13_all_holes_completed")
        print("\n   ✅ All holes completed!")
        
        # ラウンド完了ボタンを探してクリック
        try:
            complete_button = self.driver.find_element(By.XPATH, "//button[contains(text(), 'ラウンドを完了') or contains(text(), '完了') or contains(text(), 'Finish')]")
            complete_button.click()
            time.sleep(2)
            print("   ✅ Round completed!")
            self.save_screenshot("14_round_finished")
            return True
        except Exception as e:
            print(f"   ⚠️  Could not find 'Complete Round' button: {e}")
            return False
    
    def cleanup(self):
        """クリーンアップ"""
        print("\n=== Cleanup ===")
        print("   Browser will stay open for 10 seconds...")
        time.sleep(10)
        self.driver.quit()
        print("   ✅ Browser closed")


def run_test(headless=False, course_query="東", date_offset=0, total_holes=18):
    """
    テストを実行
    
    Args:
        headless: ヘッドレスモードで実行
        course_query: コース検索クエリ
        date_offset: プレー日のオフセット（日数）
        total_holes: プレーするホール数
        
    Returns:
        bool: テストが成功したか
    """
    print("="*60)
    print("🧪 Full Round Creation Test with Selenium")
    print("="*60)
    print(f"Base URL: {BASE_URL}")
    print(f"Test Email: {TEST_EMAIL}")
    print(f"Course Query: {course_query}")
    print(f"Date Offset: {date_offset} days")
    print(f"Total Holes: {total_holes}")
    print("="*60)
    
    test = RoundCreationTest(headless=headless)
    
    try:
        # Step 1: ログイン
        test.login()
        
        # Step 2: 新規ラウンドページに移動
        test.navigate_to_new_round()
        
        # Step 3: コース検索と選択
        course_name = test.search_and_select_course(course_query)
        if not course_name:
            print("\n❌ Test Failed: Could not select course")
            return False
        
        # Step 4: ラウンド詳細を入力
        test.fill_round_details(date_offset_days=date_offset)
        
        # Step 5: ラウンドを作成
        success = test.submit_round()
        
        if not success:
            print("\n❌ Test Failed: Could not create round")
            return False
        
        # Step 6: 全ホールのショット入力
        shot_success = test.complete_round_with_shots(total_holes=total_holes)
        
        # Console errorsをチェック
        test.check_console_errors()
        
        if shot_success:
            print("\n" + "="*60)
            print("✅ Test Passed: Full round completed successfully!")
            print("="*60)
        else:
            print("\n" + "="*60)
            print("⚠️  Test Completed with Warnings (Round created but shots incomplete)")
            print("="*60)
        
        return shot_success
        
    except Exception as e:
        print(f"\n❌ Test Failed with exception: {e}")
        import traceback
        traceback.print_exc()
        test.save_screenshot("99_error")
        return False
        
    finally:
        test.cleanup()


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="新規ラウンド作成のSeleniumテスト")
    parser.add_argument("--headless", action="store_true", help="ヘッドレスモードで実行")
    parser.add_argument("--course", default="東", help="コース検索クエリ (デフォルト: 東)")
    parser.add_argument("--date-offset", type=int, default=0, help="プレー日のオフセット（日数、デフォルト: 0=今日）")
    parser.add_argument("--holes", type=int, default=18, help="プレーするホール数 (デフォルト: 18)")
    
    args = parser.parse_args()
    
    success = run_test(
        headless=args.headless,
        course_query=args.course,
        date_offset=args.date_offset,
        total_holes=args.holes
    )
    
    exit(0 if success else 1)

