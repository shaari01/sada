import { test, expect } from '@playwright/test';
import { openApp, importWav, dragSelect, tool, newProject } from './util.js';

const ANDROID_TAB = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

test.describe('tablet', () => {
  test.use({ viewport: { width: 800, height: 1280 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: ANDROID_TAB });
  test('tablet: properties panel always visible and collapsible', async ({ page }) => {
    const errors = await openApp(page); await newProject(page);
    await importWav(page, 'a.wav');
    expect(await page.evaluate(() => document.documentElement.dataset.ui)).toBe('tablet');
    await expect(page.locator('#props .pnl')).toHaveCount(2);
    await expect(page.locator('#menubar')).toBeHidden();
    // choose a part → its properties appear
    await page.getByTestId('card').first().click();
    await expect(page.locator('#props .pnl').first()).toContainText('يبدأ');
    // mute from the panel
    await page.locator('#props .prop-btns .chip', { hasText: 'كتم' }).first().click();
    expect(await page.evaluate(() => window.sada.project.tracks[0].clips[0].mute)).toBe(true);
    await page.screenshot({ path: 'test-results/tablet-props.png' });
    // collapse with one touch, then reopen
    await page.locator('.side-toggle').click();
    expect(await page.evaluate(() => document.body.classList.contains('side-collapsed'))).toBe(true);
    await expect(page.locator('#props')).toBeHidden();
    await page.locator('.side-toggle').click();
    await expect(page.locator('#props')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('laptop', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test('laptop: menu bar, options bar, status zoom, history, right-click, shortcuts', async ({ page }) => {
    const errors = await openApp(page); await newProject(page);
    await importWav(page, 'b.wav');
    expect(await page.evaluate(() => document.documentElement.dataset.ui)).toBe('laptop');
    for (const s of ['#menubar', '#statusbar', '#optbar', '#projTabs']) await expect(page.locator(s)).toBeVisible();
    // menu: Edit → select all
    await page.locator('#menubar [data-menu="edit"]').click();
    await expect(page.locator('.menu')).toBeVisible();
    await page.locator('.menu button', { hasText: 'تحديد الكل' }).click();
    expect(await page.evaluate(() => window.sada.state.selection[1])).toBeGreaterThan(5);
    // options bar: type the selection numerically
    const from = page.locator('#optbar .opt-sel input').first(); await from.fill('1'); await from.press('Enter');
    expect(await page.evaluate(() => window.sada.state.selection[0])).toBeCloseTo(1, 2);
    // status bar zoom percentage
    const z = page.locator('.zoom-inp'); await z.fill('200'); await z.press('Enter');
    expect(await page.evaluate(() => window.sada.timeline.pps)).toBe(200);
    // right-click on the waveform → delete the selection
    const box = await page.getByTestId('wave').boundingBox();
    await dragSelect(page, 0.1, 0.3);
    await page.mouse.click(box.x + box.width * 0.2, box.y + 10, { button: 'right' });
    await expect(page.locator('.menu.ctx')).toBeVisible();
    await page.screenshot({ path: 'test-results/laptop-ctx.png' });
    await page.keyboard.press('Escape'); await expect(page.locator('.menu')).toHaveCount(0);
    await tool(page, 'del');
    // history panel lists the step and clicking the base undoes it
    await expect(page.locator('#props .hist li')).toHaveCount(3);
    await page.locator('#props .hist li[data-h="0"]').click();
    expect(await page.evaluate(() => window.sada.state.undo.length)).toBe(1);
    await expect(page.locator('#props .hist li.redo')).toHaveCount(1);
    // change a shortcut: split → K
    await page.locator('#menubar [data-menu="help"]').click();
    await page.locator('.menu button', { hasText: 'اختصارات' }).click();
    await page.locator('dialog [data-key-for="split"]').click();
    await page.keyboard.press('k');
    await expect(page.locator('dialog [data-key-for="split"]')).toHaveText('K');
    await page.locator('dialog .btn.primary').click();
    await page.evaluate(() => { window.sada.state.cursor = 2; });
    await page.locator('#timeline').hover();
    await page.keyboard.press('k');
    expect(await page.evaluate(() => window.sada.project.tracks[0].clips.length)).toBe(2);
    expect(await page.evaluate(() => document.body.innerText.includes('null'))).toBe(false);
    await page.screenshot({ path: 'test-results/laptop.png' });
    expect(errors).toEqual([]);
  });
});

test.describe('phone guide', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test('tools guide: every tab with its tools, icons and download links', async ({ page, request }) => {
    const errors = await openApp(page);
    await page.locator('#homeBtn').click(); await page.locator('#home [data-home="settings"]').click();
    await page.locator('dialog [data-action="guide"]').click();
    await expect(page.locator('dialog [data-guide-tab]')).toHaveCount(8);
    expect(await page.locator('dialog [data-guide-tool] svg').count()).toBeGreaterThan(60);
    await expect(page.locator('dialog [data-guide-tool="split"]')).toContainText('تقسيم');
    expect(await page.evaluate(() => document.body.innerText.includes('null'))).toBe(false);
    await page.screenshot({ path: 'test-results/guide-phone.png' });
    for (const ext of ['pdf', 'docx']) { const href = await page.locator(`dialog .guide-dl a[href$="${ext}"]`).getAttribute('href'); const r = await request.get(new URL(href, page.url()).href); expect(r.status()).toBe(200); }
    expect(errors).toEqual([]);
  });
});
