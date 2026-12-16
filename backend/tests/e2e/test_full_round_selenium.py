"""
Seleniumで18ホール全てのショットを入力してラウンドを完成させるテスト
"""
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time
import random

BASE_URL = "http://localhost:5173"
TEST_EMAIL = "test@sgtracker.com"
TEST_PASSWORD = "test123456"

# クラブのリスト
CLUBS = ['DW', '3W', '5W', '3i', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'AW', 'SW', 'PT']

# ライのリスト
LIES = ['Tee', 'Fairway', 'Rough', 'Sand', 'Recovery', 'Green']

def setup_driver():
    options = webdriver.ChromeOptions()
    options.add_argument('--no-sandbox')
    options.add_argument('--disable-dev-shm-usage')
    options.add_argument('--window-size=1920,1080')
    return webdriver.Chrome(options=options)

def login(driver):
    """ログイン"""
    driver.get(BASE_URL)
    time.sleep(2)
    
    email_input = WebDriverWait(driver, 10).until(
        EC.presence_of_element_located((By.CSS_SELECTOR, 'input[type="email"]'))
    )
    password_input = driver.find_element(By.CSS_SELECTOR, 'input[type="password"]')
    
    email_input.send_keys(TEST_EMAIL)
    password_input.send_keys(TEST_PASSWORD)
    
    driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').click()
    time.sleep(3)
    print('✅ ログイン完了')

def create_new_round(driver):
    """新規ラウンドを作成"""
    driver.get(f'{BASE_URL}/rounds/new')
    time.sleep(2)
    
    # ゴルフ場を検索
    search_input = WebDriverWait(driver, 10).until(
        EC.presence_of_element_located((By.ID, 'course_search'))
    )
    search_input.send_keys('ときの郷')
    time.sleep(2)
    
    # 検索結果をクリック
    suggestion = WebDriverWait(driver, 10).until(
        EC.presence_of_element_located((By.CLASS_NAME, 'suggestion-item'))
    )
    suggestion.click()
    time.sleep(2)
    print('✅ ゴルフ場選択完了')
    
    # ループを選択
    first_loop_select = driver.find_element(By.ID, 'first_loop')
    first_loop_select.click()
    time.sleep(0.5)
    options = first_loop_select.find_elements(By.TAG_NAME, 'option')
    if len(options) > 1:
        options[1].click()
    time.sleep(1)
    
    # ティーを選択
    tee_buttons = driver.find_elements(By.CSS_SELECTOR, '.tee-options button')
    if tee_buttons:
        tee_buttons[0].click()
        time.sleep(1)
    print('✅ コース・ティー選択完了')
    
    # 送信
    driver.execute_script('window.scrollTo(0, document.body.scrollHeight);')
    time.sleep(1)
    
    submit_button = None
    for text in ['ラウンドを作成', 'ショット入力を開始']:
        try:
            buttons = driver.find_elements(By.XPATH, f'//button[contains(text(), "{text}")]')
            for btn in buttons:
                if btn.get_attribute('type') == 'submit':
                    submit_button = btn
                    break
            if submit_button:
                break
        except:
            pass
    
    if submit_button:
        driver.execute_script('arguments[0].scrollIntoView({block: "center"});', submit_button)
        time.sleep(0.5)
        submit_button.click()
        print('✅ ラウンド作成ボタンをクリック')
        
        # ページ遷移を待機（最大15秒）
        wait = WebDriverWait(driver, 15)
        try:
            wait.until(lambda d: '/tracker' in d.current_url)
            print('✅ トラッカーページへの遷移を検出')
        except:
            print('⚠️ タイムアウト: トラッカーページに遷移しませんでした')
        
        time.sleep(2)
        
        current_url = driver.current_url
        print(f'  現在のURL: {current_url}')
        
        if '/tracker' in current_url:
            round_id = current_url.split('/rounds/')[1].split('/')[0]
            print(f'✅ トラッカーページに遷移: {round_id}')
            driver.save_screenshot('/tmp/tracker_page_loaded.png')
            return round_id
        else:
            print(f'❌ トラッカーページに遷移していません: {current_url}')
            driver.save_screenshot('/tmp/round_creation_failed.png')
            
            # ページソースの一部を出力
            page_text = driver.find_element(By.TAG_NAME, 'body').text
            print(f'  ページテキスト（最初の300文字）: {page_text[:300]}')
    
    return None

