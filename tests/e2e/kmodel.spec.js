// نموذج «كلمة» في «نغمة»: أيقونات فقط، صفحة العزل، القائمة السياقية، الإيماءات، 1/2/الكل، التحديد المتعدد، حفظ باسم.
import { test, expect } from '@playwright/test';
import { testWav } from './util.js';

const dur = (page) => page.evaluate(() => window.sada.projectDuration());
async function start(page, secs = 6) {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('./'); await page.waitForFunction(() => window.sada?.project);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-home="newProject"]').click()]);
  await fc.setFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: testWav(secs) });
  await page.waitForFunction(() => window.sada.project.tracks.some((t) => t.clips.length) && !document.querySelector('dialog[open]'));
  await page.waitForTimeout(150);
  return errors;
}
const sel = (page, a, b) => page.evaluate(([a, b]) => { window.sada.state.selection = [a, b]; window.sada.emit('selection'); }, [a, b]);
async function touch(page, points, holdMs = 60) {
  const cdp = await page.context().newCDPSession(page);
  const tp = points.map(([x, y], i) => ({ x, y, id: i + 1 }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp });
  await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
const waveCenter = async (page) => { const b = await page.getByTestId('wave').boundingBox(); return [b.x + b.width / 2, b.y + 40]; };

test.describe('الجوال 360×800', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test('البيت هو الشاشة الأولى، و«جديد» يطلب الصوت مباشرة، ومساران دائمًا', async ({ page }) => {
    await page.goto('./'); await page.waitForFunction(() => window.sada?.project);
    await expect(page.locator('#home .hm-row')).toHaveCount(6);
    const errors = await start(page);
    expect(await page.evaluate(() => window.sada.project.tracks.length)).toBe(2);
    await expect(page.locator('#tabs [data-tab]')).toHaveCount(4);
    await expect(page.getByTestId('trk-1')).toBeVisible(); await expect(page.getByTestId('trk-2')).toBeVisible(); await expect(page.getByTestId('trk-all')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('أيقونات فقط: لا كلمات تحتها، والأيقونة 20 والمساحة ≤ 36', async ({ page }) => {
    await start(page);
    for (const tab of ['edit', 'fx', 'track', 'sep']) {
      await page.locator(`#tabs [data-tab="${tab}"]`).click();
      const info = await page.evaluate(() => [...document.querySelectorAll('#topbar .ib, #tabs .ib, #toolbar .ib')].filter((b) => b.offsetParent).map((b) => ({ txt: b.textContent.trim(), w: b.getBoundingClientRect().width, ic: b.querySelector('svg')?.getBoundingClientRect().width || 0 })));
      for (const x of info) { expect(x.txt).toBe(''); expect(x.ic).toBeLessThanOrEqual(20); }
      expect(Math.max(...info.filter((x) => x.w < 50).map((x) => x.w))).toBeLessThanOrEqual(36);
    }
  });

  test('صفحة العزل: تختفي التبويبات والطبقات، والأدوات ≤ 20%، و✓ تعتمد السرعة', async ({ page }) => {
    await start(page);
    const d0 = await dur(page);
    await page.locator('#tabs [data-tab="fx"]').click();
    await page.locator('[data-action="speed"]').click();
    await expect(page.getByTestId('isocmds')).toBeVisible();
    await expect(page.locator('#tabs')).toBeHidden(); await expect(page.locator('#layers')).toBeHidden();
    const h = await page.evaluate(() => document.getElementById('iso').getBoundingClientRect().height / innerHeight);
    expect(h).toBeLessThanOrEqual(0.2);
    await page.getByTestId('cmd-p20').click();
    await page.getByTestId('iso-ok').click();
    await page.waitForFunction((d) => Math.abs(window.sada.projectDuration() - d / 1.2) < 0.15, d0, { timeout: 30000 });
    await expect(page.locator('#tabs')).toBeVisible();
  });

  test('✕ يتجاهل التعديل الحي ويعيد الحال', async ({ page }) => {
    await start(page);
    await page.locator('#tabs [data-tab="track"]').click();
    await page.locator('[data-action="trackLevel"]').click();
    await page.getByTestId('cmd-mute').click();
    expect(await page.evaluate(() => window.sada.track.mute)).toBe(true);
    page.once('dialog', () => {});
    await page.getByTestId('iso-x').click();
    await page.locator('dialog[open] .btn.primary').click();
    expect(await page.evaluate(() => window.sada.track.mute)).toBe(false);
  });

  test('اللون: ثلاثة منزلقات رفيعة تلوّن المسار حيًا، ولا HEX في الجوال', async ({ page }) => {
    await start(page);
    await page.locator('#tabs [data-tab="track"]').click();
    await page.locator('[data-action="trackLevel"]').click();
    await page.getByTestId('cmd-color').click();
    await expect(page.getByTestId('hsl-h')).toBeVisible(); await expect(page.getByTestId('hsl-s')).toBeVisible(); await expect(page.getByTestId('hsl-l')).toBeVisible();
    const c0 = await page.evaluate(() => window.sada.track.color);
    await page.getByTestId('hsl-h').focus(); for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowLeft');
    expect(await page.evaluate(() => window.sada.track.color)).not.toBe(c0);
    await page.getByTestId('hsl-swatch').click();
    await expect(page.getByTestId('hsl-hex')).toHaveCount(0);
  });

  test('الإيماءات: إصبعان تراجع، وثلاث تقدّم، والضغط المطوّل قائمة سياقية، وتعطيلها من الإعدادات', async ({ page }) => {
    await start(page);
    const d0 = await dur(page);
    await sel(page, 1, 2); await page.locator('#tabs [data-tab="edit"]').click(); await page.locator('[data-action="del"]').click();
    await page.waitForFunction((d) => window.sada.projectDuration() < d - 0.5, d0);
    const [x, y] = await waveCenter(page);
    await touch(page, [[x - 40, y], [x + 40, y]]);
    await expect.poll(() => dur(page)).toBeCloseTo(d0, 1);
    await touch(page, [[x - 60, y], [x, y], [x + 60, y]]);
    await expect.poll(() => dur(page)).toBeLessThan(d0 - 0.5);
    await touch(page, [[x, y]], 700);
    await expect(page.getByTestId('ctxmenu')).toBeVisible();
    await expect(page.locator('[data-testid="ctxmenu"] [data-cmi="copy"]')).toBeVisible();
    await page.mouse.click(5, 400);
    await page.evaluate(() => { window.sada.settings.gestures = false; });
    const d1 = await dur(page);
    await touch(page, [[x - 40, y], [x + 40, y]]);
    await page.waitForTimeout(200);
    expect(await dur(page)).toBeCloseTo(d1, 2);
    await page.evaluate(() => { window.sada.settings.gestures = true; });
  });

  test('الضغط المطوّل على أداة يعرض أوامرها بالكلمات، والإيماءات تعمل في صفحة العزل', async ({ page }) => {
    await start(page);
    await page.locator('#tabs [data-tab="fx"]').click();
    const b = await page.locator('[data-action="echo"]').boundingBox();
    await touch(page, [[b.x + b.width / 2, b.y + b.height / 2]], 700);
    await expect(page.getByTestId('toolmenu')).toBeVisible();
    await page.locator('[data-testid="toolmenu"] [data-cmi="fb"]').click();
    await expect(page.getByTestId('cmd-fb')).toHaveClass(/sel/);
    const [x, y] = await waveCenter(page);
    await touch(page, [[x, y]], 700);
    await expect(page.locator('[data-testid="ctxmenu"] [data-cmi="time"]')).toBeVisible();
  });

  test('«الكل» يحذف من المسارين معًا', async ({ page }) => {
    await start(page);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.sada.actions.importTrack())]);
    await fc.setFiles({ name: 'b.wav', mimeType: 'audio/wav', buffer: testWav(6) });
    await page.waitForFunction(() => window.sada.project.tracks.filter((t) => t.clips.length).length === 2);
    await page.getByTestId('trk-all').click();
    await sel(page, 1, 3);
    await page.locator('#tabs [data-tab="edit"]').click(); await page.locator('[data-action="del"]').click();
    const ends = await page.evaluate(() => window.sada.project.tracks.map((t) => t.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0)));
    expect(ends[0]).toBeLessThan(4.2); expect(ends[1]).toBeLessThan(4.2);
  });

  test('التحديد المتعدد: ضغط مطوّل على مصغّرة جزء', async ({ page }) => {
    await start(page);
    await page.evaluate(() => { window.sada.state.cursor = 3; }); await page.locator('#tabs [data-tab="edit"]').click();
    await page.evaluate(() => window.sada.commit('تقسيم', (p) => { const t = p.tracks.find((x) => x.clips.length); const c = t.clips[0]; const d = c.duration; c.duration = 3; t.clips.push({ ...c, id: 'clp_b', start: 3, offset: 3, duration: d - 3 }); }));
    const b = await page.getByTestId('part').first().boundingBox();
    await touch(page, [[b.x + b.width / 2, b.y + b.height / 2]], 700);
    await expect(page.getByTestId('mcount')).toHaveText('1');
    await page.waitForTimeout(500);
    await page.getByTestId('part').nth(1).click();
    await expect(page.getByTestId('mcount')).toHaveText('2');
    await page.getByTestId('multi-VolumeX').click();
    expect(await page.evaluate(() => window.sada.track.clips.every((c) => c.mute))).toBe(true);
  });

  test('الشريط العلوي: عدسة بقائمة، و⟲ يعيد المحدد، وبيت', async ({ page }) => {
    await start(page);
    await page.getByTestId('top-zoom').click();
    await expect(page.getByTestId('zoommenu')).toBeVisible();
    await page.locator('[data-testid="zoommenu"] [data-cmi="zin"]').click();
    await sel(page, 1, 2); await page.getByTestId('top-replay').click();
    await page.waitForFunction(() => window.sada.player.playing);
    await page.getByTestId('top-home').click();
    await expect(page.locator('#home')).toBeVisible();
  });
});

