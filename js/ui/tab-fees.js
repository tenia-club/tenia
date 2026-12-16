// 탭 · 게임비 (일별 · 월별 · 연도별)
import { h, dateLabel } from './util.js';
import { toast } from './picker.js';
import { FEES, feeTotals, feeMessage, personFeeMessage } from '../core/fees.js';

const won = (n) => (n ? n.toLocaleString('ko-KR') + '원' : '-');
const KINDS = [['day', '일별'], ['month', '월별'], ['year', '연도별']];
const periodLabel = (p, kind) => (kind === 'day' ? dateLabel(p) : kind === 'month' ? `${p.slice(0, 4)}년 ${Number(p.slice(5))}월` : `${p}년`);

export function render(root, state, app) {
  state.feeKind = state.feeKind || 'day';
  const kind = state.feeKind;
  const sessions = state.sessions.filter((s) => s.attendees?.length && (s.rounds.some((r) => r.matches.some((m) => m.score)) || Object.keys(s.lateFees || {}).length || s.attendees.some((a) => a.absent)));
  const byId = new Map(state.members.map((m) => [m.id, m]));

  root.append(h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('div', { class: 'seg' }, KINDS.map(([k, label]) => h('button', { class: k === kind ? 'on' : '', onclick: () => { state.feeKind = k; state.feePeriod = null; app.rerender(); } }, label))),
    h('div', { class: 'spacer' }),
    h('span', { class: 'muted' }, `지면 ${won(FEES.loss)} · 6:0(러브)로 지면 ${won(FEES.love)} · 댓글지각 ${won(FEES.commentLate)} · 정모지각 ${won(FEES.meetingLate)} · 불참 ${won(FEES.noShow)}`)));

  if (!sessions.length) { root.append(h('p', { class: 'empty' }, '점수가 들어간 모임이 생기면 게임비가 계산돼요')); return; }

  const periods = feeTotals(sessions, kind);
  const sel = periods.find((p) => p.period === state.feePeriod) || periods[periods.length - 1];
  root.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, periods.map((p) =>
    h('button', { class: 'chip' + (p.period === sel.period ? ' on' : ''), onclick: () => { state.feePeriod = p.period; app.rerender(); } },
      `${periodLabel(p.period, kind)} · ${won(p.total)}`, p.unpaid ? h('small', { class: 'chip-unpaid' }, ` 미납 ${won(p.unpaid)}`) : null))));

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
    : daySession ? h('td', { class: 'num' }, h('button', { class: 'chip pay-toggle' + (row.paid ? ' paid' : ' unpaid'), onclick: () => togglePaid(row) }, row.paid ? '✓ 납부' : '미납'))
    : h('td', { class: 'num' + (row.unpaid ? ' unpaid-amt' : '') }, row.unpaid ? won(row.unpaid) : '✓ 완납');
  const absentCell = (row) => daySession
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (row.noShow ? ' on' : ''), onclick: () => toggleAbsent(row) }, row.noShow ? won(row.noShow) : '+'))
    : h('td', { class: 'num' }, won(row.noShow));
  const lateCell = (row, field, amount) => daySession
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (amount ? ' on' : ''), onclick: () => toggle(row, field === 'commentLate' ? 'comment' : 'meeting') }, amount ? won(amount) : '+'))
    : h('td', { class: 'num' }, won(amount));

  const nameOf = (r) => (r.memberId ? byId.get(r.memberId)?.name ?? '(탈퇴)' : r.guestName);
  // 순서는 게임비(진 경기)로만 정한다. 지각비·불참 벌금은 순서에 영향 없음
  const people = [...sel.people].sort((a, b) => b.game - a.game || b.losses - a.losses || nameOf(a).localeCompare(nameOf(b), 'ko'));
  const sum = (f) => people.reduce((n, x) => n + x[f], 0);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, `${periodLabel(sel.period, kind)} 게임비 · 합계 ${won(sel.total)}`), sel.unpaid ? h('span', { class: 'tag bad big' }, `미납 ${won(sel.unpaid)}`) : sel.total ? h('span', { class: 'tag ok big' }, '모두 납부') : null,
      daySession ? h('span', { class: 'muted' }, '지각비·불참 칸을 누르면 넣고 뺄 수 있어요') : null,
      h('div', { class: 'spacer' }),
      sel.total ? h('button', { class: 'primary kakao', onclick: () => sendText(feeMessage(periodLabel(sel.period, kind), people, nameOf)) }, '카톡 일괄 보내기') : null),
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['순위', '이름', '진 경기', '러브', '게임비', '댓글지각', '정모지각', '불참', '합계', daySession ? '납부' : '미납', ''].map((t, i) => h('th', { class: i > 1 ? 'num' : '' }, t)))),
      h('tbody', {}, people.map((r, i) => h('tr', { class: r.total ? '' : 'dim' },
        h('td', { class: 'muted' }, r.game ? `${feeRank(people, i)}위` : '-'),
        h('td', {}, h('b', {}, nameOf(r))),
        h('td', { class: 'num' }, r.losses || '-'), h('td', { class: 'num' }, r.loves || '-'),
        h('td', { class: 'num' }, won(r.game)),
        lateCell(r, 'commentLate', r.commentLate), lateCell(r, 'meetingLate', r.meetingLate),
        absentCell(r),
        h('td', { class: 'num' }, h('b', {}, won(r.total))),
        payCell(r),
        h('td', { class: 'num' }, r.total ? h('button', { class: 'chip kakao', onclick: () => sendText(personFeeMessage(periodLabel(sel.period, kind), r, nameOf(r))) }, '보내기') : null)))),
      h('tfoot', {}, h('tr', {},
        h('td', {}), h('td', {}, h('b', {}, '합계')), h('td', { class: 'num' }, sum('losses')), h('td', { class: 'num' }, sum('loves')),
        h('td', { class: 'num' }, won(sum('game'))), h('td', { class: 'num' }, won(sum('commentLate'))), h('td', { class: 'num' }, won(sum('meetingLate'))), h('td', { class: 'num' }, won(sum('noShow'))),
        h('td', { class: 'num' }, h('b', {}, won(sel.total))), h('td', { class: 'num' + (sel.unpaid ? ' unpaid-amt' : '') }, sel.unpaid ? `미납 ${won(sel.unpaid)}` : '✓'), h('td', {}))))));
}

// 게임비가 같으면 같은 순위
function feeRank(rows, i) {
  let k = i;
  while (k > 0 && rows[k - 1].game === rows[i].game) k--;
  return k + 1;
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
