import { test, expect } from '@playwright/test';
import { openApp, importWav, dragSelect, tool, newProject } from './util.js';
// the three target screens of spec v2: phone 360×800, tablet 800×1280, laptop 1366×768
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
for (const [name, d, ui] of [
  ['phone', { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: ANDROID }, 'mobile'],
  ['tablet', { viewport: { width: 800, height: 1280 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: ANDROID.replace(' Mobile', '') }, 'tablet'],
  ['laptop', { viewport: { width: 1366, height: 768 }, hasTouch: true }, 'laptop'],
]) {
  test.describe(name, () => {
    test.use(d);
    test(`layout and touch editing on ${name}`, async ({ page }) => {
      const errors = await openApp(page);
      await newProject(page);
      await importWav(page);
      if (name !== 'laptop') expect(await page.evaluate(() => document.documentElement.dataset.ui)).toBe(ui);
      // no horizontal page overflow; toolbar buttons are big enough to touch
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.querySelector('.tl-ruler').getBoundingClientRect().width <= window.innerWidth)).toBe(true);
      const b = await page.locator('#toolbar .tbtn').first().boundingBox(); expect(b.width).toBeGreaterThanOrEqual(48); expect(b.height).toBeGreaterThanOrEqual(48); expect(b.height).toBeLessThanOrEqual(64);
      // every tab is visible on screen (no hidden tab off the edge)
      for (const t of await page.locator('#tabs [data-tab]').all()) { const tb = await t.boundingBox(); expect(tb.x).toBeGreaterThanOrEqual(-1); expect(tb.x + tb.width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth) + 1); }
      // touch-drag selection then cut via tap
      const box = await page.getByTestId('wave').boundingBox(); const y = box.y + box.height / 2;
      await page.touchscreen.tap(box.x + box.width * 0.2, y);
      expect(await page.evaluate(() => window.sada.state.cursor)).toBeGreaterThan(0.5);
      await dragSelect(page, 0.2, 0.5);
      await tool(page, 'cut');
      expect(await page.evaluate(() => window.sada.projectDuration())).toBeLessThan(5.5);
      await page.screenshot({ path: `test-results/dev-${name}.png` });
      // touch-safe sliders: tapping the track or swiping across it must not change the value; dragging the thumb does
      await tool(page, 'amplify');
      const tr = page.locator('dialog .sr-track').first(); const tb = await tr.boundingBox();
      const before = await page.locator('dialog .sr-val').first().textContent();
      await page.touchscreen.tap(tb.x + tb.width * 0.95, tb.y + tb.height / 2);
      expect(await page.locator('dialog .sr-val').first().textContent()).toBe(before);
      await page.screenshot({ path: `test-results/dev-${name}-dialog.png` });
      // isolation page: ✕ asks before discarding
      await page.locator('dialog .dlg-x').click(); await page.locator('dialog:last-of-type .btn.primary').click();
      await expect(page.locator('dialog')).toHaveCount(0);
      await page.locator('#viewSwitch [data-view="multi"]').click();
      await page.screenshot({ path: `test-results/dev-${name}-multi.png` });
      expect(errors).toEqual([]);
    });
  });
}
