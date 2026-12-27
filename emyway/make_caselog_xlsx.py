# 產生 emyway Case Log 批次匯入用的 Excel  →  python make_caselog_xlsx.py
# 用法：python make_caselog_xlsx.py 資料.json  →  同一個資料夾會出現 caselog_匯入.xlsx，交給使用者上傳。
# 資料.json 是 [[項目, 病歷號, 日期, 筆記], ...]。有病歷號，不要放進 repo。
# ponytail: 只用標準庫（zipfile + 手寫 XML）。欄位全是文字、沒有日期格式也沒有下拉，
#           所以不需要 openpyxl；結構照 exceldemo.xlsx 抄，改動它之前先比對那份。

import json
import sys
from datetime import date as Date, datetime
from pathlib import Path

SRC = Path(sys.argv[1]) if len(sys.argv) == 2 else sys.exit('用法：python make_caselog_xlsx.py 資料.json')
ROWS = json.loads(SRC.read_text(encoding='utf-8-sig'))
OUT = SRC.with_name('caselog_匯入.xlsx')

# CL 模板分頁的項目清單，順序與 emyway 下拉一致
ITEMS = [
    '純音聽力檢查', '鼓室圖檢查', '各式內視鏡檢查', '鼻填塞', '聽力腦幹檢查', '一般前庭功能試驗檢查',
    '眼振圖檢查', '耳廓或其他囊腫切除', '鼓膜切開', '鼻中隔鼻道成型術', '扁桃摘除術', '氣管切開術',
    '中耳通氣管留置術', '鼻骨復位術', '副鼻竇手術', '鼓室成形術', '乳突切除術', '喉顯微手術或喉內視鏡手術',
    '雷射手術', '食道氣管檢查及異物摘除', '耳鼻喉頭頸顏面外傷處理', '簡單頸部腫瘤切除術',
    '顎下腺腫瘤切除術', '腮腺切除術', '頸廓清術', '各種鼻或副鼻竇腫瘤切除術',
    '專科醫師考試指定教科書中有關耳鼻喉頭頸顏面微整及整形重建之相關處置及手術',
    '喉部分或全切除術', '口腔癌複合切除術', '喉氣管重建手術', '語言檢查及治療',
]

HEADER = ('caselog', '病歷號*', '日期*', '筆記')

# ---- 以下不用改 ----
import zipfile

def esc(s):
    return (str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))

def cell(ref, val):
    if val == '' or val is None:
        return ''
    # 病歷號在範本裡是數字，其餘一律文字（日期也是文字，範本就這樣存）；0 開頭的存成數字會掉 0，改存文字
    if str(val).isdigit() and str(val)[0] != '0':
        return '<c r="%s"><v>%s</v></c>' % (ref, esc(val))
    return '<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, esc(val))

def sheet(rows):
    out = []
    for ri, row in enumerate(rows, 1):
        cs = ''.join(cell('%s%d' % (chr(65 + ci), ri), v) for ci, v in enumerate(row))
        if cs:
            out.append('<row r="%d">%s</row>' % (ri, cs))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheetData>%s</sheetData></worksheet>' % ''.join(out))

data_rows = [HEADER] + [tuple(r) for r in ROWS]
tmpl_rows = [HEADER, ('純音聽力檢查', '123456789', 'YYYY/MM/DD', '10-20字')] + [(i, '', '', '') for i in ITEMS[1:]]

files = {
    '[Content_Types].xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '</Types>',
    '_rels/.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>',
    'xl/workbook.xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
        ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
        '<sheet name="工作表1" sheetId="1" r:id="rId1"/>'
        '<sheet name="CL 模板" sheetId="2" r:id="rId2"/>'
        '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>',
    'xl/styles.xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
        '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
        '<borders count="1"><border/></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'
        '</styleSheet>',
    'xl/worksheets/sheet1.xml': sheet(data_rows),
    'xl/worksheets/sheet2.xml': sheet(tmpl_rows),
}

# 自我檢查：每列都要有項目、病歷號、日期，筆記 10~20 字
bad = []
for i, r in enumerate(ROWS, 2):
    item, mrn, date, note = (list(r) + ['', '', '', ''])[:4]
    if item not in ITEMS:
        bad.append('第%d列 項目「%s」不在清單裡' % (i, item))
    if not str(mrn).isdigit():
        bad.append('第%d列 病歷號「%s」空白或不是純數字' % (i, mrn))
    try:
        ok = len(str(date)) == 10 and datetime.strptime(str(date), '%Y/%m/%d').date() <= Date.today()
    except ValueError:
        ok = False
    if not ok:
        bad.append('第%d列 日期「%s」不是 YYYY/MM/DD、不存在，或在今天之後' % (i, date))
    if r in ROWS[:i - 2]:
        bad.append('第%d列 和前面某一列完全一樣' % i)
    if not 10 <= len(str(note)) <= 20:
        bad.append('第%d列 筆記 %d 字，要 10~20 字' % (i, len(str(note))))
if bad:
    raise SystemExit('資料有問題，沒有產生檔案：\n' + '\n'.join(bad))

with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for name, content in files.items():
        z.writestr(name, content)

print('已產生 %s，共 %d 筆' % (OUT, len(ROWS)))
