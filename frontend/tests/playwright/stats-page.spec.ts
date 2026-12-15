import { test, expect } from '@playwright/test';

function assertBox(box: { width: number; height: number } | null): asserts box is { width: number; height: number } {
  if (!box) {
    throw new Error('Bounding box was null');
  }
}

test.describe('Stats page visual layout', () => {
  test('charts stay within expected frames without overlap', async ({ page }) => {
    await page.goto('/stats');

    await expect(page.getByRole('heading', { name: 'SGアナリティクス' })).toBeVisible();

    const radarCanvas = page.locator('.sg-radar-chart canvas');
    await expect(radarCanvas).toBeVisible();
    const radarBox = await radarCanvas.boundingBox();
    assertBox(radarBox);
    expect(radarBox.width).toBeGreaterThanOrEqual(300);
    expect(radarBox.height).toBeGreaterThanOrEqual(300);

    const scatterContainer = page.locator('.chart-container--pin');
    await expect(scatterContainer).toBeVisible();
    const scatterBox = await scatterContainer.boundingBox();
    assertBox(scatterBox);
    expect(scatterBox.width).toBeGreaterThan(400);

    await expect(page.getByText('Shots (≤30y)')).toBeVisible();
    await expect(page.getByText('30y+ (練習)')).toBeVisible();

    const practiceMarkers = page.locator('path[name="30y+ (練習)"]');
    await expect(practiceMarkers.first()).toBeVisible();
    await practiceMarkers.first().click();

    const valueTag = page.locator('.value-tag');
    await expect(valueTag.first()).toHaveText('30y+');

    const background = page.locator('.scatter-background');
    const bgBox = await background.boundingBox();
    assertBox(bgBox);
    expect(bgBox.width).toBeLessThanOrEqual(scatterBox.width + 1);
    expect(bgBox.height).toBeLessThanOrEqual(scatterBox.height + 1);

    await expect(page.locator('.chart-meta--pin')).toContainText('30yを超えたショット');
  });
});
