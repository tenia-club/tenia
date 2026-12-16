// 탭 · 게임비 (일별 · 월별 · 연도별)
import { h, dateLabel } from './util.js';
import { FEES, feeTotals } from '../core/fees.js';

const won = (n) => (n ? n.toLocaleString('ko-KR') + '원' : '-');
const KINDS = [['day', '일별'], ['month', '월별'], ['year', '연도별']];
const periodLabel = (p, kind) => (kind === 'day' ? dateLabel(p) : kind === 'month' ? `${p.slice(0, 4)}년 ${Number(p.slice(5))}월` : `${p}년`);

export function render(root, state, app) {
  state.feeKind = state.feeKind || 'day';
  const kind = state.feeKind;
  const sessions = state.sessions.filter((s) => s.attendees?.length && (s.rounds.some((r) => r.matches.some((m) => m.score)) || Object.keys(s.lateFees || {}).length));
  const byId = new Map(state.members.map((m) => [m.id, m]));

  root.append(h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('div', { class: 'seg' }, KINDS.map(([k, label]) => h('button', { class: k === kind ? 'on' : '', onclick: () => { state.feeKind = k; state.feePeriod = null; app.rerender(); } }, label))),
    h('div', { class: 'spacer' }),
    h('span', { class: 'muted' }, `지면 ${won(FEES.loss)} · 6:0(러브)로 지면 ${won(FEES.love)} · 댓글지각 ${won(FEES.commentLate)} · 정모지각 ${won(FEES.meetingLate)}`)));

  if (!sessions.length) { root.append(h('p', { class: 'empty' }, '점수가 들어간 모임이 생기면 게임비가 계산돼요')); return; }

  const periods = feeTotals(sessions, kind);
  const sel = periods.find((p) => p.period === state.feePeriod) || periods[periods.length - 1];
  root.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, periods.map((p) =>
    h('button', { class: 'chip' + (p.period === sel.period ? ' on' : ''), onclick: () => { state.feePeriod = p.period; app.rerender(); } },
      `${periodLabel(p.period, kind)} · ${won(p.total)}`))));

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
  const lateCell = (row, field, amount) => daySession
    ? h('td', { class: 'num' }, h('button', { class: 'chip fee-toggle' + (amount ? ' on' : ''), onclick: () => toggle(row, field === 'commentLate' ? 'comment' : 'meeting') }, amount ? won(amount) : '+'))
    : h('td', { class: 'num' }, won(amount));

  const nameOf = (r) => (r.memberId ? byId.get(r.memberId)?.name ?? '(탈퇴)' : r.guestName);
  const people = [...sel.people].sort((a, b) => b.total - a.total || nameOf(a).localeCompare(nameOf(b), 'ko'));
  const sum = (f) => people.reduce((n, x) => n + x[f], 0);
  root.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, `${periodLabel(sel.period, kind)} 게임비 · 합계 ${won(sel.total)}`),
      daySession ? h('span', { class: 'muted' }, '지각비 칸을 누르면 넣고 뺄 수 있어요') : null),
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['이름', '진 경기', '러브', '게임비', '댓글지각', '정모지각', '합계'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
      h('tbody', {}, people.map((r) => h('tr', { class: r.total ? '' : 'dim' },
        h('td', {}, h('b', {}, nameOf(r))),
        h('td', { class: 'num' }, r.losses || '-'), h('td', { class: 'num' }, r.loves || '-'),
        h('td', { class: 'num' }, won(r.game)),
        lateCell(r, 'commentLate', r.commentLate), lateCell(r, 'meetingLate', r.meetingLate),
        h('td', { class: 'num' }, h('b', {}, won(r.total)))))),
      h('tfoot', {}, h('tr', {},
        h('td', {}, h('b', {}, '합계')), h('td', { class: 'num' }, sum('losses')), h('td', { class: 'num' }, sum('loves')),
        h('td', { class: 'num' }, won(sum('game'))), h('td', { class: 'num' }, won(sum('commentLate'))), h('td', { class: 'num' }, won(sum('meetingLate'))),
        h('td', { class: 'num' }, h('b', {}, won(sel.total))))))));
}
