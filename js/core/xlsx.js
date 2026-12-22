// 선이 들어간 엑셀 파일(.xlsx) 만들기. 글자만 있는 표 한 장이면 충분해서 라이브러리 없이 만든다(압축 없는 zip)
const enc = new TextEncoder();
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  const bytes = (...pairs) => { // [값, 바이트 수]
    const out = new Uint8Array(pairs.reduce((n, [, s]) => n + s, 0));
    let i = 0;
    for (const [v, size] of pairs) for (let k = 0; k < size; k++) out[i++] = (v >>> (8 * k)) & 255;
    return out;
  };
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const common = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2]];
    const local = bytes([0x04034b50, 4], ...common);
    parts.push(local, n, data);
    central.push(bytes([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), n);
    offset += local.length + n.length + data.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const all = [...parts, ...central, bytes([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let i = 0;
  for (const x of all) { out.set(x, i); i += x.length; }
  return out;
}

const esc = (s) => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';

const edge = (side, style, color) => `<${side} style="${style}"><color rgb="${color}"/></${side}>`;
const side = (name, thick) => (thick ? edge(name, 'medium', 'FF1F4E5F') : edge(name, 'thin', 'FFD0D7DE'));
// 맞닿은 두 칸에 모두 굵은 선을 줘야 한다(한쪽만 주면 옆 칸의 얇은 선이 덮는다)
const border = (l, r) => `<border>${side('left', l)}${side('right', r)}${edge('top', 'thin', 'FFD0D7DE')}${edge('bottom', 'thin', 'FFD0D7DE')}<diagonal/></border>`;
const xf = (font, fill, line, fmt = 0) => `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${line}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`;
// 칸 모양 번호: 보통 1~4, 제목 5~8. 그 안에서 +1 왼쪽 굵은 선, +2 오른쪽 굵은 선. 9~12는 보통과 같고 % 표시
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts>`
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDFF4F7"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + `<borders count="5"><border><left/><right/><top/><bottom/><diagonal/></border>${border(0, 0)}${border(1, 0)}${border(0, 1)}${border(1, 1)}</borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="13"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${[1, 2, 3, 4].map((b) => xf(0, 0, b)).join('')}${[1, 2, 3, 4].map((b) => xf(1, 2, b)).join('')}${[1, 2, 3, 4].map((b) => xf(0, 0, b, 9)).join('')}</cellXfs></styleSheet>`;

// rows: 표(첫 줄이 제목). 칸은 글자, 숫자, { percent: 0.67 } · lines: 왼쪽에 굵은 선을 넣을 칸 번호(0부터) · 왼쪽 두 칸(순위·이름)과 제목 줄은 고정
export function makeXlsx(rows, lines = [], sheetName = '표') {
  const thick = new Set(lines);
  const cell = (v, r, c) => {
    const s = (!r ? 5 : v?.percent != null ? 9 : 1) + (thick.has(c) ? 1 : 0) + (thick.has(c + 1) ? 2 : 0), ref = colName(c) + (r + 1);
    const num = v?.percent ?? v;
    if (typeof num === 'number') return `<c r="${ref}" s="${s}"><v>${num}</v></c>`;
    return v === '' || v == null ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const sheet = `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    + `<cols><col min="1" max="1" width="7" customWidth="1"/><col min="2" max="${rows[0].length}" width="13" customWidth="1"/></cols><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${esc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', sheet],
  ]);
}
