// 탭 1 · 회원명단·순위 (4자리 암호)
import { h, pct, uid, dateLabel } from './util.js';
import { guestRoster, memberStatus, STATUS_LABEL } from '../core/roster.js';
import { pickOption, confirmDialog, promptText, toast } from './picker.js';
import { hashPin, isValidPin } from '../core/pin.js';
import { cumulativeStats } from '../core/stats.js';
import { rankMembers, gradesFromRanking } from '../core/ranking.js';
import { levelsFor } from './tab-bracket.js';
import { todayISO } from '../core/time.js';
import { rowsToMembers, parseDelimited, readTableFile, mergeMembers } from '../core/import.js';

export async function render(root, state, app) {
  if (!state.unlocked) return renderPin(root, state, app);
  state.membersView = state.membersView || 'list';
  root.append(
    h('div', { class: 'row', style: { marginBottom: '16px' } },
      h('div', { class: 'seg' },
        h('button', { class: state.membersView === 'list' ? 'on' : '', onclick: () => { state.membersView = 'list'; app.rerender(); } }, '회원명단'),
        h('button', { class: state.membersView === 'rank' ? 'on' : '', onclick: () => { state.membersView = 'rank'; app.rerender(); } }, '순위')),
      h('div', { class: 'spacer' }),
      h('button', { class: 'ghost', onclick: () => { state.unlocked = false; app.rerender(); } }, '🔒 잠그기')));
  if (state.membersView === 'list') renderList(root, state, app);
  else renderRank(root, state, app);
  renderSettings(root, state, app);
}

// ── 암호 ──────────────────────────────────────────
async function renderPin(root, state, app) {
  const saved = await state.store.getSetting('pinHash');
  let mode = saved ? 'enter' : 'new';
  let first = null;
  let digits = '';
  const title = h('h2', {});
  const sub = h('p', { class: 'muted' });
  const dots = h('div', { class: 'pin-dots' });
  const paint = () => {
    title.textContent = mode === 'enter' ? '암호 4자리' : mode === 'new' ? '새 암호 4자리를 정해 주세요' : '한 번 더 입력해 주세요';
    sub.textContent = mode === 'enter' ? '회원명단과 순위는 암호로 잠겨 있어요' : '이 탭을 열 때마다 입력해요';
    dots.replaceChildren(...[0, 1, 2, 3].map((i) => h('span', { class: i < digits.length ? 'f' : '' })));
  };
  const press = async (d) => {
    if (d === 'del') digits = digits.slice(0, -1);
    else if (digits.length < 4) digits += d;
    paint();
    if (digits.length < 4 || !isValidPin(digits)) return;
    const pin = digits; digits = '';
    if (mode === 'enter') {
      if ((await hashPin(pin)) === saved) { state.unlocked = true; app.rerender(); }
      else { toast('암호가 맞지 않아요'); paint(); }
    } else if (mode === 'new') { first = pin; mode = 'again'; paint(); }
    else if (pin === first) { await state.store.setSetting('pinHash', await hashPin(pin)); state.unlocked = true; toast('암호를 정했어요'); app.rerender(); }
    else { toast('두 번 입력한 암호가 달라요. 처음부터 다시 정해 주세요'); mode = 'new'; first = null; paint(); }
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  root.append(h('div', { class: 'pinpad panel' }, title, sub, dots,
    h('div', { class: 'pin-keys' }, keys.map((k) => k === '' ? h('span') : h('button', { onclick: () => press(k) }, k === 'del' ? '⌫' : k)))));
  paint();
}

// ── 회원명단 ──────────────────────────────────────
const STATUS_ORDER = { regular: 0, paused: 1, left: 2 };

function renderList(root, state, app) {
  const members = [...state.members].sort((a, b) => STATUS_ORDER[memberStatus(a)] - STATUS_ORDER[memberStatus(b)] || a.name.localeCompare(b.name, 'ko'));
  const count = (k) => members.filter((m) => memberStatus(m) === k).length;
  const guests = guestRoster(state.sessions);
  const levels = levelsFor({ id: null, date: '9999-12-31', mode: 'level' }, state);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, `회원명단 · 정회원 ${count('regular')}명` + (count('paused') ? ` · 휴회회원 ${count('paused')}명` : '')), h('div', { class: 'spacer' }),
      h('button', { class: 'secondary', onclick: () => importFile(state, app) }, '엑셀·파일 불러오기'),
      h('button', { class: 'secondary', onclick: () => addMany(state, app) }, '여러 명 추가'),
      h('button', { class: 'primary', onclick: () => addOne(state, app) }, '+ 회원 추가')),
    members.length === 0 ? h('p', { class: 'empty' }, '아직 회원이 없어요. "+ 회원 추가"를 눌러 시작하세요.') :
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, '이름'), h('th', {}, '출생연도'), h('th', {}, '연락처'), h('th', {}, '레벨'), h('th', {}, '상태'), h('th', {}, ''))),
      h('tbody', {}, members.map((m) => { const st = memberStatus(m); return h('tr', { class: st === 'left' ? 'dim' : '' },
        h('td', {}, h('b', {}, m.name)),
        h('td', {}, h('button', { class: 'chip' + (m.birthYear ? '' : ' on'), onclick: () => editBirth(m, app) }, m.birthYear ? String(m.birthYear) : '입력')),
        h('td', {}, contactCell(m)),
        h('td', {}, h('span', { class: 'tag group' }, `${levels[m.id] || 'B'}조`), m.levelBase ? h('small', { class: 'muted' }, ' 직접') : null),
        h('td', {}, h('span', { class: 'tag status-' + st }, STATUS_LABEL[st])),
        h('td', { class: 'num' }, h('button', { class: 'chip', onclick: () => editMember(m, state, app) }, '수정'))); })))),
  h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, `게스트 · ${guests.length}명`), h('span', { class: 'muted' }, '대진표의 오늘 참가자에 게스트를 넣으면 여기에 자동으로 올라와요')),
    guests.length === 0 ? h('p', { class: 'empty' }, '아직 다녀간 게스트가 없어요') :
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, '이름'), h('th', { class: 'num' }, '방문 횟수'), h('th', { class: 'num' }, '마지막 방문'))),
      h('tbody', {}, guests.map((g) => h('tr', {},
        h('td', {}, h('b', {}, g.name)),
        h('td', { class: 'num' }, `${g.visits}번`),
        h('td', { class: 'num' }, dateLabel(g.lastDate))))))));
}