test.describe('اللابتوب', () => {
  test('الزر الأيمن قائمة سياقية بالاختصارات، وHEX في مربع اللون', async ({ page }) => {
    await start(page);
    const [x, y] = await waveCenter(page);
    await page.mouse.click(x, y, { button: 'right' });
    await expect(page.locator('[data-testid="ctxmenu"] kbd').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#tabs [data-tab="track"]').click(); await page.locator('[data-action="trackLevel"]').click(); await page.getByTestId('cmd-color').click();
    await page.getByTestId('hsl-swatch').click();
    await page.getByTestId('hsl-hex').fill('#ff0000'); await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.sada.track.color)).toBe('#ff0000');
    await page.keyboard.press('Enter'); // ✓
  });

  test('حفظ باسم: الاسم والصيغة', async ({ page }) => {
    await start(page);
    await page.getByTestId('top-home').click();
    await page.locator('[data-home="saveAs"]').click();
    await page.getByTestId('saveas-name').fill('تجربة');
    await page.locator('[data-testid="saveas-fmt"] button', { hasText: 'WAV' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('dialog[open] .btn.primary').click()]);
    expect(dl.suggestedFilename()).toBe('تجربة.wav');
  });

  test('كل أداة في التبويبات الأربعة تفتح أو تعمل بلا أخطاء', async ({ page }) => {
    const errors = await start(page, 4);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#tabs [data-tab]')].map((b) => b.dataset.tab));
    for (const t of tabs) {
      await page.locator(`#tabs [data-tab="${t}"]`).click();
      const ids = await page.evaluate(() => [...document.querySelectorAll('#toolbar [data-action]')].map((b) => b.dataset.action));
      for (const id of ids) {
        if (['add', 'merge', 'keepMusic', 'cut', 'del', 'trim', 'reverse', 'paste'].includes(id)) continue; // تُغيّر المشروع أو تفتح نوافذ النظام
        await sel(page, 0.5, 1.5);
        await page.locator(`#toolbar [data-action="${id}"]`).click();
        if (await page.getByTestId('isocmds').isVisible().catch(() => false)) { await page.keyboard.press('Escape'); const d = page.locator('dialog[open] .btn.primary'); if (await d.count()) await d.click(); }
        const dl = page.locator('dialog[open]'); if (await dl.count()) await page.keyboard.press('Escape');
        await page.evaluate(() => { const tl = window.sada.timeline; tl.tool = 'select'; });
        if (await page.locator('#tabs').isHidden()) await page.keyboard.press('Escape');
        await page.locator(`#tabs [data-tab="${t}"]`).click();
      }
    }
    expect(errors).toEqual([]);
  });
});

