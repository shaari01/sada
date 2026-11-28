// يولّد «دليل-نغمة» بصيغتي PDF وDOCX من خريطة الأدوات نفسها (src/ui/toolmap.js)، فلا يختلف الدليل عن البرنامج.
// التشغيل: node scripts/make-guide.mjs  (يحتاج Playwright/Chromium وخطًا عربيًا مثبتًا، وpython3 مع python-docx)
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icons } from 'lucide';
import { chromium } from 'playwright';
import { TABS } from '../src/ui/toolmap.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'docs');
const tmp = join(root, 'node_modules', '.guide-tmp');
mkdirSync(out, { recursive: true }); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });

const ACCENT = '#0288C7';
const svg = (name, size = 22, color = ACCENT) => {
  const node = icons[name]; if (!node) throw new Error('missing icon ' + name);
  const kids = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${kids}</svg>`;
};
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// tools that exist only as menu entries without a working action are left out (same rule as the app)
const HIDDEN = new Set(['importPrograms']);
const tabs = TABS.map((t) => ({ ...t, tools: t.tools.filter((x) => !HIDDEN.has(x.id)) }));
const date = new Date().toISOString().slice(0, 10);

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>دليل نغمة</title><style>
@page { size: A4; margin: 16mm 14mm; }
body { font-family: 'Noto Sans Arabic', 'DejaVu Sans', sans-serif; color: #1a1a1a; font-size: 11pt; margin: 0; }
header { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #4FC3F7; padding-bottom: 10px; margin-bottom: 8px; }
.logo { width: 54px; height: 54px; border-radius: 12px; background: #121212; color: #4FC3F7; font-size: 36px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
h1 { margin: 0; font-size: 22pt; } header p { margin: 2px 0 0; color: #5f6b76; }
.intro { color: #3d4650; font-size: 10pt; margin: 6px 0 4px; }
section { break-inside: auto; margin-top: 14px; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 14pt; color: ${ACCENT}; margin: 0 0 4px; padding: 4px 0; border-bottom: 1px solid #d7dde2; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
td { padding: 5px 6px; vertical-align: middle; border-bottom: 1px solid #eceff2; }
tr { break-inside: avoid; } tr:nth-child(odd) td { background: #f4f8fb; }
td.ic { width: 26px; } td.nm { width: 30%; font-weight: 700; } td.k { width: 70px; text-align: left; direction: ltr; font-family: 'DejaVu Sans Mono', monospace; font-size: 9pt; color: #5f6b76; }
</style></head><body>
<header><div class="logo">ن</div><div><h1>دليل أدوات «نغمة»</h1><p>الصوت والموسيقى · ${date}</p></div></header>
<p class="intro">كل تبويب وتحته أدواته: صورة الأيقونة، ووظيفة الأداة في سطر واحد، واختصارها على اللابتوب (يمكن تغيير الاختصارات من «مساعدة ← اختصارات لوحة المفاتيح»). في البرنامج، اضغط مطولًا على أي أداة ليظهر سطر شرحها.</p>
${tabs.map((t) => `<section><h2>${svg(t.icon, 22)} تبويب ${esc(t.label)}</h2><table>${t.tools.map((x) => `<tr><td class="ic">${svg(x.icon, 18)}</td><td class="nm">${esc(x.label)}</td><td>${esc(x.hint || '')}</td><td class="k">${esc(x.key || '')}</td></tr>`).join('')}</table></section>`).join('')}
</body></html>`;
writeFileSync(join(tmp, 'guide.html'), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('file://' + join(tmp, 'guide.html'));
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: join(out, 'دليل-نغمة.pdf'), format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' } });
// icon images for the DOCX
const names = [...new Set(tabs.flatMap((t) => [t.icon, ...t.tools.map((x) => x.icon)]))];
for (const n of names) {
  await page.setContent(`<body style="margin:0;background:transparent">${svg(n, 96)}</body>`);
  await page.locator('svg').screenshot({ path: join(tmp, n + '.png'), omitBackground: true });
}
await browser.close();
writeFileSync(join(tmp, 'guide.json'), JSON.stringify({ date, tabs }));
execFileSync('python3', [join(root, 'scripts', 'make-guide-docx.py'), tmp, join(out, 'دليل-نغمة.docx')], { stdio: 'inherit' });
rmSync(tmp, { recursive: true, force: true });
console.log('guide written to public/docs/');
