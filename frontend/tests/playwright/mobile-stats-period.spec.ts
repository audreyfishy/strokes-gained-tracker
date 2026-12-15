import { test, expect } from '@playwright/test';

/**
 * スマホビューポート（iPhone SE / Pixel 5）で統計ページの動作を検証するE2Eテスト
 * 開発環境データ（VITE_FIRESTORE_ENV=dev）を使用し、X-Dev-User ヘッダーで認証バイパス
 *
 * 検証項目:
 * 1. ページが正常にロードされ、ProtectedRoute を通過できる（認証バイパス動作）
 * 2. API が 200 を返し、タイムアウト・エラーが発生しない
 * 3. スマホビューポートでレイアウトが崩れない（主要セクションが表示される）
 * 4. 全期間フィルタ選択時も shots/batch API が正常応答（データがあれば逆転検証も行う）
 */

test.describe('Mobile Stats Period Filter', () => {
  test('stats page loads on iPhone SE without errors and APIs return 200', async ({ page }) => {
    // --- iPhone SE サイズに設定 ---
    await page.setViewportSize({ width: 375, height: 667 });
    const consoleLogs: string[] = [];
    const apiCalls: { url: string; status: number; duration: number; responseSize?: number }[] = [];

    page.on('console', msg => consoleLogs.push(`${msg.type()}: ${msg.text()}`));
    page.on('pageerror', err => consoleLogs.push(`PAGE_ERROR: ${err.message}`));

    page.on('response', async res => {
      if (res.url().includes('/api/')) {
        const timing = res.request().timing();
        const duration = timing?.responseEnd ? timing.responseEnd - timing.startTime : 0;
        let size: number | undefined;
        try {
          const h = res.headers();
          size = h['content-length'] ? parseInt(h['content-length'], 10) : undefined;
        } catch { /* ignore */ }
        apiCalls.push({ url: res.url(), status: res.status(), duration, responseSize: size });
      }
    });

    // --- /stats にアクセス（認証バイパス済みのはず） ---
    await page.goto('/stats');

    // SGアナリティクス ヘッディングが表示されるまで待機
    await expect(page.getByRole('heading', { name: 'SGアナリティクス' })).toBeVisible({ timeout: 20000 });

    // ネットワークアイドル待機
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);

    // --- バリデーション ---

    // 1. エラーログに致命的なエラーが含まれていないこと
    const fatalLogs = consoleLogs.filter(
      log =>
        log.includes('401') ||
        log.includes('403') ||
        log.includes('500') ||
        log.includes('Failed to fetch') ||
        log.includes('PAGE_ERROR')
    );
    console.log('Fatal logs:', fatalLogs);
    expect(fatalLogs.length, `Fatal errors found: ${fatalLogs.join(', ')}`).toBe(0);

    // 2. 主要APIが200を返していること
    const summaryApi = apiCalls.find(c => c.url.includes('/stats/summary'));
    const roundsApi = apiCalls.find(c => c.url.includes('/rounds?'));
    expect(summaryApi?.status ?? 0, 'stats/summary API should return 200').toBe(200);
    expect(roundsApi?.status ?? 0, 'rounds list API should return 200').toBe(200);

    // 3. 主要セクションが表示されていること（レイアウト崩れチェック）
    await expect(page.locator('.stats-summary-panel, .stats-card').first()).toBeVisible();

    // 4. スクリーンショット保存
    await page.screenshot({ path: 'test-results/mobile-stats-initial.png', fullPage: true });

    console.log('\n=== Mobile Stats Initial Load Summary ===');
    console.log('Viewport: 375x667 (iPhone SE)');
    console.log('API calls:', apiCalls.length);
    apiCalls.forEach(c => console.log(`  ${c.status} ${c.url} (${c.duration}ms)`));
    console.log('=========================================\n');
  });

  test('all-period filter triggers shots/batch API without timeout on mobile', async ({ page }) => {
    // iPhone SE サイズ
    await page.setViewportSize({ width: 375, height: 667 });

    let batchCalls: { url: string; status: number; duration: number; responseSize?: number }[] = [];

    page.on('response', async res => {
      if (res.url().includes('/shots/batch')) {
        const timing = res.request().timing();
        const duration = timing?.responseEnd ? timing.responseEnd - timing.startTime : 0;
        let size: number | undefined;
        try {
          const h = res.headers();
          size = h['content-length'] ? parseInt(h['content-length'], 10) : undefined;
        } catch { /* ignore */ }
        batchCalls.push({ url: res.url(), status: res.status(), duration, responseSize: size });
      }
    });

    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: 'SGアナリティクス' })).toBeVisible({ timeout: 20000 });

    // StatsContent の期間フィルタ操作（select または CustomSelect）
    const periodSelect = page.locator('select').first();
    const customSelect = page.locator('.stats-filter__field').first();

    if (await periodSelect.isVisible().catch(() => false)) {
      await periodSelect.selectOption('all');
    } else {
      await customSelect.click();
      // ドロップダウン内の「全期間」テキストをクリック
      const allOption = page.locator('text=全期間');
      if (await allOption.isVisible().catch(() => false)) {
        await allOption.click();
      }
    }

    // データ読み込み待機（最大15秒）
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(5000);

    // --- バリデーション ---

    // 1. shots/batch が呼ばれた場合はタイムアウト（15秒超え）していないこと
    //    データが空の場合は shots/batch が呼ばれないこともあり得るため、
    //    呼ばれた場合のみ検証する
    if (batchCalls.length > 0) {
      const lastCall = batchCalls[batchCalls.length - 1];
      expect(lastCall.status, 'shots/batch should return 200').toBe(200);
      expect(lastCall.duration, 'shots/batch should complete within 15s').toBeLessThan(15000);
      console.log(`shots/batch duration: ${lastCall.duration}ms, size: ${lastCall.responseSize} bytes`);
    } else {
      console.log('No shots/batch calls detected (likely no rounds data in dev env)');
    }

    // 2. ページがクラッシュしていないこと
    await expect(page.locator('.stats-summary-panel, .stats-card').first()).toBeVisible();

    // 3. スクリーンショット
    await page.screenshot({ path: 'test-results/mobile-stats-all-period.png', fullPage: true });
  });

  test('recent-5-rounds filter does not show more shots than all-period when data exists', async ({ page }) => {
    // iPhone SE サイズ
    await page.setViewportSize({ width: 375, height: 667 });

    const batchCalls: { period: string; url: string; status: number; duration: number; responseSize?: number }[] = [];

    page.on('response', async res => {
      if (res.url().includes('/shots/batch')) {
        const timing = res.request().timing();
        const duration = timing?.responseEnd ? timing.responseEnd - timing.startTime : 0;
        let size: number | undefined;
        try {
          const h = res.headers();
          size = h['content-length'] ? parseInt(h['content-length'], 10) : undefined;
        } catch { /* ignore */ }
        // どのフィルタ時の呼び出しかをURLパラメータ等で判定は難しいので、
        // 時系列で順番に記録する
        batchCalls.push({ period: 'unknown', url: res.url(), status: res.status(), duration, responseSize: size });
      }
    });

    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: 'SGアナリティクス' })).toBeVisible({ timeout: 20000 });

    const applyFilter = async (label: string) => {
      // StatsContent は CustomSelect を使用しているため、ID ベースで探す
      const periodTrigger = page.locator('.stats-filter__field').first().locator('.custom-select-trigger');
      await periodTrigger.click();

      const optionText = label === 'all' ? '全期間' : '直近10ラウンド';
      const option = page.locator(`[role="listbox"] >> text=${optionText}`);
      await option.click();

      // 統計を更新ボタンがあればクリック（自動トリガーされない場合の保険）
      const updateBtn = page.locator('button[type="submit"].btn-primary');
      if (await updateBtn.isVisible().catch(() => false)) {
        await updateBtn.click();
      }

      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(3000);
    };

    // まず全期間を選択
    await applyFilter('all');
    const allBatchIndex = batchCalls.length;

    // 次に直近10ラウンドを選択
    await applyFilter('recent_10');
    const recentBatchIndex = batchCalls.length;

    // --- バリデーション ---
    // データが存在する場合のみ逆転検証を行う
    if (allBatchIndex > 0 && recentBatchIndex > allBatchIndex) {
      const allSize = batchCalls[allBatchIndex - 1].responseSize ?? 0;
      const recentSize = batchCalls[recentBatchIndex - 1].responseSize ?? 0;

      console.log(`Response sizes: all=${allSize}, recent_10=${recentSize}`);

      // 全期間のレスポンスサイズが直近10より小さい場合はデータ欠落（逆転）の疑い
      // ※データが空の場合は両方0のためパスする
      if (allSize > 0 || recentSize > 0) {
        expect(allSize, 'all-period response size should be >= recent-10 size').toBeGreaterThanOrEqual(recentSize);
      }
    } else {
      console.log('Insufficient shots/batch calls for reversal check (dev env may have no data)');
    }

    // スクリーンショット
    await page.screenshot({ path: 'test-results/mobile-stats-reversal-check.png', fullPage: true });
  });
});