// 연락처: 전화 걸기·문자·카카오톡 열기 (카톡은 특정 사람 채팅방을 바로 열 수 없어 앱만 열어요)
function contactCell(m) {
  const tel = (m.phone || '').replace(/[^0-9+]/g, '');
  if (!tel) return h('span', { class: 'muted' }, '-');
  return h('div', { class: 'contact' },
    h('span', {}, m.phone),
    h('a', { class: 'chip call', href: 'tel:' + tel }, '📞 전화'),
    h('a', { class: 'chip', href: 'sms:' + tel }, '💬 문자'),
    h('a', { class: 'chip kakao', href: 'kakaotalk://launch' }, '카톡'));
}

async function addOne(state, app) {
  const name = await promptText({ title: '회원 이름', placeholder: '예: 김민수' });
  if (!name) return;
  if (state.members.some((m) => m.name === name) && !(await confirmDialog(`"${name}" 같은 이름이 이미 있어요. 그래도 추가할까요?`, '추가'))) return;
  await app.saveMember({ id: uid('m'), name, phone: '', manualRank: null, active: true, status: 'regular' });
  toast(`${name} 님을 추가했어요`);
  app.rerender();
}

async function addMany(state, app) {
  const text = await promptText({ title: '이름을 쉼표나 띄어쓰기로 구분해 넣거나, 엑셀·구글 시트에서 표를 복사해 붙여 넣어 주세요', placeholder: '김민수, 이지은, 박서준', multiline: true });
  if (!text) return;
  // 엑셀·구글 시트에서 복사한 표(칸 사이 탭)면 이름·연락처·출생연도를 함께 읽는다
  if (text.includes('\t')) return importRows(rowsToMembers(parseDelimited(text)), state, app);
  const names = [...new Set(text.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean))];
  for (const name of names) await state.store.putMember({ id: uid('m'), name, phone: '', manualRank: null, active: true, status: 'regular' });
  await app.refresh();
  const dup = names.filter((n) => state.members.filter((m) => m.name === n).length > 1);
  toast(`${names.length}명을 추가했어요` + (dup.length ? ` · 같은 이름 주의: ${dup.join(', ')}` : ''));
  app.rerender();
}

