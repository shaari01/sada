"""يكتب دليل-نغمة.docx من guide.json وصور الأيقونات التي يولّدها make-guide.mjs."""
import json, sys, os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

tmp, dest = sys.argv[1], sys.argv[2]
data = json.load(open(os.path.join(tmp, 'guide.json'), encoding='utf-8'))
FONT = 'Arial'  # موجود في ويندوز وأندرويد (أو بديله)، ويدعم العربية
ACCENT = RGBColor(0x02, 0x88, 0xC7)

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
for m in ('left_margin', 'right_margin'): setattr(sec, m, Cm(1.6))
for m in ('top_margin', 'bottom_margin'): setattr(sec, m, Cm(1.6))
# right-to-left section
sec._sectPr.append(OxmlElement('w:bidi'))

def rtl_par(p):
    pPr = p._p.get_or_add_pPr(); b = OxmlElement('w:bidi'); pPr.append(b)  # bidi paragraphs start at the right by default

def run(p, text, size=11, bold=False, color=None):
    r = p.add_run(text); r.font.name = FONT; r.font.size = Pt(size); r.bold = bold
    rPr = r._r.get_or_add_rPr(); fonts = rPr.find(qn('w:rFonts'))
    if fonts is None: fonts = OxmlElement('w:rFonts'); rPr.append(fonts)
    for a in ('w:ascii', 'w:hAnsi', 'w:cs'): fonts.set(qn(a), FONT)
    rPr.append(OxmlElement('w:rtl'))
    szcs = OxmlElement('w:szCs'); szcs.set(qn('w:val'), str(int(size * 2))); rPr.append(szcs)
    if bold: rPr.append(OxmlElement('w:bCs'))
    if color: r.font.color.rgb = color
    return r

def shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr(); s = OxmlElement('w:shd'); s.set(qn('w:val'), 'clear'); s.set(qn('w:color'), 'auto'); s.set(qn('w:fill'), hexcolor); tcPr.append(s)

p = doc.add_paragraph(); rtl_par(p); run(p, 'دليل أدوات «نغمة»', 22, True)
p = doc.add_paragraph(); rtl_par(p); run(p, 'الصوت والموسيقى · ' + data['date'], 11, color=RGBColor(0x5F, 0x6B, 0x76))
p = doc.add_paragraph(); rtl_par(p)
run(p, 'كل تبويب وتحته أدواته: صورة الأيقونة، ووظيفة الأداة في سطر واحد، واختصارها على اللابتوب (يمكن تغيير الاختصارات من «مساعدة ← اختصارات لوحة المفاتيح»). في البرنامج، اضغط مطولًا على أي أداة ليظهر سطر شرحها.', 10)

for t in data['tabs']:
    p = doc.add_paragraph(); rtl_par(p); p.paragraph_format.space_before = Pt(12); p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(os.path.join(tmp, t['icon'] + '.png'), width=Cm(0.6)); run(p, '  تبويب ' + t['label'], 15, True, ACCENT)
    tbl = doc.add_table(rows=0, cols=4); tbl.autofit = False
    tblPr = tbl._tbl.tblPr; bv = OxmlElement('w:bidiVisual'); tblPr.append(bv)
    widths = (Cm(1.0), Cm(4.2), Cm(10.2), Cm(2.4))
    for gc, w in zip(tbl._tbl.tblGrid.findall(qn('w:gridCol')), widths): gc.set(qn('w:w'), str(int(w.twips)))
    for i, x in enumerate(t['tools']):
        cells = tbl.add_row().cells
        for c, w in zip(cells, widths): c.width = w
        if i % 2 == 0:
            for c in cells: shade(c, 'F1F6FA')
        cp = cells[0].paragraphs[0]; cp.alignment = WD_ALIGN_PARAGRAPH.CENTER; cp.add_run().add_picture(os.path.join(tmp, x['icon'] + '.png'), width=Cm(0.5))
        for c, (txt, b, sz) in zip(cells[1:], ((x['label'], True, 11), (x.get('hint', ''), False, 10), (x.get('key', ''), False, 9))):
            cp = c.paragraphs[0]; rtl_par(cp); run(cp, txt, sz, b)
        cells[3].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.LEFT

doc.core_properties.title = 'دليل نغمة'
doc.save(dest)
print('docx:', dest)
