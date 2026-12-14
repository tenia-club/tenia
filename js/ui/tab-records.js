// 탭 2 · 주별 기록 (주별 · 누적)
import { h, pct, dateLabel, rangeFor, rangeButtons } from './util.js';
import { weeklyStats, cumulativeStats, inRange } from '../core/stats.js';

export function render(root, state, app) {
  state.recView = state.recView || 'week';
  state.recRange = state.recRange || 'all';
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const range = rangeFor(state.recRange);
  const sessions = state.sessions.filter((s) => inRange(s.date, range) && s.rounds.some((r) => r.matches.some((m) => m.score)));

  root.append(h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('div', { class: 'seg' },
      h('button', { class: state.recView === 'week' ? 'on' : '', onclick: () => { state.recView = 'week'; state.recMember = null; app.rerender(); } }, '주별'),
      h('button', { class: state.recView === 'total' ? 'on' : '', onclick: () => { state.recView = 'total'; app.rerender(); } }, '누적')),
    h('div', { class: 'spacer' }),
    rangeButtons(state.recRange, (k) => { state.recRange = k; state.recWeek = null; app.rerender(); })));

  if (!sessions.length) { root.append(h('p', { class: 'empty' }, '이 기간에 점수가 기록된 모임이 없어요')); return; }

  if (state.recView === 'week') {
    // 날짜는 과거부터 차례로, 처음엔 가장 최근 모임을 보여 준다
    const asc = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
    const sel = asc.find((s) => s.id === state.recWeek) || asc[asc.length - 1];
    root.append(
      h('div', { class: 'row', style: { marginBottom: '12px' } }, asc.map((s) =>
        h('button', { class: 'chip' + (s.id === sel.id ? ' on' : ''), onclick: () => { state.recWeek = s.id; app.rerender(); } }, dateLabel(s.date)))),
      statTable(weeklyStats(sel), byId, `${dateLabel(sel.date)} 기록`));
    return;
  }

  if (state.recMember) {
    const m = byId.get(state.recMember);
    const rows = [...sessions].sort((a, b) => a.date.localeCompare(b.date)).map((s) => ({ s, row: weeklyStats(s).find((r) => r.memberId === state.recMember) })).filter((x) => x.row);
    root.append(h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('button', { class: 'ghost', onclick: () => { state.recMember = null; app.rerender(); } }, '← 누적으로'), h('h2', {}, `${m?.name ?? ''} · 주별 기록`)),
      h('table', { class: 'list' },
        h('thead', {}, h('tr', {}, ['날짜', '경기', '승', '패', '승률', '득실'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
        h('tbody', {}, rows.map(({ s, row }) => h('tr', {},
          h('td', {}, dateLabel(s.date)), h('td', { class: 'num' }, row.games), h('td', { class: 'num' }, row.wins), h('td', { class: 'num' }, row.losses),
          h('td', { class: 'num' }, pct(row.winRate)), h('td', { class: 'num' }, signed(row.gamesFor - row.gamesAgainst))))))));
    return;
  }
  const total = cumulativeStats(sessions, {}).sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  root.append(statTable(total, byId, `누적 기록 · 모임 ${sessions.length}번`, (id) => { state.recMember = id; app.rerender(); }));
}

const signed = (n) => (n > 0 ? '+' + n : String(n));
// 승률과 경기 수가 같으면 같은 순위
function rankNo(rows, i) {
  let k = i;
  while (k > 0 && rows[k - 1].winRate === rows[i].winRate && rows[k - 1].games === rows[i].games) k--;
  return `${k + 1}위`;
}

function statTable(rows, byId, title, onPick) {
  const sorted = [...rows].sort((a, b) => b.winRate - a.winRate || b.games - a.games || (byId.get(a.memberId)?.name || '').localeCompare(byId.get(b.memberId)?.name || '', 'ko'));
  return h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, title), onPick ? h('span', { class: 'muted' }, '이름을 누르면 주별 기록이 나와요') : null),
    h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['순위', '이름', '경기', '승', '패', '승률', '득실'].map((t, i) => h('th', { class: i > 1 ? 'num' : '' }, t)))),
      h('tbody', {}, sorted.map((r, i) => h('tr', { class: onPick ? 'click' : '', onclick: onPick ? () => onPick(r.memberId) : null },
        h('td', { class: 'muted' }, rankNo(sorted, i)),
        h('td', {}, h('b', {}, byId.get(r.memberId)?.name ?? '(탈퇴)')),
        h('td', { class: 'num' }, r.games), h('td', { class: 'num' }, r.wins), h('td', { class: 'num' }, r.losses),
        h('td', { class: 'num' }, pct(r.winRate)), h('td', { class: 'num' }, signed(r.gamesFor - r.gamesAgainst)))))));
}