// 엑셀(.xlsx)·CSV 파일에서 불러오기. 태블릿에서는 파일 고르기 창에서 구글 드라이브도 고를 수 있다
function importFile(state, app) {
  const input = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain', style: { display: 'none' } });
  input.onchange = async () => {
    const f = input.files[0]; input.remove();
    if (!f) return;
    try { await importRows(rowsToMembers(await readTableFile(f)), state, app); }
    catch (e) { toast(e.message || '파일을 읽지 못했어요'); }
  };
  document.body.append(input);
  input.click();
}

async function importRows(list, state, app) {
  if (!list.length) { toast('이름 칸을 찾지 못했어요. 첫 줄에 "이름" 제목을 넣거나 이름 열을 맨 앞에 두세요'); return; }
  const { added, updated } = mergeMembers(state.members, list, () => uid('m'));
  if (!added.length && !updated.length) { toast(`${list.length}명 모두 이미 같은 내용으로 있어요`); return; }
  const preview = list.slice(0, 5).map((x) => [x.name, x.birthYear, x.phone].filter(Boolean).join(' · ')).join('\n');
  const msg = `${list.length}명을 읽었어요.\n새 회원 ${added.length}명 추가` + (updated.length ? `, 이미 있는 ${updated.length}명은 연락처·출생연도만 바꿔요` : '') + `.\n\n${preview}${list.length > 5 ? '\n…' : ''}`;
  if (!(await confirmDialog(msg, '불러오기'))) return;
  for (const m of [...added, ...updated]) await state.store.putMember(m);
  await app.refresh();
  toast(`새 회원 ${added.length}명 추가` + (updated.length ? ` · ${updated.length}명 고침` : ''));
  app.rerender();
}

async function editMember(m, state, app) {
  const act = await pickOption({ title: m.name, columns: 3, options: [
    { value: 'name', label: '이름 바꾸기' }, { value: 'phone', label: '연락처' }, { value: 'status', label: '상태 바꾸기' },
    { value: 'birth', label: '출생연도' }, { value: 'level', label: '레벨 직접 정하기' }] });
  if (!act) return;
  const next = { ...m };
  if (act === 'name') { const v = await promptText({ title: '새 이름', value: m.name }); if (!v) return; next.name = v; }
  if (act === 'phone') { const v = await promptText({ title: '연락처', value: m.phone }); if (v == null) return; next.phone = v; }
  if (act === 'birth') return editBirth(m, app);
  if (act === 'level') {
    const v = await pickOption({ title: `${m.name} · 레벨 (오늘부터 이 레벨로 시작, 다음 승급·강등부터 다시 반영)`, columns: 4, options: [
      ...['A', 'B', 'C'].map((k) => ({ value: k, label: `${k}조`, primary: k === m.levelBase })), { value: '__clear', label: '자동(등급 기준)' }] });
    if (!v) return;
    if (v === '__clear') { delete next.levelBase; delete next.levelBaseDate; } else { next.levelBase = v; next.levelBaseDate = todayISO(); }
  }
  if (act === 'status') {
    const cur = memberStatus(m);
    const v = await pickOption({ title: `${m.name} · 상태`, columns: 3, options: ['regular', 'paused', 'left'].map((k) => ({ value: k, label: STATUS_LABEL[k], primary: k === cur })) });
    if (!v || v === cur) return;
    if (v === 'left' && !(await confirmDialog(`${m.name} 님을 탈퇴 처리할까요? 지난 기록은 남아요.`, '탈퇴 처리'))) return;
    next.status = v; next.active = v !== 'left';
  }
  await app.saveMember(next);
  app.rerender();
}

// 출생연도: 표에서 바로 눌러 넣기. 레벨전 동점일 때 나이로 승급·강등을 정한다
async function editBirth(m, app) {
  const v = await promptText({ title: `${m.name} · 출생연도 (예: 1975)`, value: m.birthYear ? String(m.birthYear) : '', inputmode: 'numeric' });
  if (v == null) return;
  const t = v.trim();
  let y = Number(t);
  if (/^\d{2}$/.test(t)) y = (y > new Date().getFullYear() % 100 ? 1900 : 2000) + y; // 75 → 1975
  if (t && !(Number.isInteger(y) && y > 1900 && y < 2100)) { toast('네 자리 연도로 넣어 주세요 (예: 1975)'); return; }
  app.keepScroll = true;
  await app.saveMember({ ...m, birthYear: t ? y : null });
  app.rerender();
}

