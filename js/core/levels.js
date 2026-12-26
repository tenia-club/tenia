// 레벨별 대진의 승급·강등
// 규칙: 레벨마다 최다승 1명은 한 레벨 위로, 최다패 1명은 한 레벨 아래로.
//   승패가 먼저: 최다승이 여럿이면 패가 적은 사람, 최다패가 여럿이면 승이 적은 사람. 승패까지 같으면 승점(득실차), 그것도 같으면 승급은 나이 많은 사람, 강등은 나이 어린 사람.
//   게스트는 대상이 아니다. 결과는 다음 레벨별 모임부터 반영된다.
//   AB전은 B조 최다승 1명만 승급, A조 최다패 1명만 강등. 조가 아니라 회원의 A·B·C 레벨이 한 단계 바뀐다.
const LEVELS = ['A', 'B', 'C'];
const up = (L) => LEVELS[Math.max(0, LEVELS.indexOf(L) - 1)];
const down = (L) => LEVELS[Math.min(2, LEVELS.indexOf(L) + 1)];
// 그 조에 승급·강등이 있는지: 맨 위 조는 승급 없음, 맨 아래 조(ABC전 C조, AB전 B조)는 강등 없음
export const canMove = (mode, L, kind) => (kind === 'up' ? L === 'B' || (L === 'C' && mode !== 'ab') : L === 'A' || (L === 'B' && mode !== 'ab'));

// 잘한 순서: 승 많은 → 패 적은 → 승점 높은. 못한 순서: 패 많은 → 승 적은 → 승점 낮은
export const byBest = (x, y) => y.wins - x.wins || x.losses - y.losses || y.diff - x.diff;
export const byWorst = (x, y) => y.losses - x.losses || x.wins - y.wins || x.diff - y.diff;

// 그날 사람별 승·패·딴 게임·잃은 게임·득실
export function dayRecord(session) {
  const rec = new Map((session.attendees || []).map((a) => [a.pid, { wins: 0, losses: 0, gamesFor: 0, gamesAgainst: 0, diff: 0 }]));
  const get = (p) => { if (!rec.has(p)) rec.set(p, { wins: 0, losses: 0, gamesFor: 0, gamesAgainst: 0, diff: 0 }); return rec.get(p); };
  for (const r of session.rounds || []) for (const m of r.matches) {
    if (!m.score) continue;
    for (const [team, gf, ga] of [[m.a, m.score.a, m.score.b], [m.b, m.score.b, m.score.a]]) {
      for (const p of team) {
        if (!p) continue;
        const x = get(p);
        x.gamesFor += gf; x.gamesAgainst += ga; x.diff = x.gamesFor - x.gamesAgainst;
        if (gf > ga) x.wins++; else if (ga > gf) x.losses++;
      }
    }
  }
  return rec;
}

// levelOf: pid → 레벨(AB전은 그날의 조), birthYear: pid → 출생연도(작을수록 나이 많음)
export function autoMoves(session, levelOf, birthYear = {}) {
  const rec = dayRecord(session);
  const out = {};
  const year = (p) => birthYear[p] ?? null;
  for (const L of LEVELS) {
    const cands = (session.attendees || []).filter((a) => a.memberId && !a.absent && levelOf[a.pid] === L)
      .map((a) => ({ pid: a.pid, ...rec.get(a.pid) })).filter((x) => x.wins + x.losses > 0);
    let u = null, d = null;
    if (canMove(session.mode, L, 'up')) {
      const s = [...cands].sort((x, y) => byBest(x, y) || (year(x.pid) ?? 1e9) - (year(y.pid) ?? 1e9) || x.pid.localeCompare(y.pid));
      if (s[0]?.wins > 0) u = s[0].pid;
    }
    if (canMove(session.mode, L, 'down')) {
      const s = cands.filter((x) => x.pid !== u).sort((x, y) => byWorst(x, y) || (year(y.pid) ?? -1e9) - (year(x.pid) ?? -1e9) || x.pid.localeCompare(y.pid));
      if (s[0]?.losses > 0) d = s[0].pid;
    }
    out[L] = { up: u, down: d };
  }
  return out;
}

