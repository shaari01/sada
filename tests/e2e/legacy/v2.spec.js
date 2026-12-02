import { test, expect } from '@playwright/test';
import { openApp, importWav, tool, testWav, dragSelect, dur } from './util.js';
import { encodeWAV } from '../../src/export/wav.js';

const last = (page) => page.evaluate(() => window.sada.state.undo.at(-1)?.label);
const waitLabel = (page, l) => page.waitForFunction((x) => window.sada.state.undo.at(-1)?.label === x, l, { timeout: 30000 });
const apply = (page) => page.locator('dialog .btn.primary').last().click();
// 2 s tone, 2 s silence, 2 s tone, 2 s silence, 2 s tone
function gappy() { const sr = 44100, n = sr * 10, L = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; if (Math.floor(t / 2) % 2 === 0) L[i] = 0.4 * Math.sin(2 * Math.PI * 330 * t); } return Buffer.from(encodeWAV({ sampleRate: sr, channels: [L, L.slice()] })); }

test('v2: home screen, name and dark theme', async ({ page }) => {
  await page.goto('./'); await page.waitForFunction(() => window.sada?.project);
  await expect(page.locator('#home h1')).toHaveText('نغمة');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(18, 18, 18)');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase())).toBe('#4FC3F7');
  await page.locator('#home [data-home="settings"]').click(); await expect(page.locator('dialog .settings')).toBeVisible();
  await page.locator('dialog .settings .seg button', { hasText: 'التابلت' }).click();
  expect(await page.evaluate(() => document.documentElement.dataset.ui)).toBe('tablet');
  await page.locator('dialog .settings .seg button', { hasText: 'تلقائي' }).click();
  await page.locator('dialog footer .btn').click();
  await page.locator('#home [data-home="new"]').click();
  await expect(page.locator('#tabs [data-tab]')).toHaveCount(8);
});

test('v2: parts — split at silences, part menu, duplicate, mute', async ({ page }) => {
  const errors = await openApp(page);
  await importWav(page, 'gappy.wav', gappy());
  await tool(page, 'splitAuto'); await page.locator('dialog .seg button', { hasText: 'عند السكتات' }).click(); await apply(page);
  await waitLabel(page, 'تقسيم إلى أجزاء');
  await expect(page.getByTestId('card')).toHaveCount(3);
  // ⋮ on part 2 → level 50%
  await page.locator('[data-part-menu="1"]').click(); await page.locator('[data-pm="level"]').click();
  await page.locator('dialog .sr-val').first().click(); await page.locator('dialog .sr-edit').fill('50'); await page.keyboard.press('Enter');
  await apply(page); await waitLabel(page, 'مستوى الجزء');
  expect(await page.evaluate(() => window.sada.project.tracks[0].clips.map((c) => c.gain).sort())).toContain(0.5);
  // mute + duplicate
  await page.locator('[data-part-menu="0"]').click(); await page.locator('[data-pm="mute"]').click(); await waitLabel(page, 'كتم الجزء');
  await page.locator('[data-part-menu="2"]').click(); await page.locator('[data-pm="dup"]').click(); await waitLabel(page, 'تكرار الجزء');
  await expect(page.getByTestId('card')).toHaveCount(4);
  expect(await dur(page)).toBeGreaterThan(11);
  await page.screenshot({ path: 'test-results/v2-parts.png' });
  expect(errors).toEqual([]);
});

test('v2: speed %, match duration, remove silences, repeats', async ({ page }) => {
  const errors = await openApp(page);
  await importWav(page, 'gappy.wav', gappy());
  await tool(page, 'speed'); await page.locator('dialog .pct-btn[data-pct="-10"]').click(); await apply(page); await waitLabel(page, 'تغيير السرعة');
  expect(await dur(page)).toBeCloseTo(10 / 0.9, 0);
  await page.locator('#topActions [aria-label="تراجع"]').click();
  await tool(page, 'speed'); await page.locator('dialog .pct-inp').fill('7'); await apply(page); await waitLabel(page, 'تغيير السرعة');
  expect(await dur(page)).toBeCloseTo(10 / 1.07, 0);
  await page.locator('#topActions [aria-label="تراجع"]').click();
  await tool(page, 'selectAll'); await tool(page, 'matchDuration'); await page.locator('dialog input[type=number]').fill('8'); await apply(page); await waitLabel(page, 'مطابقة مدة');
  expect(Math.abs((await dur(page)) - 8)).toBeLessThan(0.1);
  await page.locator('#topActions [aria-label="تراجع"]').click();
  await tool(page, 'selectAll'); await tool(page, 'removeSilences'); await apply(page); await waitLabel(page, 'حذف السكتات');
  expect(await dur(page)).toBeLessThan(7); // two 2-s silences → 0.25 s each
  await tool(page, 'detectRepeats'); await page.waitForTimeout(800);
  if (await page.locator('dialog .rep-list').count()) await page.locator('dialog footer .btn').first().click();
  expect(errors).toEqual([]);
});

