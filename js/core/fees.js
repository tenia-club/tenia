// 게임비: 지면 1,000원, 6:0(러브)으로 지면 6,000원, 댓글지각 3,000원, 정모지각 3,000원, 참가했다가 불참 3,000원
export const FEES = { loss: 1000, love: 6000, commentLate: 3000, meetingLate: 3000, noShow: 3000 };

const keyOf = (a) => (a.memberId ? a.memberId : 'guest:' + a.guestName);

// 한 모임의 사람별 게임비. session.lateFees = { pid: { comment: bool, meeting: bool } }, session.feePaid = { pid: true } (낸 사람)
export function sessionFees(session) {
  const rows = new Map();
  const row = (a) => {
    const key = keyOf(a);
    if (!rows.has(key)) rows.set(key, { key, memberId: a.memberId || null, guestName: a.memberId ? null : a.guestName, losses: 0, loves: 0, game: 0, commentLate: 0, meetingLate: 0, noShow: 0, total: 0 });
    return rows.get(key);
  };
  const byPid = new Map(session.attendees.map((a) => [a.pid, a]));
  session.attendees.forEach((a) => { const x = row(a); if (a.absent) x.noShow += FEES.noShow; });
  for (const r of session.rounds || []) for (const m of r.matches) {
    if (!m.score || m.score.a === m.score.b) continue;
    const [loser, lg] = m.score.a < m.score.b ? [m.a, m.score.a] : [m.b, m.score.b];
    for (const pid of loser) {
      const a = byPid.get(pid);
      if (!a) continue;
      const x = row(a);
      x.losses++;
      if (lg === 0) { x.loves++; x.game += FEES.love; } else x.game += FEES.loss;
    }
  }
  for (const [pid, f] of Object.entries(session.lateFees || {})) {
    const a = byPid.get(pid);
    if (!a) continue;
    const x = row(a);
    if (f.comment) x.commentLate += FEES.commentLate;
    if (f.meeting) x.meetingLate += FEES.meetingLate;
  }
  const paidKeys = new Set(Object.entries(session.feePaid || {}).filter(([, v]) => v).map(([pid]) => byPid.get(pid)).filter(Boolean).map(keyOf));
  for (const x of rows.values()) {
    x.total = x.game + x.commentLate + x.meetingLate + x.noShow;
    x.paid = paidKeys.has(x.key);
    x.unpaid = x.paid ? 0 : x.total;
  }
  return [...rows.values()];
}

export function periodKey(date, kind) {
  return kind === 'year' ? date.slice(0, 4) : kind === 'month' ? date.slice(0, 7) : date;
}

// 기간(일·월·연)별 합계: [{ period, people: [...], total }] 과거 순서
export function feeTotals(sessions, kind) {
  const map = new Map();
  for (const s of sessions) {
    const k = periodKey(s.date, kind);
    if (!map.has(k)) map.set(k, new Map());
    const people = map.get(k);
    for (const x of sessionFees(s)) {
      const y = people.get(x.key) || { ...x, losses: 0, loves: 0, game: 0, commentLate: 0, meetingLate: 0, noShow: 0, total: 0, unpaid: 0 };
      for (const f of ['losses', 'loves', 'game', 'commentLate', 'meetingLate', 'noShow', 'total', 'unpaid']) y[f] += x[f];
      y.paid = y.unpaid === 0 && y.total > 0;
      people.set(x.key, y);
    }
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([period, people]) => {
    const list = [...people.values()];
    return { period, people: list, total: list.reduce((n, x) => n + x.total, 0), unpaid: list.reduce((n, x) => n + x.unpaid, 0) };
  });
}

// 카톡 등으로 보낼 글
const won = (n) => n.toLocaleString('ko-KR') + '원';
const detail = (r) => [r.losses ? `진 경기 ${r.losses}` : '', r.loves ? `러브 ${r.loves}` : '', r.commentLate ? '댓글지각' : '', r.meetingLate ? '정모지각' : '', r.noShow ? '불참' : ''].filter(Boolean).join(' · ');
export function feeMessage(title, rows, nameOf) {
  const paid = rows.filter((r) => r.total > 0);
  const total = paid.reduce((n, r) => n + r.total, 0);
  return `[테니아클럽] ${title} 게임비\n\n${paid.map((r) => `${nameOf(r)} ${won(r.total)} (${detail(r)})`).join('\n')}\n\n합계 ${won(total)} · ${paid.length}명`;
}
export function personFeeMessage(title, r, name) {
  const lines = [`[테니아클럽] ${title} 게임비`, `${name}님 ${won(r.total)}`];
  if (r.game) lines.push(`- 게임비 ${won(r.game)} (${[r.losses ? `진 경기 ${r.losses}` : '', r.loves ? `러브 ${r.loves}` : ''].filter(Boolean).join(' · ')})`);
  if (r.commentLate) lines.push(`- 댓글지각 ${won(r.commentLate)}`);
  if (r.meetingLate) lines.push(`- 정모지각 ${won(r.meetingLate)}`);
  if (r.noShow) lines.push(`- 불참 ${won(r.noShow)}`);
  return lines.join('\n');
}