// 수기 입력(session.levelMoves)이 있으면 그것을 쓴다. 'none'은 "없음"
export function finalMoves(session, levelOf, birthYear = {}) {
  const auto = autoMoves(session, levelOf, birthYear);
  const manual = session.levelMoves || {};
  // 방식을 바꾸기 전에 남은 수기 입력은 지금 방식에 없는 칸이면 쓰지 않는다
  const pick = (L, kind) => { const v = manual[L]?.[kind]; return !canMove(session.mode, L, kind) || v === 'none' ? null : v === undefined ? auto[L][kind] : v; };
  return Object.fromEntries(LEVELS.map((L) => [L, { up: pick(L, 'up'), down: pick(L, 'down') }]));
}

// 조(코트)로 나눠 치는 방식: 레벨전 ABC전('level')과 AB전('ab')
export const hasGroups = (mode) => mode === 'level' || mode === 'ab';

// 레벨전 순위: 레벨 A→B→C 먼저, 같은 레벨은 수기순위 → 자동순위 → 이름순. people: [{ id, level, manualRank, autoRank, name }]
export function levelOrder(people) {
  const lv = (x) => { const i = LEVELS.indexOf(x.level); return i < 0 ? 1 : i; };
  return [...people].sort((x, y) => lv(x) - lv(y) || (x.manualRank ?? 1e9) - (y.manualRank ?? 1e9) || (x.autoRank ?? 1e9) - (y.autoRank ?? 1e9) ||
    String(x.name ?? '').localeCompare(String(y.name ?? ''), 'ko')).map((x) => x.id);
}

// AB전: 레벨전 순위 순서(order)대로 위 절반은 A조, 나머지는 B조(홀수면 A조가 1명 많음)
// keep: 이미 정해진 조. 있으면 그대로 두고, 새로 온 사람은 A조 맨 아래 사람보다 순위가 높을 때만 A조
export function splitAB(order, keep = {}) {
  const kept = order.filter((p) => keep[p] === 'A' || keep[p] === 'B');
  if (!kept.length) return Object.fromEntries(order.map((p, i) => [p, i < Math.ceil(order.length / 2) ? 'A' : 'B']));
  const lastA = Math.max(-1, ...kept.filter((p) => keep[p] === 'A').map((p) => order.indexOf(p)));
  return Object.fromEntries(order.map((p, i) => [p, kept.includes(p) ? keep[p] : i < lastA ? 'A' : 'B']));
}

// date 당일 시작 시점의 회원 레벨. 그 전 레벨별 모임의 승급·강등을 차례로 반영
export function memberLevels(members, sessions, date, fallback = {}) {
  const levels = {};
  const byId = new Map(members.map((m) => [m.id, m]));
  members.forEach((m) => { levels[m.id] = m.levelBase || fallback[m.id] || 'B'; });
  const years = Object.fromEntries(members.filter((m) => m.birthYear).map((m) => [m.id, m.birthYear]));
  const past = sessions.filter((s) => hasGroups(s.mode) && s.date < date).sort((a, b) => a.date.localeCompare(b.date));
  for (const s of past) {
    const levelOf = s.mode === 'ab' ? { ...(s.grades || {}) } : { ...levels };
    if (s.mode !== 'ab') s.attendees.forEach((a) => { if (!a.memberId) levelOf[a.pid] = a.guestGrade || 'B'; });
    const moves = finalMoves(s, levelOf, years);
    const apply = (pid, fn) => {
      const m = byId.get(pid);
      if (!m || (m.levelBaseDate && m.levelBaseDate >= s.date)) return;
      levels[pid] = fn(levels[pid]);
    };
    for (const L of LEVELS) { if (moves[L].up) apply(moves[L].up, up); if (moves[L].down) apply(moves[L].down, down); }
  }
  return levels;
}
