// صفحة «دليل الأدوات»: كل تبويب وتحته أدواته، مع صورة الأيقونة، ووظيفتها في سطر، واختصارها على اللابتوب.
// تُبنى من خريطة الأدوات نفسها، فلا يختلف الدليل عن البرنامج. ملفا PDF وDOCX يُولَّدان منها (scripts/make-guide.mjs).
import { h, dialog } from './dom.js';
import { icon } from './icons.js';
import { TABS } from './toolmap.js';
import { keyMap } from './desktop.js';

export function guideSections(actions, km = keyMap()) {
  return TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon, tools: t.tools.filter((x) => !actions || actions[x.id]).map((x) => ({ ...x, key: km[x.id] || '' })) }));
}

export function setupGuide(app) {
  const A = app.actions;
  A.guide = async () => {
    const base = import.meta.env?.BASE_URL || './';
    const secs = guideSections(A);
    const body = h('div', { class: 'guide' },
      h('p', { class: 'note' }, 'كل تبويب وأدواته. على اللابتوب تظهر اختصارات لوحة المفاتيح، ويمكن تغييرها من «مساعدة ← اختصارات لوحة المفاتيح». اضغط مطولًا على أي أداة في البرنامج ليظهر سطر شرحها.'),
      h('div', { class: 'guide-dl' },
        h('a', { class: 'chip', href: base + 'docs/دليل-نغمة.pdf', download: 'دليل-نغمة.pdf' }, icon('Download', 14), ' PDF'),
        h('a', { class: 'chip', href: base + 'docs/دليل-نغمة.docx', download: 'دليل-نغمة.docx' }, icon('Download', 14), ' DOCX')),
      ...secs.map((s) => h('section', { class: 'guide-tab', 'data-guide-tab': s.id },
        h('h3', {}, icon(s.icon, 18), ' ', s.label),
        h('ul', {}, ...s.tools.map((x) => h('li', { 'data-guide-tool': x.id },
          h('span', { class: 'g-ic' }, icon(x.icon, 20)), h('b', {}, x.label), h('span', { class: 'g-hint' }, x.hint || ''), x.key ? h('kbd', {}, x.key) : h('span')))))));
    await dialog({ title: 'دليل الأدوات', wide: true, body, actions: [{ label: 'إغلاق', value: true, primary: true }] });
  };
}