def input_distance(driver, distance):
    """数字パッドで距離を入力"""
    distance_str = str(distance)
    
    for digit in distance_str:
        button = driver.find_element(By.XPATH, f'//button[@class="num-btn" and text()="{digit}"]')
        button.click()
        time.sleep(0.1)

def input_shot_for_hole(driver, hole_number, par):
    """1ホール分のショットを入力"""
    print(f'\n--- ホール {hole_number} (PAR {par}) ---')
    
    # 現在のホールボタンをクリック
    try:
        hole_btn = driver.find_element(By.XPATH, f'//button[@class="hole-btn active" or contains(@class, "hole-btn")]//self::button[text()="{hole_number}"]')
        hole_btn.click()
        time.sleep(1)
    except:
        pass
    
    # 距離を確認
    try:
        distance_display = driver.find_element(By.CLASS_NAME, 'distance-display-box').text
        print(f'  ティーショット残り距離: {distance_display}y')
    except:
        print('  ⚠️ 距離表示が見つかりません')
    
    # ホールに応じた適当なショット数を決定（パー±1~2）
    target_strokes = par + random.randint(-1, 2)
    target_strokes = max(1, target_strokes)  # 最低1打
    
    print(f'  目標打数: {target_strokes}打')
    
    for shot_num in range(1, target_strokes + 1):
        print(f'  ショット {shot_num}/{target_strokes}')
        
        # クラブを選択
        if shot_num == 1:
            # ティーショット
            club = random.choice(['DW', '3W', '5W'])
        elif shot_num == target_strokes:
            # 最終ショット（グリーン上）
            club = 'PT'
        else:
            # アプローチショット
            club = random.choice(['7i', '8i', '9i', 'PW', 'AW', 'SW'])
        
        try:
            club_button = driver.find_element(By.XPATH, f'//button[@class="club-btn" or contains(@class, "club-btn")][text()="{club}"]')
            club_button.click()
            time.sleep(0.3)
            print(f'    クラブ: {club}')
        except Exception as e:
            print(f'    ⚠️ クラブ選択失敗: {e}')
        
        # 距離を入力（最終ショット以外）
        if shot_num < target_strokes:
            # 残り距離を適当に設定
            if shot_num == 1:
                # ティーショット後の残り距離
                remaining = random.randint(100, 180)
            elif shot_num == target_strokes - 1:
                # グリーンまでの距離
                remaining = random.randint(10, 50)
            else:
                # 途中のショット
                remaining = random.randint(50, 150)
            
            # 距離表示ボックスをクリアしてから入力
            try:
                backspace_button = driver.find_element(By.XPATH, '//button[@class="num-btn backspace"]')
                for _ in range(5):  # 最大5桁クリア
                    backspace_button.click()
                    time.sleep(0.05)
            except:
                pass
            
            input_distance(driver, remaining)
            print(f'    残り距離: {remaining}y')
            time.sleep(0.3)
        else:
            # 最終ショット（グリーン上）: 距離0
            try:
                backspace_button = driver.find_element(By.XPATH, '//button[@class="num-btn backspace"]')
                for _ in range(5):
                    backspace_button.click()
                    time.sleep(0.05)
            except:
                pass
            print(f'    残り距離: 0y (カップイン)')
        
        # ライを選択
        if shot_num == 1:
            lie = 'Tee'
        elif shot_num == target_strokes:
            lie = 'Green'
        else:
            lie = random.choice(['Fairway', 'Fairway', 'Rough', 'Sand'])
        
        try:
            lie_radio = driver.find_element(By.XPATH, f'//input[@type="radio"][@name="lie"][@value="{lie}"]')
            driver.execute_script('arguments[0].click();', lie_radio)
            time.sleep(0.2)
            print(f'    ライ: {lie}')
        except Exception as e:
            print(f'    ⚠️ ライ選択失敗: {e}')
        
        # ショットを保存
        try:
            save_button = driver.find_element(By.CSS_SELECTOR, 'button[type="submit"].btn-submit')
            driver.execute_script('arguments[0].scrollIntoView({block: "center"});', save_button)
            time.sleep(0.3)
            save_button.click()
            time.sleep(1.5)
            print(f'    ✅ ショット {shot_num} 保存完了')
        except Exception as e:
            print(f'    ❌ ショット保存失敗: {e}')
            driver.save_screenshot(f'/tmp/shot_save_error_h{hole_number}_s{shot_num}.png')
    
    print(f'✅ ホール {hole_number} 完了 ({target_strokes}打)')

