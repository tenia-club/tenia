// 탭 1 · 회원명단 · 순위(4자리 암호)
import { h, pct, uid, dateLabel } from './util.js';
import { guestRoster, hasRecord, memberStatus, STATUS_LABEL } from '../core/roster.js';
import { pickName, pickOption, confirmDialog, promptText, toast } from './picker.js';
import { hashPin, hashLogoPin, logoZoneAt } from '../core/pin.js';
import { cumulativeStats } from '../core/stats.js';
import { rankMembers, gradesFromRanking } from '../core/ranking.js';
import { levelsFor } from './tab-bracket.js';
import { levelOrder } from '../core/levels.js';
import { todayISO } from '../core/time.js';
import { mergeBackup } from '../core/merge.js';
import { cloud } from '../cloud.js';
import { makeKey } from '../mirror.js';
import { rowsToMembers, parseDelimited, readTableFile, mergeMembers } from '../core/import.js';

export async function render(root, state, app) {
  if (state.viewer) return renderList(root, state, app); // 보기 전용에는 순위와 설정이 없다
  state.membersView = state.membersView || 'list';
  root.append(
    h('div', { class: 'row', style: { marginBottom: '16px' } },
      h('div', { class: 'seg' },
        h('button', { class: state.membersView === 'list' ? 'on' : '', onclick: () => { state.membersView = 'list'; app.rerender(); } }, '회원명단'),
        h('button', { class: state.membersView === 'rank' ? 'on' : '', onclick: () => { state.membersView = 'rank'; app.rerender(); } }, '순위')),
      h('div', { class: 'spacer' }),
      state.membersView === 'rank' && state.unlocked ? h('button', { class: 'ghost', onclick: () => { state.unlocked = false; app.rerender(); } }, '🔒 잠그기') : null));
  if (state.membersView === 'list') renderList(root, state, app);
  else if (!state.unlocked) return renderPin(root, state, app); // 순위만 암호로 잠근다
  else renderRank(root, state, app);
  renderSettings(root, state, app);
}

