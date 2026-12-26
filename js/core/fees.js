// 게임비: 패당 1,000원, 0패(6:0으로 짐)는 5,000원 추가(=6,000원), 댓글지각 3,000원, 정모지각 3,000원, 참가했다가 불참 3,000원, 게스트비 5,000원
export const FEES = { loss: 1000, love: 6000, commentLate: 3000, meetingLate: 3000, noShow: 3000, guest: 5000 };
// 게스트비를 자동으로 붙이기 시작한 날. 그 전 모임은 이미 정산해서 눌러 넣은 것만 센다
export const GUEST_FEE_FROM = '2026-12-26';
// 게스트비를 내는지: 회원과 불참한 게스트는 없음. 직접 넣거나 뺀 값(lateFees[pid].guest)이 자동보다 우선
export const guestFeeAuto = (session) => session.date >= GUEST_FEE_FROM;
const hasGuestFee = (session, a) => !a.memberId && !a.absent && (session.lateFees?.[a.pid]?.guest ?? guestFeeAuto(session));

const keyOf = (a) => (a.memberId ? a.memberId : 'guest:' + a.guestName);

// 한 모임의 사람별 게임비. session.lateFees = { pid: { comment: bool, meeting: bool, guest: bool } }, session.feePaid = { pid: true } (낸 사람)
export function sessionFees(session) {
  const rows = new Map();
  const row = (a) => {
    const key = keyOf(a);
    if (!rows.has(key)) rows.set(key, { key, memberId: a.memberId || null, guestName: a.memberId ? null : a.guestName, losses: 0, loves: 0, game: 0, commentLate: 0, meetingLate: 0, noShow: 0, guestFee: 0, total: 0 });
    return rows.get(key);
  };
  const byPid = new Map(session.attendees.map((a) => [a.pid, a]));
  session.attendees.forEach((a) => { const x = row(a); if (a.absent) x.noShow += FEES.noShow; if (hasGuestFee(session, a)) x.guestFee += FEES.guest; });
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
    x.total = x.game + x.commentLate + x.meetingLate + x.noShow + x.guestFee;
    x.paid = paidKeys.has(x.key);
    x.unpaid = x.paid ? 0 : x.total;
  }
  return [...rows.values()];
}

export function periodKey(date, kind) {
  return kind === 'year' ? date.slice(0, 4) : kind === 'month' ? date.slice(0, 7) : date;
}

// 기간(일·월·연)별 합계: [{ period, people: [...], total, unpaid }] 과거 순서
// members를 주면 선납(member.prepay = [{ date, amount }]): 잔액 = 선납 − 그 뒤 모임 게임비(마이너스면 그만큼 낼 돈).
// 직접 낸 날(feePaid)은 빼지 않는다. 사람 줄에 prepayIn(그 기간에 넣은 선납)·fromPrepay(차감)·balance(기간 끝 잔액)
const SUM = ['losses', 'loves', 'game', 'commentLate', 'meetingLate', 'noShow', 'guestFee', 'total', 'unpaid', 'fromPrepay', 'prepayIn'];
export function feeTotals(sessions, kind, members = []) {
  const map = new Map();
  const balance = new Map();
  const blank = (key, memberId, guestName) => ({ key, memberId, guestName, losses: 0, loves: 0, game: 0, commentLate: 0, meetingLate: 0, noShow: 0, guestFee: 0, total: 0, paid: false, unpaid: 0, fromPrepay: 0, prepayIn: 0, balance: 0 });
  const personIn = (period, key, memberId = key, guestName = null) => {
    if (!map.has(period)) map.set(period, new Map());
    const people = map.get(period);
    if (!people.has(key)) people.set(key, blank(key, memberId, guestName));
    return people.get(key);
  };
  const deposits = members.flatMap((m) => (m.prepay || []).filter((d) => d.amount > 0).map((d) => ({ ...d, memberId: m.id })))
    .sort((a, b) => a.date.localeCompare(b.date));
  let di = 0;
  // 일별에서는 모임이 없는 날을 따로 만들지 않고, 선납을 그다음 모임 날에 보여 준다
  const depositUntil = (date) => {
    for (; di < deposits.length && (date == null || deposits[di].date <= date); di++) {
      const d = deposits[di];
      balance.set(d.memberId, (balance.get(d.memberId) || 0) + d.amount);
      if (kind === 'day' && date == null) continue;
      const y = personIn(kind === 'day' ? date : periodKey(d.date, kind), d.memberId);
      y.prepayIn += d.amount;
      y.balance = balance.get(d.memberId);
    }
  };
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    depositUntil(s.date);
    const k = periodKey(s.date, kind);
    for (const x of sessionFees(s)) {
      x.fromPrepay = 0; x.prepayIn = 0;
      // 선납한 회원은 잔액 = 선납 − 게임비. 모자라면 잔액이 마이너스(그만큼 낼 돈)
      if (x.unpaid > 0 && x.memberId && balance.has(x.memberId)) {
        const bal = balance.get(x.memberId);
        x.fromPrepay = x.unpaid;
        x.unpaid = 0;
        balance.set(x.memberId, bal - x.fromPrepay);
      }
      const y = personIn(k, x.key, x.memberId, x.guestName);
      for (const f of SUM) y[f] += x[f];
      y.paid = y.unpaid === 0 && y.total > 0 && y.fromPrepay === 0;
      y.balance = x.memberId ? balance.get(x.memberId) || 0 : 0;
    }
  }
  depositUntil(null);
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([period, people]) => {
    const list = [...people.values()];
    return { period, people: list, total: list.reduce((n, x) => n + x.total, 0), unpaid: list.reduce((n, x) => n + x.unpaid, 0) };
  });
}