def complete_round(driver):
    """スコアを登録ボタンをクリック"""
    try:
        complete_button = driver.find_element(By.CLASS_NAME, 'btn-complete')
        driver.execute_script('arguments[0].scrollIntoView({block: "center"});', complete_button)
        time.sleep(0.5)
        complete_button.click()
        print('\n✅ 「スコアを登録」ボタンをクリック')
        time.sleep(2)
        
        # 確認ダイアログをOK
        try:
            driver.switch_to.alert.accept()
            print('✅ 確認ダイアログをOK')
        except:
            pass
        
        time.sleep(3)
        
        # ラウンド一覧に戻ったか確認
        if '/rounds' in driver.current_url and '/tracker' not in driver.current_url:
            print('✅ ラウンド一覧に戻りました')
            return True
    except Exception as e:
        print(f'❌ スコア登録失敗: {e}')
        driver.save_screenshot('/tmp/complete_round_error.png')
    
    return False

def main():
    print('=' * 60)
    print('18ホール完全ラウンドテスト開始')
    print('=' * 60)
    
    driver = setup_driver()
    
    try:
        # ログイン
        login(driver)
        
        # 新規ラウンド作成
        round_id = create_new_round(driver)
        if not round_id:
            print('❌ ラウンド作成に失敗しました')
            return
        
        # 18ホール分のショットを入力（簡略化されたパー情報）
        # 実際のコースのパーに応じて調整
        pars = [4, 3, 4, 5, 4, 3, 4, 4, 5,  # 前半9ホール
                4, 4, 3, 5, 4, 4, 3, 4, 5]  # 後半9ホール
        
        for hole in range(1, 19):
            par = pars[hole - 1]
            input_shot_for_hole(driver, hole, par)
            
            # 進捗表示
            print(f'\n進捗: {hole}/18 ホール完了')
            time.sleep(1)
        
        print('\n' + '=' * 60)
        print('全18ホールのショット入力完了！')
        print('=' * 60)
        
        # スクリーンショット
        driver.save_screenshot('/tmp/all_holes_completed.png')
        print('📸 スクリーンショット: /tmp/all_holes_completed.png')
        
        # スコアを登録
        time.sleep(2)
        if complete_round(driver):
            print('\n' + '=' * 60)
            print('✅✅✅ ラウンド完了！スコア登録成功！ ✅✅✅')
            print('=' * 60)
        else:
            print('\n❌ スコア登録に失敗しました')
        
        # 最終スクリーンショット
        driver.save_screenshot('/tmp/final_rounds_list.png')
        print('📸 最終スクリーンショット: /tmp/final_rounds_list.png')
        
        time.sleep(5)
        
    except Exception as e:
        print(f'\n❌ エラー発生: {e}')
        driver.save_screenshot('/tmp/test_error.png')
        import traceback
        traceback.print_exc()
    finally:
        print('\nブラウザを30秒間表示します...')
        time.sleep(30)
        driver.quit()
        print('テスト終了')

if __name__ == '__main__':
    main()

