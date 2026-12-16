#!/usr/bin/env python3
"""
Seleniumを使用してショット入力機能をテストする
"""
import os
import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.chrome.options import Options

# Chrome オプション
chrome_options = Options()
chrome_options.add_argument('--no-sandbox')
chrome_options.add_argument('--disable-dev-shm-usage')
chrome_options.add_argument('--window-size=390,844')  # iPhone 15 Pro Max
chrome_options.add_argument('--disable-blink-features=AutomationControlled')

# ドライバー起動
driver = webdriver.Chrome(options=chrome_options)
wait = WebDriverWait(driver, 15)

try:
    BASE_URL = 'http://localhost:5173'
    TEST_EMAIL = 'test@sgtracker.com'
    TEST_PASSWORD = 'TestPassword123!'
    
    print('=' * 80)
    print('🧪 ショット入力テスト開始')
    print('=' * 80)
    
    # 1. ログイン
    print('\n📝 Step 1: ログイン')
    driver.get(f'{BASE_URL}/login')
    time.sleep(2)
    
    email_input = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, 'input[type="email"]')))
    email_input.send_keys(TEST_EMAIL)
    
    password_input = driver.find_element(By.CSS_SELECTOR, 'input[type="password"]')
    password_input.send_keys(TEST_PASSWORD)
    
    login_btn = driver.find_element(By.XPATH, '//button[contains(text(), "ログイン")]')
    login_btn.click()
    
    # ログイン後のリダイレクトを待つ（最大10秒）
    time.sleep(2)
    for i in range(10):
        current_url = driver.current_url
        print(f'  [{i+1}] 現在のURL: {current_url}')
        if '/login' not in current_url:
            break
        time.sleep(1)
    
    print(f'✅ ログイン完了: {driver.current_url}')
    
    # 2. トラッカーページへ移動
    print('\n📝 Step 2: トラッカーページへ移動')
    ROUND_ID = os.environ['TEST_ROUND_ID']  # a round owned by the test account
    driver.get(f'{BASE_URL}/rounds/{ROUND_ID}/tracker')
    
    # ページの読み込みを待つ
    time.sleep(3)
    for i in range(10):
        current_url = driver.current_url
        print(f'  [{i+1}] 現在のURL: {current_url}')
        if '/tracker' in current_url:
            break
        if '/login' in current_url:
            print('  ⚠️ ログインページにリダイレクトされました。認証に問題があります。')
            break
        time.sleep(1)
    
    print(f'✅ トラッカーページ: {driver.current_url}')
    
    # ページのスクリーンショット
    driver.save_screenshot('/tmp/tracker_page_before_shot.png')
    print('📸 スクリーンショット: /tmp/tracker_page_before_shot.png')
    
    # 3. ホール1のティーショットが表示されているか確認
    print('\n📝 Step 3: ホール情報確認')
    hole_header = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, '.hole-info, .tracker-header')))
    print(f'✅ ホール情報: {hole_header.text[:100]}')
    
    # 4. 距離が自動入力されているか確認
    print('\n📝 Step 4: 距離の自動入力確認')
    distance_display = driver.find_elements(By.CSS_SELECTOR, '.distance-input, input[type="number"]')
    if distance_display:
        print(f'✅ 距離表示が見つかりました: {len(distance_display)}個')
    
    # 5. クラブを選択
    print('\n📝 Step 5: クラブ選択 (DW)')
    club_buttons = driver.find_elements(By.CSS_SELECTOR, 'button.club-btn, button[data-club], .club-button')
    print(f'  見つかったクラブボタン: {len(club_buttons)}個')
    
    # DWボタンを探す
    dw_btn = None
    for btn in club_buttons:
        if 'DW' in btn.text or btn.get_attribute('data-club') == 'DW':
            dw_btn = btn
            break
    
    if dw_btn:
        driver.execute_script("arguments[0].scrollIntoView(true);", dw_btn)
        time.sleep(0.5)
        dw_btn.click()
        print('✅ DWを選択')
    else:
        print('⚠️ DWボタンが見つかりません。利用可能なボタン:')
        for btn in club_buttons[:5]:
            print(f'  - {btn.text} (data-club={btn.get_attribute("data-club")})')
    
    time.sleep(1)
    
    # 6. 距離を入力 (150y)
    print('\n📝 Step 6: 距離入力 (150y)')
    distance_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[type="number"]')
    if distance_inputs:
        distance_input = distance_inputs[0]
        driver.execute_script("arguments[0].scrollIntoView(true);", distance_input)
        time.sleep(0.5)
        
        # 既存の値をクリア
        distance_input.clear()
        distance_input.send_keys('150')
        print('✅ 距離を150yに設定')
    else:
        print('⚠️ 距離入力フィールドが見つかりません')
    
    time.sleep(1)
    
    # 7. ライを選択 (Fairway)
    print('\n📝 Step 7: ライ選択 (Fairway)')
    lie_buttons = driver.find_elements(By.CSS_SELECTOR, 'button.lie-btn, button[data-lie], .lie-button')
    print(f'  見つかったライボタン: {len(lie_buttons)}個')
    
    fairway_btn = None
    for btn in lie_buttons:
        if 'Fairway' in btn.text or btn.get_attribute('data-lie') == 'Fairway':
            fairway_btn = btn
            break
    
    if fairway_btn:
        driver.execute_script("arguments[0].scrollIntoView(true);", fairway_btn)
        time.sleep(0.5)
        fairway_btn.click()
        print('✅ Fairwayを選択')
    else:
        print('⚠️ Fairwayボタンが見つかりません')
    
    time.sleep(1)
    
    # 8. ショットを記録ボタンをクリック
    print('\n📝 Step 8: ショットを記録')
    submit_buttons = driver.find_elements(By.CSS_SELECTOR, 'button[type="submit"], .btn-submit, button.submit-btn')
    print(f'  見つかった送信ボタン: {len(submit_buttons)}個')
    
    submit_btn = None
    for btn in submit_buttons:
        if 'ショット' in btn.text or 'SHOT' in btn.text.upper():
            submit_btn = btn
            break
    
    if submit_btn:
        driver.execute_script("arguments[0].scrollIntoView(true);", submit_btn)
        time.sleep(0.5)
        
        # スクリーンショット（送信前）
        driver.save_screenshot('/tmp/tracker_before_submit.png')
        print('📸 送信前: /tmp/tracker_before_submit.png')
        
        submit_btn.click()
        print('✅ ショット記録ボタンをクリック')
        
        # 送信後の待機
        time.sleep(3)
        
        # スクリーンショット（送信後）
        driver.save_screenshot('/tmp/tracker_after_submit.png')
        print('📸 送信後: /tmp/tracker_after_submit.png')
        
    else:
        print('⚠️ ショット記録ボタンが見つかりません')
        driver.save_screenshot('/tmp/tracker_no_submit_btn.png')
    
    # 9. ブラウザコンソールのエラー確認
    print('\n📝 Step 9: ブラウザコンソールログ確認')
    logs = driver.get_log('browser')
    if logs:
        print('  ⚠️ コンソールにメッセージがあります:')
        for log in logs[-10:]:  # 最新10件
            level = log.get('level', 'INFO')
            message = log.get('message', '')
            if 'SEVERE' in level or 'ERROR' in level:
                print(f'    ❌ {level}: {message[:200]}')
            elif 'WARNING' in level:
                print(f'    ⚠️  {level}: {message[:200]}')
    else:
        print('  ✅ エラーなし')
    
    # 10. ショット履歴を確認
    print('\n📝 Step 10: ショット履歴確認')
    shot_history = driver.find_elements(By.CSS_SELECTOR, '.shot-item, .shot-record, .shot-history-item')
    print(f'  ショット履歴: {len(shot_history)}件')
    if shot_history:
        print(f'  最新のショット: {shot_history[0].text[:100]}')
    
    print('\n' + '=' * 80)
    print('✅ テスト完了')
    print('=' * 80)
    
except Exception as e:
    print(f'\n❌ エラーが発生しました: {e}')
    import traceback
    traceback.print_exc()
    
    # エラー時のスクリーンショット
    driver.save_screenshot('/tmp/tracker_error.png')
    print('📸 エラー時: /tmp/tracker_error.png')
    
    # ページソース
    print('\n📄 ページソース（最初の500文字）:')
    print(driver.page_source[:500])
    
finally:
    driver.quit()
    print('\n🔚 ブラウザを閉じました')