test('v2: tone and space tools apply with preview', async ({ page }) => {
  const errors = await openApp(page);
  await importWav(page, 'song.wav', testWav(5));
  await dragSelect(page, 0.1, 0.6);
  for (const [id, label] of [['eqSimple', 'معادل بسيط'], ['eqPresets', 'قوالب الآلات'], ['eq', 'معادل متقدم'], ['autoPan', 'التموج'], ['width', 'الاتساع']]) {
    await tool(page, id); await page.waitForFunction(() => window.sada.player.playing && window.sada.player.preview);
    await apply(page); await waitLabel(page, label);
  }
  await tool(page, 'pan'); await page.locator('dialog .chip', { hasText: 'يسار' }).click(); await apply(page); await waitLabel(page, 'توزيع المسار');
  expect(await page.evaluate(() => window.sada.project.tracks[0].pan)).toBe(-1);
  // pan line: tap on the wave adds a point
  await tool(page, 'panEnvTool');
  const box = await page.getByTestId('wave').boundingBox(); await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.2);
  expect(await page.evaluate(() => window.sada.project.tracks[0].panEnv.length)).toBeGreaterThan(0);
  const mix = await page.evaluate(async () => { const m = await window.sada.renderMixdown(); let l = 0, r = 0; for (let i = 0; i < m.channels[0].length; i += 50) { l += Math.abs(m.channels[0][i]); r += Math.abs(m.channels[1][i]); } return { l, r }; });
  expect(mix.r).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('v2: separate into singer + music, levels, keep one', async ({ page }) => {
  const errors = await openApp(page);
  await importWav(page, 'song.wav', testWav(4));
  await tool(page, 'separate'); await apply(page);
  await page.waitForFunction(() => window.sada.project.tracks.length === 3, null, { timeout: 60000 });
  expect(await page.evaluate(() => window.sada.project.tracks.map((t) => t.stem))).toEqual(['original', 'vocals', 'music']);
  await tool(page, 'stemLevels'); await page.locator('dialog .sr-val').first().click(); await page.locator('dialog .sr-edit').fill('0'); await page.keyboard.press('Enter');
  await apply(page); await waitLabel(page, 'مستوى المغني والموسيقى');
  expect(await page.evaluate(() => window.sada.project.tracks[1].mute)).toBe(true);
  await tool(page, 'keepVocals'); await waitLabel(page, 'المغني فقط');
  expect(await page.evaluate(() => window.sada.project.tracks.map((t) => t.mute))).toEqual([true, false, true]);
  expect(errors).toEqual([]);
});

test.describe('phone isolation page', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  test('opens full screen with ✓ / ✕ and the back button asks first', async ({ page }) => {
    const errors = await openApp(page);
    await importWav(page, 'song.wav', testWav(5));
    await tool(page, 'echo');
    const d = page.locator('dialog.iso'); await expect(d).toBeVisible();
    const bb = await d.boundingBox(); expect(bb.width).toBeGreaterThan(355); expect(bb.height).toBeGreaterThan(790);
    await expect(page.getByTestId('iso-wave')).toBeVisible(); await expect(d.locator('.dlg-ok')).toBeVisible();
    await page.screenshot({ path: 'test-results/v2-iso-phone.png' });
    await page.goBack(); await expect(page.locator('dialog', { hasText: 'تجاهل كل التغييرات' })).toBeVisible();
    await page.locator('dialog:last-of-type .btn.primary').click(); await expect(page.locator('dialog')).toHaveCount(0);
    await tool(page, 'echo'); await page.locator('dialog .dlg-ok').click(); await waitLabel(page, 'صدى (Echo)');
    expect(errors).toEqual([]);
  });
});