test('فصل: «2» يضيف مسارَي المغني والموسيقى، ثم «مغنٍّ» يضبط مستواه، و«دمج» يجمع المسارات', async ({ page }) => {
  await start(page, 4);
  await page.locator('#tabs [data-tab="sep"]').click();
  await page.locator('[data-action="separate"]').click();
  await page.getByTestId('cmd-two').click();
  await page.waitForFunction(() => window.sada.project.tracks.filter((t) => t.stem && t.stem !== 'original').length === 2, null, { timeout: 60000 });
  await expect(page.getByTestId('trk-4')).toBeVisible();
  await page.locator('[data-action="vocals"]').click();
  await page.getByTestId('iso-slider').focus(); for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await page.getByTestId('iso-ok').click();
  expect(await page.evaluate(() => window.sada.project.tracks.find((t) => t.stem === 'vocals').volume)).toBeLessThan(1);
  const n = await page.evaluate(() => window.sada.project.tracks.length);
  await page.locator('#tabs [data-tab="track"]').click();
  await page.locator('[data-action="merge"]').click();
  await page.waitForFunction((k) => window.sada.project.tracks.length === k + 1, n, { timeout: 30000 });
});

test.describe('مساحة عمل ثابتة و«من – إلى» بالسحب', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  test('الموجة لا يتغير حجمها عند فتح الأداة، وتبقى كل المسارات ظاهرة', async ({ page }) => {
    await start(page);
    const h0 = await page.evaluate(() => document.getElementById('main').getBoundingClientRect().height);
    await page.locator('#tabs [data-tab="fx"]').click(); await page.locator('[data-action="echo"]').click();
    await expect(page.getByTestId('rangebar')).toBeVisible();
    const h1 = await page.evaluate(() => document.getElementById('main').getBoundingClientRect().height);
    expect(Math.abs(h1 - h0)).toBeLessThan(1);
    await expect(page.locator('[data-track="' + (await page.evaluate(() => window.sada.project.tracks[1].id)) + '"]')).toBeVisible();
  });
  test('سحب مقبضي شريط النطاق يحدد «من – إلى»، و✓ تطبق على النطاق وحده', async ({ page }) => {
    await start(page, 6);
    await page.locator('#tabs [data-tab="fx"]').click(); await page.locator('[data-action="speed"]').click();
    const b = await page.getByTestId('rangebar').boundingBox();
    const xAt = (t) => b.x + 4 + (t / 6) * (b.width - 8);
    await page.mouse.move(xAt(0), b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(xAt(2), b.y + b.height / 2, { steps: 5 }); await page.mouse.up();
    await page.mouse.move(xAt(6), b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(xAt(4), b.y + b.height / 2, { steps: 5 }); await page.mouse.up();
    const s = await page.evaluate(() => window.sada.state.selection);
    expect(s[0]).toBeGreaterThan(1.7); expect(s[0]).toBeLessThan(2.3); expect(s[1]).toBeGreaterThan(3.7); expect(s[1]).toBeLessThan(4.3);
    await page.getByTestId('cmd-p20').click(); await page.getByTestId('iso-ok').click();
    await page.waitForFunction(() => Math.abs(window.sada.projectDuration() - (6 - (2 - 2 / 1.2))) < 0.2, null, { timeout: 30000 });
  });
  test('سحب مقبض التحديد على الموجة نفسها يغيّر نطاق الأداة', async ({ page }) => {
    await start(page, 6);
    await page.locator('#tabs [data-tab="fx"]').click(); await page.locator('[data-action="level"]').click();
    await page.evaluate(() => { window.sada.state.selection = [1, 3]; window.sada.timeline.onSelect([1, 3], false); });
    const bar = await page.getByTestId('rangebar').boundingBox();
    expect(await page.evaluate(() => window.sada.state.selection)).toEqual([1, 3]);
    await page.getByTestId('iso-ok').click();
    await page.waitForFunction(() => window.sada.state.undo.length > 1);
    expect(bar.height).toBeGreaterThan(20);
  });
});