// ── 암호 ──────────────────────────────────────────
// 암호는 두 가지: 숫자 4자리(digits) 또는 로고 부위 4곳 누르기(logo). 정할 때 고른다
async function renderPin(root, state, app) {
  const saved = await state.store.getSetting('pinHash');
  const savedKind = (await state.store.getSetting('pinKind')) || 'digits';
  let mode = saved ? 'enter' : 'new';
  let kind = saved ? savedKind : 'logo';
  let first = null;
  let seq = [];
  const box = h('div', { class: 'pinpad panel' });
  root.append(box);

  const finishEntry = async () => {
    const pin = seq; seq = [];
    const hash = kind === 'logo' ? await hashLogoPin(pin) : await hashPin(pin.join(''));
    if (mode === 'enter') {
      if (hash === saved) { state.unlocked = true; app.rerender(); return; }
      toast('암호가 맞지 않아요');
    } else if (mode === 'new') { first = hash; mode = 'again'; }
    else if (hash === first) {
      await state.store.setSetting('pinHash', hash);
      await state.store.setSetting('pinKind', kind);
      state.unlocked = true; toast('암호를 정했어요'); app.rerender(); return;
    } else { toast('두 번 입력한 암호가 달라요. 처음부터 다시 정해 주세요'); mode = 'new'; first = null; }
    paint();
  };
  const press = (k) => {
    if (k === 'del') seq = seq.slice(0, -1);
    else if (seq.length < 4) seq = [...seq, k];
    paintDots();
    if (seq.length === 4) setTimeout(finishEntry, 150);
  };

  const dots = h('div', { class: 'pin-dots' });
  const paintDots = () => dots.replaceChildren(...[0, 1, 2, 3].map((i) => h('span', { class: i < seq.length ? 'f' : '' })));

  function logoPad() {
    const img = h('img', { src: 'icons/logo.jpg', alt: '테니아 로고', draggable: 'false' });
    const pad = h('div', { class: 'logo-pad' }, img);
    pad.addEventListener('pointerdown', (e) => {
      const r = img.getBoundingClientRect();
      const zone = logoZoneAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      if (!zone) return;
      const dot = h('span', { class: 'tap-dot', style: { left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` } });
      pad.append(dot); setTimeout(() => dot.remove(), 400);
      press(zone);
    });
    return pad;
  }
  function digitPad() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    return h('div', { class: 'pin-keys' }, keys.map((k) => k === '' ? h('span') : h('button', { onclick: () => press(k) }, k === 'del' ? '⌫' : k)));
  }

  function paint() {
    seq = []; paintDots();
    const logo = kind === 'logo';
    const title = mode === 'enter' ? (logo ? '로고 암호' : '암호 4자리')
      : mode === 'new' ? (logo ? '로고에서 4곳을 차례로 눌러 새 암호를 정해 주세요' : '새 암호 4자리를 정해 주세요') : '한 번 더 똑같이 눌러 주세요';
    const sub = mode === 'enter' ? (logo ? '정해 둔 부위 4곳을 차례로 누르세요' : '순위는 암호로 잠겨 있어요')
      : mode === 'again' ? '처음과 같은 순서로 눌러요'
      : logo ? '누르는 곳: 테니아 · 클럽 · 얼굴 · 라켓헤드 · 오른쪽다리 · 배경쪽 목도리 · 꼬리 (같은 곳을 또 눌러도 돼요)' : '순위를 열 때마다 입력해요';
    box.classList.toggle('logo', logo);
    box.replaceChildren(...[
      mode === 'new' ? h('div', { class: 'seg', style: { marginBottom: '12px' } },
        h('button', { class: logo ? 'on' : '', onclick: () => { kind = 'logo'; paint(); } }, '로고 누르기'),
        h('button', { class: logo ? '' : 'on', onclick: () => { kind = 'digits'; paint(); } }, '숫자 4자리')) : null,
      h('h2', {}, title), h('p', { class: 'muted' }, sub), dots,
      logo ? logoPad() : digitPad(),
      logo ? h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } }, h('button', { class: 'ghost', onclick: () => press('del') }, '⌫ 하나 지우기')) : null].filter(Boolean));
  }
  paint();
}

// ── 회원명단 ──────────────────────────────────────
const STATUS_ORDER = { regular: 0, paused: 1, left: 2 };

function renderList(root, state, app) {
  const members = [...state.members].sort((a, b) => STATUS_ORDER[memberStatus(a)] - STATUS_ORDER[memberStatus(b)] || (a.birthYear || 9999) - (b.birthYear || 9999) || a.name.localeCompare(b.name, 'ko'));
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
        h('td', { class: st === 'paused' ? 'name-paused' : null }, h('b', {}, m.name)),
        h('td', {}, h('button', { class: 'chip' + (m.birthYear ? '' : ' on'), onclick: () => editBirth(m, app) }, m.birthYear ? String(m.birthYear) : state.viewer ? '-' : '입력')),
        h('td', {}, contactCell(m)),
        h('td', {}, h('span', { class: 'tag group' }, levels[m.id] || 'B'), m.levelBase ? h('small', { class: 'muted' }, ' 직접') : null),
        h('td', {}, h('span', { class: 'tag status-' + st }, STATUS_LABEL[st])),
        h('td', { class: 'num' }, h('button', { class: 'chip edit-hint', onclick: () => editMember(m, state, app) }, '수정'))); })))),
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

// 연락처: 전화 걸기·문자·카카오톡 열기 (카톡은 특정 사람 채팅방을 바로 열 수 없어 이름을 복사하고 앱을 열어요)
function contactCell(m) {
  const tel = (m.phone || '').replace(/[^0-9+]/g, '');
  if (!tel) return h('span', { class: 'muted' }, '-');
  return h('div', { class: 'contact' },
    h('span', {}, m.phone),
    h('a', { class: 'chip call', href: 'tel:' + tel }, '📞 전화'),
    h('a', { class: 'chip', href: 'sms:' + tel }, '💬 문자'),
    h('button', { class: 'chip kakao', onclick: () => openKakao(m.name) }, '카톡'));
}

// 이름을 복사하고 카톡을 연다(카톡 검색칸에 붙여넣어 찾는다). 복사가 안 돼도 카톡은 연다
export async function openKakao(name, { copy = (t) => navigator.clipboard.writeText(t), go = (u) => { location.href = u; } } = {}) {
  try { await copy(name); toast(`"${name}" 이름을 복사했어요. 카톡 검색칸에 붙여넣기 하세요`, 4000); }
  catch { toast(`이름을 복사하지 못했어요. 카톡에서 "${name}" 님을 찾아 주세요`, 4000); }
  go('kakaotalk://launch');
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
  // 종류를 걸러 두면 태블릿 구글 드라이브에서 CSV가 숨겨지는 일이 있어 모든 파일을 보여 주고, 내용으로 알아낸다
  const input = h('input', { type: 'file', style: { display: 'none' } });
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

// 잘못 넣은 회원 지우기. 기록이 있으면 지우지 않고 탈퇴로 안내한다
async function deleteMember(m, state, app) {
  const blocked = async () => {
    const now = (await state.store.getMembers()).find((x) => x.id === m.id) || m; // 그새 다른 기기에서 기록이 들어왔을 수 있다
    if (!hasRecord(now, await state.store.getSessions())) return false;
    await confirmDialog(`${m.name} 님은 모임 참가나 선납 기록이 있어서 삭제할 수 없어요.\n\n그만둔 분이면 "수정" → "상태 바꾸기"에서 "탈퇴"로 바꿔 주세요. 지난 기록은 남아요.`, '알겠어요', '닫기');
    return true;
  };
  if (await blocked()) return;
  const all = state.store.sync.joined ? '함께 쓰는 모든 기기에서 ' : '';
  if (!(await confirmDialog(`${m.name} 님을 삭제할까요?\n\n이름·연락처·출생연도가 ${all}지워지고 되돌릴 수 없어요.`, '삭제'))) return;
  if (await blocked()) return;
  if (await app.deleteMember(m.id)) toast(`${m.name} 님을 삭제했어요`);
  app.rerender();
}

async function editMember(m, state, app) {
  const act = await pickOption({ title: m.name, columns: 3, options: [
    { value: 'name', label: '이름 바꾸기' }, { value: 'phone', label: '연락처' }, { value: 'status', label: '상태 바꾸기' },
    { value: 'birth', label: '출생연도' }, { value: 'level', label: '레벨 직접 정하기' }, { value: 'delete', label: '삭제' }] });
  if (!act) return;
  if (act === 'delete') return deleteMember(m, state, app);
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
  const ranked = rankMembers(state.members, cumulativeStats(state.sessions, {}), 'auto');
  const grades = gradesFromRanking(ranked, state.members);
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const byLevel = state.rankSort === 'level';
  const levels = levelsFor({ id: null, date: '9999-12-31', mode: 'level' }, state);
  const rowOf = new Map(ranked.map((r) => [r.memberId, r]));
  const rows = !byLevel ? ranked : levelOrder(ranked.map((r) => ({ id: r.memberId, level: levels[r.memberId], manualRank: r.manualRank, autoRank: r.autoRank, name: byId.get(r.memberId)?.name }))).map((id) => rowOf.get(id));
  const sortBtn = (k, label) => h('button', { class: (byLevel ? 'level' : 'auto') === k ? 'on' : '', onclick: () => { state.rankSort = k; app.keepScroll = true; app.rerender(); } }, label);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '순위'), h('div', { class: 'seg' }, sortBtn('auto', '자동순위'), sortBtn('level', '레벨전 순위'))),
    h('p', { class: 'muted' }, byLevel ? '레벨 A·B·C 순서로 놓고, 같은 레벨에서는 수기순위가 높은 사람부터예요(수기순위가 없으면 그 뒤에 자동순위 순). AB전은 이 순서로 참가자를 반씩 나눠요.' : '수기순위와 자동순위는 따로예요. 일반·청백전 대진은 수기순위(없으면 자동순위), 레벨전은 자동등급을 써요. 자동순위는 누적 승률(3경기 이상), 자동등급은 자동순위 위에서부터 1/3씩 A·B·C예요. 등급을 눌러 직접 정할 수도 있어요.'),
    ranked.length === 0 ? h('p', { class: 'empty' }, '회원을 먼저 추가해 주세요') :
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, byLevel ? [h('th', { class: 'num' }, '순위'), h('th', {}, '레벨')] : null, ['이름', '수기순위', '자동순위', '누적승률', '경기', '등급'].map((t, i) => h('th', { class: i >= 1 && i !== 3 ? 'num' : '' }, t)))),
      h('tbody', {}, rows.map((r, i) => h('tr', { class: r.insufficient && r.manualRank == null ? 'dim' : '' },
        byLevel ? [h('td', { class: 'num' }, i + 1), h('td', {}, h('span', { class: 'tag group' }, levels[r.memberId]))] : null,
        h('td', {}, h('b', {}, byId.get(r.memberId)?.name)),
        h('td', { class: 'num' }, h('button', { class: 'chip' + (r.manualRank ? ' on' : ''), onclick: () => setManual(byId.get(r.memberId), ranked.length, app) }, r.manualRank ?? '입력')),
        h('td', { class: 'num' }, r.autoRank ?? '기록 부족'),
        h('td', {}, r.row.games ? `${pct(r.row.winRate)} (${r.row.wins}-${r.row.losses})` : '-'),
        h('td', { class: 'num' }, r.row.games),
        h('td', { class: 'num' }, h('button', { class: 'grade-btn' + (byId.get(r.memberId)?.manualGrade ? ' manual' : ''), onclick: () => setGrade(byId.get(r.memberId), app) },
          h('span', { class: 'grade ' + grades[r.memberId] }, grades[r.memberId]), h('small', {}, byId.get(r.memberId)?.manualGrade ? '직접' : '자동')))))))));
}

async function setGrade(member, app) {
  const options = [{ value: 'auto', label: '자동', primary: !member.manualGrade }, ...['A', 'B', 'C'].map((k) => ({ value: k, label: k, primary: member.manualGrade === k }))];
  const v = await pickOption({ title: `${member.name} · 등급 (자동은 자동순위로 정해져요)`, options, columns: 4 });
  if (v == null) return;
  app.keepScroll = true;
  await app.saveMember({ ...member, manualGrade: v === 'auto' ? null : v });
  app.rerender();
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
  // 파일 종류를 거르면 드라이브·카톡에서 받은 파일이 숨겨질 수 있어 모두 보여 준다
  const mergeInput = h('input', { type: 'file', class: 'merge-input', style: { display: 'none' }, onchange: async () => {
    const f = mergeInput.files[0]; mergeInput.value = ''; if (!f) return;
    try { await mergeFile(await f.text(), state, app); } catch (e) { toast(e.message || '합치지 못했어요. 기존 기록은 그대로예요'); }
  } });
  const file = h('input', { type: 'file', style: { display: 'none' }, onchange: async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    if (!(await confirmDialog('백업을 불러오면 지금 기기의 회원·기록이 모두 백업 내용으로 바뀌어요.' + (state.store.sync.joined ? ' 자동 맞추기는 꺼지고, 다시 시작하면 인터넷 기록과 합쳐져요.' : '') + ' 계속할까요?', '불러오기'))) return;
    try { await state.store.importBackup(await f.text()); await app.refresh(); toast('백업을 불러왔어요'); app.rerender(); }
    catch (e) { toast(e.message); }
  } });
  const allowedBox = h('div', {});
  const { joined } = state.store.sync;
  const cloudBox = h('div', {}), viewBox = h('div', {});
  drawAllowed(allowedBox, state, app);
  watchCloud(cloudBox, allowedBox, viewBox, state, app);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '설정')),
    h('div', { class: 'row' },
      // 암호를 모르는 사람이 바꾸지 못하게 순위를 연 뒤에만 보인다
      state.membersView === 'rank' ? h('button', { class: 'secondary', onclick: () => changePin(state, app) }, '암호 바꾸기') : null,
      h('button', { class: 'secondary', onclick: () => exportBackup(state) }, '백업 내보내기'),
      // 자동으로 맞추는 기기에서는 숨긴다(오래된 파일을 합치면 모든 기기에 퍼진다)
      joined ? null : [h('button', { class: 'secondary', onclick: () => mergeInput.click() }, '합치기'), mergeInput],
      h('button', { class: 'secondary', onclick: () => file.click() }, '백업 불러오기'), file),
    cloudBox, allowedBox, viewBox,
    h('p', { class: 'muted' }, '다른 기기와는 위의 "구글 로그인"으로 자동으로 맞춰요. "백업 내보내기"는 만약을 위해 가끔 저장해 두는 용도예요. 파일에 회원 연락처가 모두 들어 있고 암호가 없으니 다른 분께 보내지 마세요.'),
    h('p', { class: 'muted' }, joined ? '"백업 불러오기"는 기록이 잘못됐을 때만 쓰세요. 이 기기의 기록을 지우고 파일 내용으로 바꿔요.' : '"합치기"는 지금 기록에 더하고, "백업 불러오기"는 지금 기록을 지우고 바꿔요.')));
}

// 합칠 때 서로 다른 대진·점수 중 어느 것을 쓸지 묻는 창
function mergeAsk(names, mineLabel, theirsLabel) {
  const two = (name, sub) => [h('b', { class: 'opt-name' }, name), h('small', { class: 'opt-sub' }, sub)];
  const lost = (x) => `점수 ${x.scores}개` + (x.lost ? ` · 다른 쪽 점수 ${x.lost}개는 빠져요` : '');
  return {
    lineup: (x) => pickOption({ title: `${dateLabel(x.date)} 대진이 서로 달라요`, message: '어느 대진을 쓸까요? 같은 경기의 점수는 옮겨 와요.', columns: 2, options: [
      { value: 'mine', label: two(`${mineLabel} 대진`, lost(x.mine)) }, { value: 'theirs', label: two(`${theirsLabel} 대진`, lost(x.theirs)) }] }),
    score: (x) => {
      const nameOf = (pid) => { const a = x.session.attendees.find((y) => y.pid === pid); return a && !a.memberId ? a.guestName : names.get(pid) || '?'; };
      const team = (t) => t.filter(Boolean).map(nameOf).join('·');
      return pickOption({ title: '점수가 서로 달라요', message: `${dateLabel(x.date)} ${x.time} ${x.court}코트\n${team(x.a)} : ${team(x.b)}`, columns: 2, options: [
        { value: 'mine', label: two(`${x.mine.a} : ${x.mine.b}`, mineLabel) }, { value: 'theirs', label: two(`${x.theirs.a} : ${x.theirs.b}`, theirsLabel) }] });
    },
  };
}

// 다른 기기에서 받은 백업을 지금 기록에 더한다. 물어볼 것을 다 묻고 마지막에 한 번에 저장한다
async function mergeFile(json, state, app) {
  const theirs = state.store.readBackup(json);
  const mine = { members: await state.store.getMembers(), sessions: await state.store.getSessions() };
  const names = new Map([...theirs.members, ...mine.members].map((m) => [m.id, m.name]));
  const r = await mergeBackup(mine, theirs, mergeAsk(names, '이 기기', '받은 파일'));
  if (!r) { toast('합치기를 그만뒀어요. 기존 기록은 그대로예요'); return; }
  const n = r.summary;
  const differ = n.membersDiffer.length ? `\n\n회원 정보가 서로 다른 ${n.membersDiffer.length}명(${n.membersDiffer.slice(0, 5).join(', ')}${n.membersDiffer.length > 5 ? ' …' : ''})은 이 기기 것을 그대로 둬요.` : '';
  if (!r.members.length && !r.sessions.length) { toast('더할 내용이 없어요. 이 기기에 이미 모두 있어요'); return; }
  const lines = [n.sessionsAdded && `새 모임 ${n.sessionsAdded}개`, n.sessionsChanged && `바뀌는 모임 ${n.sessionsChanged}개` + (n.scoresAdded ? ` (점수 ${n.scoresAdded}개 추가)` : ''),
    n.membersAdded && `새 회원 ${n.membersAdded}명`, n.membersFilled && `내용을 채우는 회원 ${n.membersFilled}명`].filter(Boolean);
  if (!(await confirmDialog(`받은 파일을 합칠까요?\n\n${lines.join('\n')}${differ}`, '합치기'))) return;
  await state.store.putAll(r.members, r.sessions);
  await app.refresh();
  toast('합쳤어요');
  app.rerender();
}

async function changePin(state, app) {
  if (!(await confirmDialog('새 암호를 정할까요? 로고 누르기나 숫자 4자리 중에서 골라 두 번 입력해요.', '새로 정하기'))) return;
  await state.store.setSetting('pinHash', null);
  state.unlocked = false;
  app.rerender();
}

async function backupFile(state) {
  const json = await state.store.exportBackup();
  const d = new Date();
  const name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_테니아대진표_백업.json`;
  return { json, name };
}

function saveFile({ json, name }) {
  const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove();
}

async function exportBackup(state) {
  const f = await backupFile(state);
  // 크롬은 .json 공유를 막는 기기가 많아, 안 되면 같은 내용을 .txt로 보낸다(불러오기·합치기는 내용으로 읽는다)
  const fileObj = new File([f.json], f.name, { type: 'application/json' });
  const txt = new File([f.json], f.name.replace(/\.json$/, '.txt'), { type: 'text/plain' });
  const share = [fileObj, txt].find((x) => navigator.canShare?.({ files: [x] }));
  if (share) { try { await navigator.share({ files: [share], title: share.name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  saveFile(f);
  toast('백업 파일을 저장했어요');
}

// 구글 로그인 칸. 화면이 바뀌어 칸이 사라지면 지켜보기를 멈춘다
let stopCloudWatch = null;
function watchCloud(box, allowedBox, viewBox, state, app) {
  stopCloudWatch?.();
  const draw = () => { drawCloud(box, state, app); drawView(viewBox, state); };
  draw();
  const stopSync = state.store.sync.subscribe(draw);
  const onLogin = async () => {
    draw();
    if (cloud.status === 'ok') await state.store.setSetting('allowedEmails', cloud.allowed);
    else if (cloud.status === 'out' || cloud.status === 'denied') await state.store.setSetting('allowedEmails', []);
    else return;
    await drawAllowed(allowedBox, state, app);
  };
  const stopLogin = cloud.subscribe(onLogin);
  const stopView = state.mirror?.subscribe(draw);
  stopCloudWatch = () => { stopSync(); stopLogin(); stopView?.(); };
  // 이미 로그인이 끝난 뒤 이 화면을 열면 알림이 오지 않으므로 직접 새로 받는다
  if (cloud.status === 'ok') cloud.refreshAllowed(); else cloud.start();
}

function drawCloud(box, state, app) {
  const { sync } = state.store;
  const waiting = sync.pending();
  const syncText = { off: '준비하고 있어요…', waiting: '연결하고 있어요…', on: waiting ? `고친 것 ${waiting}개를 올리고 있어요…` : '다른 기기와 자동으로 맞추고 있어요', error: '지금은 맞추지 못했어요. 고친 것은 이 기기에 있고, 잠시 뒤 다시 해 볼게요' }[sync.status];
  const btn = (text, onclick, cls = 'secondary') => h('button', { class: cls, onclick }, text);
  const out = () => cloud.signOut().catch(() => toast('로그아웃하지 못했어요. 다시 해 주세요'));
  const [text, ...buttons] = {
    idle: ['준비하고 있어요…'], loading: ['준비하고 있어요…'],
    out: ['운영자는 구글 계정으로 로그인해 주세요.', btn('구글로 로그인', googleLogin, 'primary')],
    checking: [`${cloud.email} 확인하고 있어요…`],
    ok: sync.joined ? [`${cloud.email} · ${syncText}`, btn('로그아웃', out)]
      : [`${cloud.email} 로그인됨. 아직 다른 기기와 맞추지 않아요.`, btn('자동 맞추기 시작', () => startSync(state), 'primary'), btn('로그아웃', out)],
    denied: [`${cloud.email} 계정은 아직 허락되지 않았어요. 관리하는 분께 이 주소를 알려 주세요.`, btn('다시 확인', () => cloud.retry()), btn('다른 계정으로', out)],
    offline: ['인터넷에 연결되지 않았어요. 앱은 그대로 쓸 수 있고, 맞추던 기기는 연결되면 저절로 올라가요.', btn('다시 시도', () => cloud.retry())],
  }[cloud.status];
  box.replaceChildren(h('div', { class: 'row share-row' }, h('b', {}, '구글 로그인'), h('span', { class: 'cloud-text' }, text), buttons));
}

// 보기 전용 링크: 회원들에게 보내는 주소. 새 링크로 바꾸면 옛 링크는 열리지 않는다
function drawView(box, state) {
  const { mirror } = state;
  if (!mirror || !state.store.sync.joined || cloud.status !== 'ok') { box.replaceChildren(); return; }
  const btn = (text, onclick, cls = 'secondary') => h('button', { class: cls, onclick }, text);
  const change = async (key, done) => {
    try { await mirror.change(key); toast(done, 5000); }
    catch (e) { console.warn('view key', e); toast(`바꾸지 못했어요. 인터넷을 확인하고 다시 해 주세요 (${e.code || e.message})`, 6000); }
  };
  const make = async () => { if (await confirmDialog('보기 전용 링크를 만들까요?\n\n링크를 가진 사람은 누구나 회원명단(연락처·출생연도 포함), 대진표, 점수, 게임비, 궁합을 볼 수 있어요. 고칠 수는 없고, 순위 화면은 나오지 않아요.', '만들기')) change(makeKey(), '만들었어요. "링크 복사"를 눌러 단톡방에 붙여 넣으세요'); };
  const renew = async () => { if (await confirmDialog('새 링크로 바꿀까요?\n\n지금 링크로는 아무도 못 보게 돼요. 바꾼 뒤 새 링크를 단톡방에 다시 올려 주세요.', '바꾸기')) change(makeKey(), '새 링크로 바꿨어요. "링크 복사"를 눌러 다시 보내 주세요'); };
  const off = async () => { if (await confirmDialog('보기 전용 링크를 끌까요? 지금 링크로는 아무도 못 보게 돼요.', '끄기')) change(null, '보기 전용 링크를 껐어요'); };
  box.replaceChildren(h('div', { class: 'row share-row' }, h('b', {}, '보기 전용 링크'),
    h('span', { class: 'cloud-text' }, mirror.status === 'error' ? '아직 열 수 없어요. Firebase 규칙을 확인해 주세요' : mirror.key ? '회원들이 보기만 할 수 있는 링크가 켜져 있어요' : '회원들이 로그인 없이 보기만 하는 주소를 만들어요'),
    mirror.key ? [btn('링크 복사', () => copyLink(mirror.key), 'primary'), btn('새 링크로 바꾸기', renew), btn('링크 끄기', off, 'ghost')] : mirror.status === 'error' ? null : btn('보기 전용 링크 만들기', make)));
}

async function copyLink(key) {
  const url = `${location.origin}${location.pathname}#view=${key}`;
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요. 단톡방에 붙여 넣으세요', 4000); }
  catch { await promptText({ title: '이 주소를 길게 눌러 복사하세요', value: url }); }
}

// 이 기기에서 자동 맞추기를 처음 시작한다
let startingSync = false;
async function startSync(state) {
  if (startingSync) return;
  startingSync = true;
  try {
    toast('인터넷 기록을 확인하고 있어요');
    const r = await state.store.sync.join(cloud.remote, (members) => mergeAsk(new Map([...state.members, ...members].map((m) => [m.id, m.name])), '인터넷', '이 기기'), (x) => {
      const keep = '\n\n시작하면 회원 이름·연락처·출생연도와 대진·점수·게임비가 인터넷에 저장되고, 허락된 분들만 볼 수 있어요.';
      if (x.first) return confirmDialog(`인터넷에 아직 기록이 없어요. 이 기기의 기록을 올릴까요?\n\n회원 ${x.members}명, 모임 ${x.sessions}개${keep}`, '올리기');
      const differ = x.summary.membersDiffer.length ? `\n\n회원 정보가 다른 ${x.summary.membersDiffer.length}명은 인터넷 것을 써요.` : '';
      return confirmDialog(`인터넷 기록(회원 ${x.cloudMembers}명, 모임 ${x.cloudSessions}개)을 이 기기로 가져올까요?\n\n이 기기에만 있는 기록은 더해져요: 새 회원 ${x.summary.membersAdded}명, 새 모임 ${x.summary.sessionsAdded}개, 점수 ${x.summary.scoresAdded}개${differ}${keep}`, '맞추기 시작');
    });
    if (r?.busy) toast('다른 기기가 처음 올리고 있어요. 그 기기에서 끝난 뒤 다시 눌러 주세요', 5000);
    else toast(r ? '이제 자동으로 맞춰요' : '그만뒀어요. 기록은 그대로예요');
  } catch (e) {
    console.warn('join', e);
    toast(`시작하지 못했어요. 이 기기 기록은 그대로예요. 인터넷을 확인해 주세요 (${e.code || e.message})`, 6000);
  } finally { startingSync = false; }
}

async function googleLogin() {
  try { await cloud.signIn(); }
  catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    console.warn('login', e);
    toast(e.code === 'auth/popup-blocked' ? '로그인 창이 막혔어요. 크롬에서 이 앱의 팝업을 허용해 주세요' : `로그인하지 못했어요. 카톡 안이면 크롬에서 열어 주세요 (${e.code || e.message})`, 6000);
  }
}

// 운영자: Firebase 허락 명단. 더하거나 빼는 건 관리하는 분이 Firebase에서 하고, 여기서는 누구의 주소인지만 잇는다
// 이름은 회원 정보(email)에 두어 허락된 기기끼리만 맞춰진다(공개 저장소에는 안 들어감)
async function drawAllowed(box, state, app) {
  const list = (await state.store.getSetting('allowedEmails')) || [];
  const owner = (x) => state.members.find((m) => m.email === x);
  box.replaceChildren(...(list.length ? [
    h('div', { class: 'row share-row' }, h('b', {}, '운영자'), list.map((x) => h('button', { class: 'tag allowed-tag', onclick: () => nameEmail(x, state, app) },
      h('b', {}, owner(x)?.name || '+ 이름'), ' ' + x))),
    h('p', { class: 'muted' }, '이분들만 구글로 로그인해서 회원·대진·점수를 함께 보고 고칠 수 있어요. 주소를 누르면 누구인지 고를 수 있어요. 더하거나 빼는 건 관리하는 분이 Firebase에서 해요.')] : []));
}

async function nameEmail(email, state, app) {
  const cur = state.members.filter((m) => m.email === email);
  const people = state.members.filter((m) => m.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const v = await pickName({ title: `${email} · 누구인가요?`, groups: [{ label: '회원', items: people.map((m) => ({ pid: m.id, name: m.name, note: m.email === email ? '지금' : '' })) }],
    extra: cur.length ? [{ label: '이름 빼기', value: '__clear' }] : [] });
  if (!v) return;
  app.keepScroll = true;
  for (const m of cur) if (m.id !== v) { const { email: _, ...rest } = m; await app.saveMember(rest); }
  const next = state.members.find((m) => m.id === v);
  if (next) await app.saveMember({ ...next, email });
  app.rerender();
}