// 회원별 지금 선납 잔액
export function prepayBalances(sessions, members) {
  const out = {};
  const ps = feeTotals(sessions, 'year', members);
  for (const p of ps) for (const x of p.people) if (x.memberId) out[x.memberId] = x.balance;
  return out;
}

// 표 순서: 게임비(진 경기) 많은 순, 같으면 가나다순. 게스트도 같은 기준
export const feeOrder = (people, nameOf) => [...people].sort((a, b) => b.game - a.game || nameOf(a).localeCompare(nameOf(b), 'ko'));

// 카톡 등으로 보낼 글
const won = (n) => n.toLocaleString('ko-KR') + '원';
const detail = (r) => [r.losses ? `${r.losses}패` : '', r.loves ? `0패 ${r.loves}` : '', r.commentLate ? '댓글지각' : '', r.meetingLate ? '정모지각' : '', r.noShow ? '불참' : '', r.guestFee ? '게스트비' : ''].filter(Boolean).join(' · ');
export function feeMessage(title, rows, nameOf) {
  const paid = rows.filter((r) => r.total > 0);
  const total = paid.reduce((n, r) => n + r.total, 0);
  return `[테니아클럽] ${title} 게임비\n\n${paid.map((r) => `${nameOf(r)} ${won(r.total)} (${detail(r)})`).join('\n')}\n\n합계 ${won(total)} · ${paid.length}명`;
}
export function personFeeMessage(title, r, name) {
  const lines = [`[테니아클럽] ${title} 게임비`, `${name}님 ${won(r.total)}`];
  if (r.game) lines.push(`- 게임비 ${won(r.game)} (${[r.losses ? `${r.losses}패` : '', r.loves ? `0패 ${r.loves}` : ''].filter(Boolean).join(' · ')})`);
  if (r.commentLate) lines.push(`- 댓글지각 ${won(r.commentLate)}`);
  if (r.meetingLate) lines.push(`- 정모지각 ${won(r.meetingLate)}`);
  if (r.noShow) lines.push(`- 불참 ${won(r.noShow)}`);
  if (r.guestFee) lines.push(`- 게스트비 ${won(r.guestFee)}`);
  if (r.fromPrepay) lines.push(`- 선납 잔액 ${won(r.balance || 0)} (선납 − 게임비)`, r.balance < 0 ? `→ 낼 돈 ${won(-r.balance)}` : '→ 낼 돈 없음');
  return lines.join('\n');
}

// 게임비 탭에 나오는 모임: 점수·지각비·불참 중 하나라도 있는 모임
export const hasFees = (s) => !!(s.attendees?.length && (s.rounds.some((r) => r.matches.some((m) => m.score)) || Object.keys(s.lateFees || {}).length || s.attendees.some((a) => a.absent)));
