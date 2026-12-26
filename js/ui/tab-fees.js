// 탭 · 게임비 (일별 · 월별 · 연도별)
import { h, dateLabel } from './util.js';
import { toast, pickOption, promptText, confirmDialog } from './picker.js';
import { makeNameOf } from './util.js';
import { todayISO } from '../core/time.js';
import { FEES, feeTotals, feeMessage, personFeeMessage, prepayBalances, hasFees, guestFeeAuto, feeOrder } from '../core/fees.js';

const won = (n) => (n ? n.toLocaleString('ko-KR') + '원' : '-');
const KINDS = [['day', '일별'], ['month', '월별'], ['year', '연도별']];
const periodLabel = (p, kind) => (kind === 'day' ? dateLabel(p) : kind === 'month' ? `${p.slice(0, 4)}년 ${Number(p.slice(5))}월` : `${p}년`);

export function render(root, state, app) {
  state.feeKind = state.feeKind || 'day';
  const kind = state.feeKind;
  const sessions = state.sessions.filter(hasFees);
  const byId = new Map(state.members.map((m) => [m.id, m]));

  root.append(h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('div', { class: 'seg' }, KINDS.map(([k, label]) => h('button', { class: k === kind ? 'on' : '', 'data-ok': true, onclick: () => { state.feeKind = k; state.feePeriod = null; app.rerender(); } }, label))),
    h('div', { class: 'spacer' }),
    h('span', { class: 'muted' }, `패당 ${won(FEES.loss)} · 0패 추가 ${won(FEES.love - FEES.loss)} · 댓글지각 ${won(FEES.commentLate)} · 정모지각 ${won(FEES.meetingLate)} · 불참 ${won(FEES.noShow)} · 게스트비 ${won(FEES.guest)}`)));

  if (!sessions.length) { root.append(h('p', { class: 'empty' }, '점수가 들어간 모임이 생기면 게임비가 계산돼요')); return; }

  const periods = feeTotals(sessions, kind, state.members);
  const sel = periods.find((p) => p.period === state.feePeriod) || periods[periods.length - 1];
  const chipText = (p) => [`${periodLabel(p.period, kind)} · ${won(p.total)}`, p.unpaid ? h('small', { class: 'chip-unpaid' }, ` 미납 ${won(p.unpaid)}`) : null];
  // 일별은 가장 최근 모임부터 한 달(31일) 안의 날짜만 버튼으로 보이고, 나머지는 "다른 날짜"에서 고른다(날짜만 표시).
  // 다른 날짜에서 고른 옛날 날짜는 버튼 앞에 하나 더 보여 준다
  if (kind === 'day') {
    const last = new Date(periods[periods.length - 1].period + 'T12:00');
    last.setDate(last.getDate() - 31);
    const from = last.toISOString().slice(0, 10);
    const shown = periods.filter((p) => p.period > from || p.period === sel.period);
    const others = periods.length > shown.length;
    root.append(h('div', { class: 'row', style: { marginBottom: '12px' } },
      ...shown.map((p) => h('button', { class: 'chip' + (p.period === sel.period ? ' on' : ''), 'data-ok': true, onclick: () => { state.feePeriod = p.period; app.rerender(); } }, ...chipText(p))),
      others ? h('button', { class: 'chip date-more', 'data-ok': true, onclick: async () => {
        const v = await pickOption({ title: '날짜 고르기', columns: 4, options: [...periods].reverse().map((p) => ({ value: p.period, label: periodLabel(p.period, kind), primary: p.period === sel.period })) });
        if (v) { state.feePeriod = v; app.rerender(); }
      } }, '📅 다른 날짜 ▾') : null));
  }
  else root.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, periods.map((p) =>
    h('button', { class: 'chip' + (p.period === sel.period ? ' on' : ''), 'data-ok': true, onclick: () => { state.feePeriod = p.period; app.rerender(); } },
      ...chipText(p)))));
  root.append(prepayPanel(sessions, state, app, kind === 'day' ? sel.period : todayISO()));

  // 일별이면 그날 모임에서 지각비를 눌러 넣고 뺄 수 있다
  const daySession = kind === 'day' ? sessions.find((s) => s.date === sel.period) : null;
  const pidOf = (row) => daySession?.attendees.find((a) => (a.memberId ? a.memberId === row.memberId : a.guestName === row.guestName))?.pid;
  const toggle = async (row, field) => {
    const pid = pidOf(row);
    if (!pid) return;
    daySession.lateFees = { ...(daySession.lateFees || {}) };
    const cur = { ...(daySession.lateFees[pid] || {}) };
    cur[field] = !cur[field];
    daySession.lateFees[pid] = cur;
    app.keepScroll = true;
    await app.saveSession(daySession);
    app.rerender();
  };
  // 불참도 지각비처럼 눌러서 넣고 뺀다(대진표의 불참 처리와 같은 값)
  const toggleAbsent = async (row) => {
    const at = daySession.attendees.find((a) => a.pid === pidOf(row));
    if (!at) return;
    at.absent = !at.absent;
    const inBracket = at.absent && daySession.rounds.some((r) => !r.locked && !r.matches.some((m) => m.score) && r.matches.some((m) => [...m.a, ...m.b].includes(at.pid)));
    app.keepScroll = true;
    await app.saveSession(daySession);
    if (inBracket) toast('불참 처리했어요. 대진표에서 "다시 섞기"를 누르면 남은 라운드에서 빠져요', 4000);
    app.rerender();
  };
  // 게스트비: 자동으로 붙은 것을 빼거나, 자동이 아닌 날에 넣는다. 자동과 같아지면 직접 넣은 값은 지운다
  const toggleGuest = async (row) => {
    const pid = pidOf(row);
    if (!pid) return;
    const cur = { ...(daySession.lateFees?.[pid] || {}) };
    const next = !row.guestFee;
    if (next === guestFeeAuto(daySession)) delete cur.guest; else cur.guest = next;
    daySession.lateFees = { ...(daySession.lateFees || {}), [pid]: cur };
    app.keepScroll = true;
    await app.saveSession(daySession);
    app.rerender();
  };
  // 그날 낸 사람 체크
  const togglePaid = async (row) => {
    const pid = pidOf(row);
    if (!pid) return;
    daySession.feePaid = { ...(daySession.feePaid || {}) };
    if (daySession.feePaid[pid]) delete daySession.feePaid[pid]; else daySession.feePaid[pid] = true;
    app.keepScroll = true;
    await app.saveSession(daySession);
    app.rerender();
  };
  const payCell = (row) => !row.total ? h('td', {})
    : daySession ? h('td', { class: 'num' }, h('button', { class: 'chip pay-toggle' + (row.paid || (!row.unpaid && !(row.fromPrepay && row.balance < 0)) ? ' paid' : ' unpaid'), onclick: () => togglePaid(row) }, row.paid ? '✓ 납부' : row.fromPrepay && row.balance < 0 ? '선납 부족' : !row.unpaid ? '✓ 선납' : row.fromPrepay ? `미납 ${won(row.unpaid)}` : '미납'))
    : h('td', { class: 'num' + (row.unpaid || row.balance < 0 ? ' unpaid-amt' : '') }, row.unpaid ? won(row.unpaid) : row.balance < 0 ? `선납 ${row.balance.toLocaleString('ko-KR')}원` : '✓ 완납');
  const prepayCell = (row) => h('td', { class: 'num prepay-cell' }, !row.memberId || !(row.prepayIn || row.fromPrepay || row.balance) ? '-' : [
    row.prepayIn ? h('div', { class: 'pp-in' }, `+${won(row.prepayIn)} 넣음`) : null,
    row.fromPrepay ? h('div', { class: 'pp-use' }, `-${won(row.fromPrepay)} 게임비`) : null,
    h('div', { class: 'pp-bal' + (row.balance < 0 ? ' neg' : '') }, `잔액 ${row.balance ? row.balance.toLocaleString('ko-KR') + '원' : '0원'}`)]);
  const absentCell = (row) => daySession
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (row.noShow ? ' on' : ''), onclick: () => toggleAbsent(row) }, row.noShow ? won(row.noShow) : '+'))
    : h('td', { class: 'num' }, won(row.noShow));
  const guestCell = (row) => daySession && !row.memberId && !row.noShow
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (row.guestFee ? ' on' : ''), onclick: () => toggleGuest(row) }, row.guestFee ? won(row.guestFee) : '+'))
    : h('td', { class: 'num' }, won(row.guestFee));
  const lateCell = (row, field, amount) => daySession
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (amount ? ' on' : ''), onclick: () => toggle(row, field === 'commentLate' ? 'comment' : 'meeting') }, amount ? won(amount) : '+'))
    : h('td', { class: 'num' }, won(amount));

  const nameOf = (r) => (r.memberId ? byId.get(r.memberId)?.name ?? '(탈퇴)' : r.guestName);
  // 게임비(패) 순위대로. 지각비·불참·게스트비는 순위에 넣지 않는다
  const people = feeOrder(sel.people, nameOf);
  const sum = (f) => people.reduce((n, x) => n + x[f], 0);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, `${periodLabel(sel.period, kind)} 게임비 · 합계 ${won(sel.total)}`), sel.unpaid ? h('span', { class: 'tag bad big' }, `미납 ${won(sel.unpaid)}`) : sel.total ? h('span', { class: 'tag ok big' }, '모두 납부') : null,
      daySession ? h('span', { class: 'muted edit-hint' }, '지각비·불참·게스트비 칸을 누르면 넣고 뺄 수 있어요') : null,
      h('div', { class: 'spacer' }),
      daySession?.rounds.length ? h('button', { class: 'secondary kakao-img', onclick: () => sendBracketImage(daySession, state) }, '대진표 이미지 카톡 보내기') : null,
      sel.total ? h('button', { class: 'primary kakao', onclick: () => sendText(feeMessage(periodLabel(sel.period, kind), people, nameOf)) }, '카톡 일괄 보내기') : null),
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['순위', '이름', '패', '0패', '게임비', '댓글지각', '정모지각', '불참', '게스트비', '합계', '선납', daySession ? '납부' : '미납', ''].map((t, i) => h('th', { class: i > 1 ? 'num' : '' }, t)))),
      h('tbody', {}, people.map((r, i) => h('tr', { class: r.total ? '' : 'dim' },
        h('td', { class: 'muted' }, r.game ? `${feeRank(people, i)}위` : '-'),
        h('td', {}, h('b', {}, nameOf(r))),
        h('td', { class: 'num' }, r.losses || '-'), h('td', { class: 'num' }, r.loves || '-'),
        h('td', { class: 'num' }, won(r.game)),
        lateCell(r, 'commentLate', r.commentLate), lateCell(r, 'meetingLate', r.meetingLate),
        absentCell(r), guestCell(r),
        h('td', { class: 'num' }, h('b', {}, won(r.total))),
        prepayCell(r),
        payCell(r),
        h('td', { class: 'num' }, r.total ? h('button', { class: 'chip kakao', onclick: () => sendText(personFeeMessage(periodLabel(sel.period, kind), r, nameOf(r))) }, '보내기') : null)))),
      h('tfoot', {}, h('tr', {},
        h('td', {}), h('td', {}, h('b', {}, '합계')), h('td', { class: 'num' }, sum('losses')), h('td', { class: 'num' }, sum('loves')),
        h('td', { class: 'num' }, won(sum('game'))), h('td', { class: 'num' }, won(sum('commentLate'))), h('td', { class: 'num' }, won(sum('meetingLate'))), h('td', { class: 'num' }, won(sum('noShow'))), h('td', { class: 'num' }, won(sum('guestFee'))),
        h('td', { class: 'num' }, h('b', {}, won(sel.total))), h('td', { class: 'num' }, sum('fromPrepay') ? `-${won(sum('fromPrepay'))} 차감` : ''), h('td', { class: 'num' + (sel.unpaid ? ' unpaid-amt' : '') }, sel.unpaid ? `미납 ${won(sel.unpaid)}` : '✓'), h('td', {}))))));
}

