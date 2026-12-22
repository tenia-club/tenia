// 내보내기: 주별 기록·누적 기록·대진표·게임비를 엑셀·구글 스프레드시트에서 여는 표(CSV)로
import { weeklyStats, cumulativeStats, rankStats } from './stats.js';
import { feeTotals, hasFees } from './fees.js';

// 맨 앞 표시(BOM)가 있어야 엑셀에서 한글이 안 깨진다
export function toCsv(lines) {
  const cell = (v) => {
    if (typeof v === 'number') return String(v);
    const s = String(v ?? '');
    const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; // 이름이 계산식으로 읽히지 않게
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return '\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

const FEE_COLS = [['패', 'losses'], ['0패', 'loves'], ['게임비', 'game'], ['댓글지각', 'commentLate'], ['정모지각', 'meetingLate'], ['불참', 'noShow'], ['합계', 'total'], ['선납 넣음', 'prepayIn'], ['선납에서 뺌', 'fromPrepay'], ['미납', 'unpaid']];
export function feeCsv(rows, nameOf) {
  return toCsv([['이름', ...FEE_COLS.map(([t]) => t), '선납 잔액'],
    ...rows.map((r) => [nameOf(r), ...FEE_COLS.map(([, k]) => r[k] || 0), r.memberId && (r.prepayIn || r.fromPrepay || r.balance) ? r.balance : '']),
    ['합계', ...FEE_COLS.map(([, k]) => rows.reduce((n, r) => n + (r[k] || 0), 0)), '']]);
}

export const EXPORTS = [['week', '주별 기록'], ['total', '누적 기록'], ['bracket', '대진표'], ['fees', '게임비']];
const feeKind = (period) => (period.length === 4 ? 'year' : period.length === 7 ? 'month' : 'day');
const scored = (s) => s.rounds.some((r) => r.matches.some((m) => m.score));
const usable = { week: scored, total: scored, bracket: scored, fees: hasFees };
const sessionsFor = (what, state) => state.sessions.filter(usable[what]).sort((a, b) => a.date.localeCompare(b.date));

// 고를 수 있는 기간(최근 먼저). 기간은 '' 전체 · '2026' · '2026-12' · '2026-12-19'
export function exportPeriods(what, state) {
  const sessions = sessionsFor(what, state);
  const recent = (list) => [...new Set(list)].sort().reverse();
  if (what === 'fees') {
    const of = (kind) => recent(feeTotals(sessions, kind, state.members).map((p) => p.period));
    return { all: false, years: of('year'), months: of('month'), days: of('day') };
  }
  const cut = (n) => recent(sessions.map((s) => s.date.slice(0, n)));
  return { all: sessions.length > 0, years: cut(4), months: cut(7), days: cut(10) };
}

// 대진표 표. lines = 왼쪽에 굵은 선을 넣을 칸(달이 바뀌는 곳과 합계)
export function bracketTable(period, state) {
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const memberName = (id) => byId.get(id)?.name ?? '(탈퇴)';
  const sessions = sessionsFor('bracket', state).filter((s) => s.date.startsWith(period));
  // 한 사람이 한 줄, 윗줄에 날짜, 칸에는 그날 승패(안 나온 날은 빈칸), 맨 뒤는 합계와 승률. 순위 순서로 놓는다.
  // 날짜에 연도는 빼되, 두 해가 섞이면 구분되게 붙인다
  const dates = [...new Set(sessions.map((s) => s.date))];
  const byDate = dates.map((d) => new Map(cumulativeStats(sessions.filter((s) => s.date === d), {}).map((r) => [r.memberId, r])));
  const manyYears = new Set(dates.map((d) => d.slice(0, 4))).size > 1;
  const day = (d) => `${manyYears ? d.slice(0, 4) + '년 ' : ''}${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
  const wl = (r) => (r ? `${r.wins}승 ${r.losses}패` : '');
  const ranked = rankStats(cumulativeStats(sessions, {}), memberName); // 고른 기간의 승률 순위
  const rows = [['순위', '이름', ...dates.map(day), '합계', '승률'],
    ...ranked.map((r) => [r.rank, memberName(r.memberId), ...byDate.map((m) => wl(m.get(r.memberId))), wl(r), { percent: r.winRate }])];
  const lines = [...dates.map((d, i) => (i && d.slice(0, 7) === dates[i - 1].slice(0, 7) ? null : i + 2)).filter((c) => c), dates.length + 2];
  return { rows, lines };
}

export function exportCsv(what, period, state) {
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const memberName = (id) => byId.get(id)?.name ?? '(탈퇴)';
  if (what === 'fees') {
    const p = feeTotals(sessionsFor(what, state), feeKind(period), state.members).find((x) => x.period === period);
    const nameOf = (r) => (r.memberId ? memberName(r.memberId) : r.guestName);
    const people = [...(p?.people || [])].sort((a, b) => (!a.memberId) - (!b.memberId) || nameOf(a).localeCompare(nameOf(b), 'ko'));
    return feeCsv(people, nameOf);
  }
  const sessions = sessionsFor(what, state).filter((s) => s.date.startsWith(period));
  const head = ['순위', '이름', '경기', '승', '패', '승률', '득실'];
  const rows = (stats) => rankStats(stats, memberName).map((r) => [r.rank, memberName(r.memberId), r.games, r.wins, r.losses, `${Math.round(r.winRate * 100)}%`, r.gamesFor - r.gamesAgainst]);
  if (what === 'week') return toCsv([['날짜', ...head], ...sessions.flatMap((s) => rows(weeklyStats(s)).map((r) => [s.date, ...r]))]);
  return toCsv([head, ...rows(cumulativeStats(sessions, {}))]);
}