// ── 순위 ──────────────────────────────────────────
function renderRank(root, state, app) {
  const ranked = rankMembers(state.members, cumulativeStats(state.sessions, {}));
  const grades = gradesFromRanking(ranked);
  const byId = new Map(state.members.map((m) => [m.id, m]));
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '순위'), h('span', { class: 'muted' }, '자동순위는 누적 승률(3경기 이상), 수기순위가 있으면 그것을 우선해요. 등급은 위에서부터 1/3씩 A·B·C.')),
    ranked.length === 0 ? h('p', { class: 'empty' }, '회원을 먼저 추가해 주세요') :
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['순위', '이름', '수기순위', '자동순위', '누적승률', '경기', '등급'].map((t, i) => h('th', { class: i >= 2 && i !== 4 ? 'num' : '' }, t)))),
      h('tbody', {}, ranked.map((r) => h('tr', { class: r.insufficient && r.finalRank == null ? 'dim' : '' },
        h('td', {}, r.finalRank ?? '기록 부족'),
        h('td', {}, h('b', {}, byId.get(r.memberId)?.name)),
        h('td', { class: 'num' }, h('button', { class: 'chip' + (r.manualRank ? ' on' : ''), onclick: () => setManual(byId.get(r.memberId), ranked.length, app) }, r.manualRank ?? '입력')),
        h('td', { class: 'num' }, r.autoRank ?? '-'),
        h('td', {}, r.row.games ? `${pct(r.row.winRate)} (${r.row.wins}-${r.row.losses})` : '-'),
        h('td', { class: 'num' }, r.row.games),
        h('td', { class: 'num' }, h('span', { class: 'grade ' + grades[r.memberId] }, grades[r.memberId]))))))));
}

async function setManual(member, count, app) {
  const n = Math.max(count, 10);
  const options = [{ value: 'clear', label: '비우기', primary: true }, ...Array.from({ length: n }, (_, i) => ({ value: i + 1, label: String(i + 1) }))];
  const v = await pickOption({ title: `${member.name} · 수기순위`, options, columns: 8 });
  if (v == null) return;
  app.keepScroll = true;
  await app.saveMember({ ...member, manualRank: v === 'clear' ? null : v });
  app.rerender();
}

// ── 설정 ──────────────────────────────────────────
function renderSettings(root, state, app) {
  const file = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onchange: async () => {
    const f = file.files[0]; if (!f) return;
    if (!(await confirmDialog('백업을 불러오면 지금 태블릿의 회원·기록이 모두 백업 내용으로 바뀌어요. 계속할까요?', '불러오기'))) return;
    try { await state.store.importBackup(await f.text()); await app.refresh(); toast('백업을 불러왔어요'); app.rerender(); }
    catch (e) { toast(e.message); }
  } });
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '설정')),
    h('div', { class: 'row' },
      h('button', { class: 'secondary', onclick: () => changePin(state, app) }, '암호 바꾸기'),
      h('button', { class: 'secondary', onclick: () => exportBackup(state) }, '백업 내보내기'),
      h('button', { class: 'secondary', onclick: () => file.click() }, '백업 불러오기'), file),
    h('p', { class: 'muted' }, '기록은 이 태블릿에만 저장돼요. 한 달에 한 번쯤 백업 파일을 내보내 두세요.')));
}

async function changePin(state, app) {
  if (!(await confirmDialog('새 암호를 정할까요? 다음에 이 탭을 열 때 새 암호를 두 번 입력해요.', '새로 정하기'))) return;
  await state.store.setSetting('pinHash', null);
  state.unlocked = false;
  app.rerender();
}

async function exportBackup(state) {
  const json = await state.store.exportBackup();
  const d = new Date();
  const name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_테니아대진표_백업.json`;
  const blob = new Blob([json], { type: 'application/json' });
  const fileObj = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [fileObj] })) { try { await navigator.share({ files: [fileObj], title: name }); return; } catch { /* 취소 */ } }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  toast('백업 파일을 저장했어요');
}