// 게임비가 같으면 같은 순위
function feeRank(rows, i) {
  return 1 + rows.filter((x) => x.game > rows[i].game).length;
}

// 공유 창을 열어 카톡을 고르게 한다. 공유가 안 되는 기기에서는 글을 복사해 두고 카톡을 연다
async function sendText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast('글을 복사했어요. 카톡 대화방에 붙여넣기 하세요', 4000); }
  catch { toast('이 기기에서는 보내기를 할 수 없어요', 4000); return; }
  location.href = 'kakaotalk://launch';
}

// 대진표 이미지를 만들어 공유 창(카톡)으로
async function sendBracketImage(session, state) {
  try {
    const mod = await import('./share-image.js');
    const blob = await mod.renderBracketImage(session, makeNameOf(session, state.members));
    await mod.shareOrDownload(blob, `${session.date}_테니아대진표.png`);
  } catch (e) { toast('이미지를 만들지 못했어요: ' + e.message); }
}

// ── 선납: 미리 낸 돈. 그 뒤 모임 게임비에서 자동으로 빠진다 ──
function prepayPanel(sessions, state, app, date) {
  const bal = prepayBalances(sessions, state.members);
  const withPrepay = state.members.filter((m) => (m.prepay || []).length).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return h('div', { class: 'panel prepay-panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '선납'),
      h('span', { class: 'muted edit-hint' }, '잔액 = 선납 − 게임비. 마이너스면 그만큼 더 내야 해요. 이름을 누르면 내역을 보거나 지울 수 있어요'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'primary', onclick: () => addPrepay(state, app, date) }, '+ 선납 넣기')),
    withPrepay.length ? h('div', { class: 'row' }, withPrepay.map((m) => h('button', { class: 'chip pp-chip' + (bal[m.id] < 0 ? ' neg' : bal[m.id] ? '' : ' empty'), onclick: () => editPrepay(m, app) },
      h('b', {}, m.name), ` 잔액 ${(bal[m.id] || 0).toLocaleString('ko-KR')}원`))) : null);
}

