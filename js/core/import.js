// 회원 불러오기: 엑셀(.xlsx)·CSV 파일, 또는 엑셀·구글 시트에서 복사해 붙여 넣은 표
// 열 이름(이름·연락처·출생연도)이 있으면 그것으로, 없으면 내용 모양으로 알아낸다

const NAME_H = /^(이름|성명|회원명?|name)$/i;
const PHONE_H = /(연락처|전화|휴대폰|핸드폰|폰|phone|mobile|tel)/i;
const BIRTH_H = /(출생|생년|태어난|나이|birth|year)/i;
const STATUS_H = /^(상태|구분|회원구분|status)$/i;
// 구분 칸의 글자 → 앱의 상태(휴회·탈퇴만 따로, 회장·정회원·준회원 등은 모두 정회원으로)
const PAUSED = /휴회|휴면/, LEFT = /탈퇴/;
const looksStatus = (v) => /^(회장|부회장|총무|경기이사|고문|상임고문|정회원|준회원|특별회원|휴회|휴면|탈퇴)$/.test(String(v).trim());
export const statusOf = (v) => (PAUSED.test(v) ? 'paused' : LEFT.test(v) ? 'left' : v ? 'regular' : null);

// 010-1234-5678 꼴로. 엑셀이 숫자로 바꿔 앞 0이 빠진 1012345678도 살린다
export function normalizePhone(v) {
  let d = String(v ?? '').replace(/[^0-9]/g, '');
  if (/^1[016789]\d{7,8}$/.test(d)) d = '0' + d;
  if (/^01\d{8,9}$/.test(d)) return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  return String(v ?? '').trim();
}

// 1975, 75, 1975-03-02, 750302 → 1975
export function normalizeYear(v, now = new Date().getFullYear()) {
  const t = String(v ?? '').trim();
  let m = t.match(/^(19|20)(\d{2})/);
  if (m) { const y = Number(m[1] + m[2]); return y > 1900 && y <= now ? y : null; }
  m = t.match(/^(\d{2})(\d{4})?$/) || t.match(/^(\d{2})[.\-\/]\d{1,2}[.\-\/]\d{1,2}/);
  if (m) { const yy = Number(m[1]); return (yy > now % 100 ? 1900 : 2000) + yy; }
  return null;
}

const looksPhone = (v) => /^0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}$/.test(String(v).trim());
const looksYear = (v) => /^(19|20)\d{2}(\D.*)?$/.test(String(v).trim());
const looksName = (v) => /^[가-힣A-Za-z][가-힣A-Za-z\s]{0,14}$/.test(String(v).trim());

// 표(행 배열) → [{ name, phone, birthYear }]
export function rowsToMembers(rows) {
  rows = rows.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  let col = { name: -1, phone: -1, birth: -1 };
  const head = rows[0];
  const hi = (re) => head.findIndex((c) => re.test(c));
  if (head.some((c) => NAME_H.test(c))) {
    col = { name: hi(NAME_H), phone: hi(PHONE_H), birth: hi(BIRTH_H), status: hi(STATUS_H) };
    rows = rows.slice(1);
  } else {
    // 열마다 내용 모양으로 고른다
    const width = Math.max(...rows.map((r) => r.length));
    const share = (i, f) => rows.filter((r) => r[i] && f(r[i])).length / rows.length;
    const cols = Array.from({ length: width }, (_, i) => i);
    col.phone = cols.find((i) => share(i, looksPhone) >= 0.5) ?? -1;
    col.birth = cols.find((i) => i !== col.phone && share(i, looksYear) >= 0.5) ?? -1;
    col.name = cols.find((i) => i !== col.phone && i !== col.birth && share(i, looksName) >= 0.5) ?? -1;
  }
  if (col.name < 0) return [];
  // 제목이 비어 있어도 '정회원·휴회' 같은 글자가 있는 칸을 구분 칸으로
  if (!(col.status >= 0)) col.status = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => i).find((i) => i !== col.name && rows.filter((r) => looksStatus(r[i] || '')).length / rows.length >= 0.5) ?? -1;
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const name = (r[col.name] || '').replace(/\s+/g, '');
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, phone: col.phone >= 0 ? normalizePhone(r[col.phone]) : '', birthYear: col.birth >= 0 ? normalizeYear(r[col.birth]) : null, ...(col.status >= 0 && r[col.status] ? { status: statusOf(r[col.status]) } : {}) });
  }
  return out;
}

