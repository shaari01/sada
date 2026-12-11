// يولّد src/ui/icons.js من أسماء الأيقونات المستعملة فعلًا في الشيفرة (لا تُحمَّل كل مكتبة lucide).
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icons } from 'lucide';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js') && !p.endsWith('icons.js')) files.push(p); } }; walk(root);
const used = new Set(['Info', 'Circle']);
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/'([A-Z][A-Za-z0-9]*)'/g)) if (icons[m[1]]) used.add(m[1]);
const list = [...used].sort();
writeFileSync(join(root, 'ui', 'icons.js'), `// مولَّد بـ scripts/gen-icons.mjs\nimport { createElement, ${list.join(', ')} } from 'lucide';\nimport { U } from './uicons.js';\nconst I = { ${list.join(', ')} };\nexport function icon(name, size = 22) {\n  let el;\n  if (U[name]) { const w = document.createElement('div'); w.innerHTML = \`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">\${U[name]}</svg>\`; el = w.firstChild; }\n  else el = createElement(I[name] || Circle);\n  el.setAttribute('stroke-width', '1.5'); el.setAttribute('data-k', name); el.setAttribute('width', size); el.setAttribute('height', size); el.setAttribute('aria-hidden', 'true'); el.classList.add('ic');\n  return el;\n}\n`);
console.log(list.length + ' icons');