async function addPrepay(state, app, date) {
  const members = state.members.filter((m) => m.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const id = await pickOption({ title: `선납할 회원 (${date.slice(5).replace('-', '/')}부터 차감)`, columns: 4, options: members.map((m) => ({ value: m.id, label: m.name })) });
  if (!id) return;
  const m = members.find((x) => x.id === id);
  const v = await promptText({ title: `${m.name} · 선납 금액(원)`, value: '' });
  const amount = Number(String(v ?? '').replace(/[^0-9]/g, ''));
  if (!amount) return;
  const ok = await app.saveMember({ ...m, prepay: [...(m.prepay || []), { date, amount }] });
  if (ok !== false) { toast(`${m.name} 선납 ${amount.toLocaleString('ko-KR')}원을 넣었어요`); app.rerender(); }
}

async function editPrepay(m, app) {
  const list = m.prepay || [];
  const v = await pickOption({ title: `${m.name} · 선납 내역 (누르면 지우기)`, columns: 2, options: list.map((d, i) => ({ value: String(i), label: `${d.date.slice(5).replace('-', '/')} · ${d.amount.toLocaleString('ko-KR')}원 지우기` })) });
  if (v == null) return;
  const d = list[Number(v)];
  if (!(await confirmDialog(`${m.name}의 ${d.date} 선납 ${d.amount.toLocaleString('ko-KR')}원을 지울까요?`, '지우기'))) return;
  await app.saveMember({ ...m, prepay: list.filter((_, i) => i !== Number(v)) });
  app.rerender();
}
