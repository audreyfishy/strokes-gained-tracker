import { test } from '@playwright/test';

test('Measure layout widths on /rounds (iPhone SE 375px)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/rounds');
  await page.waitForSelector('.history-hero');
  const layoutWidth = await page.evaluate(() => {
    const layout = document.querySelector('.layout-shell');
    const historyShell = document.querySelector('.history-shell');
    const hero = document.querySelector('.history-hero');
    const rects: any = {} as any;
    rects.layout = layout ? layout.getBoundingClientRect().toJSON() : null;
    rects.historyShell = historyShell ? historyShell.getBoundingClientRect().toJSON() : null;
    rects.hero = hero ? hero.getBoundingClientRect().toJSON() : null;
    return rects;
  });
  console.log('Layout rect:', JSON.stringify(layoutWidth, null, 2));
});