// CSV·TSV(붙여 넣은 표) 읽기. 따옴표 안의 쉼표·줄바꿈 처리
export function parseDelimited(text) {
  text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : first.includes(',') ? ',' : first.includes(';') ? ';' : null;
  if (!sep) return text.split('\n').map((l) => [l]);
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ── 엑셀(.xlsx) 읽기: 첫 번째 시트만. 외부 라이브러리 없이 브라우저 기능으로 압축을 푼다 ──
async function unzip(buf) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('엑셀 파일을 읽을 수 없어요');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nl));
    files[name] = { method, size, local };
    p += 46 + nl + el + cl;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const start = f.local + 30 + v.getUint16(f.local + 26, true) + v.getUint16(f.local + 28, true);
    const data = new Uint8Array(buf, start, f.size);
    if (f.method === 0) return dec.decode(data);
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  };
}

const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

export async function readXlsx(buf) {
  const get = await unzip(buf);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const ssText = await get('xl/sharedStrings.xml');
  const shared = ssText ? [...xml(ssText).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join('')) : [];
  // 첫 번째 시트 파일 찾기 (workbook → rels)
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName('sheet')[0];
    const rid = first?.getAttribute('r:id') || first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = [...xml(rels).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    if (rel) { const t = rel.getAttribute('Target'); sheetPath = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
  }
  const sheet = await get(sheetPath);
  if (!sheet) throw new Error('엑셀 시트를 찾지 못했어요');
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName('row')) {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t');
      const vEl = c.getElementsByTagName('v')[0];
      let val = '';
      if (t === 's') val = shared[Number(vEl?.textContent)] ?? '';
      else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
      else val = vEl?.textContent ?? '';
      row[colIndex(c.getAttribute('r') || '')] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

// 파일 → 표
export async function readTableFile(file) {
  const buf = await file.arrayBuffer();
  const sig = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (sig[0] === 0x50 && sig[1] === 0x4b) return readXlsx(buf);
  if (sig[0] === 0xd0 && sig[1] === 0xcf) throw new Error('예전 엑셀(.xls) 파일은 못 읽어요. 엑셀에서 .xlsx나 CSV로 저장해 주세요');
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) { try { text = new TextDecoder('euc-kr').decode(buf); } catch { /* 그대로 */ } }
  return parseDelimited(text);
}

// 불러온 명단을 기존 회원과 합친다: 같은 이름은 연락처·출생연도만 채우고, 새 이름은 추가
export function mergeMembers(existing, incoming, makeId) {
  const byName = new Map(existing.map((m) => [m.name, m]));
  const added = [], updated = [];
  for (const x of incoming) {
    const m = byName.get(x.name);
    if (!m) { const st = x.status || 'regular'; added.push({ id: makeId(), name: x.name, phone: x.phone || '', birthYear: x.birthYear || null, manualRank: null, active: st !== 'left', status: st }); continue; }
    const next = { ...m };
    if (x.phone && x.phone !== m.phone) next.phone = x.phone;
    if (x.birthYear && x.birthYear !== m.birthYear) next.birthYear = x.birthYear;
    if (x.status && x.status !== m.status) { next.status = x.status; next.active = x.status !== 'left'; }
    if (next.phone !== m.phone || next.birthYear !== m.birthYear || next.status !== m.status) updated.push(next);
  }
  return { added, updated };
}
