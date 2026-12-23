// 모임 데이터 조작 (화면과 분리해 테스트 가능하게)
export const DEFAULT_CELLS = 25;
const isKept = (r) => r.locked || r.matches.some((m) => m.score || m.started);

export function newSession(date, sessions) {
  let id = 's_' + date, n = 2;
  while (sessions.some((s) => s.id === id)) id = `s_${date}_${n++}`;
  return { id, date, courts: 3, start: '13:00', end: '16:00', slotMin: 30, mixed: false, attendees: [], grades: {}, rounds: [], warnings: [], cellCount: DEFAULT_CELLS };
}

// 고른 모임 → 새 모임 초안 → 다가오는 토요일 모임 → 새 초안 순서
export function pickCurrentSession(state, target) {
  let s = state.sessions.find((x) => x.id === state.sessionId);
  if (!s && state.draft && state.draft.id === state.sessionId) s = state.draft;
  if (!s) {
    s = state.sessions.find((x) => x.date === target) || (state.draft?.date === target ? state.draft : null);
    if (!s) s = state.draft = newSession(target, state.sessions);
    state.sessionId = s.id;
  }
  return s;
}

// 한 자리에 사람을 넣거나(쉬는 사람), 다른 코트 사람과 맞바꾸거나, 비운다. 원본은 건드리지 않는다
export function applySlotPick(round, court, team, i, pick) {
  const r = JSON.parse(JSON.stringify(round));
  const m = r.matches.find((x) => x.court === court);
  const current = m[team][i];
  let touchedScored = false;
  if (pick === '__clear' || pick == null) m[team][i] = null;
  else {
    let w = null;
    r.matches.forEach((mm) => ['a', 'b'].forEach((t) => mm[t].forEach((p, j) => { if (p === pick) w = { mm, t, j }; })));
    if (w) { w.mm[w.t][w.j] = current; touchedScored = w.mm !== m && !!w.mm.score; }
    m[team][i] = pick;
  }
  r.locked = true;
  return { round: r, touchedScored };
}

// 시각이 바뀌면 라운드를 시각 기준으로 옮긴다. 고정 라운드의 시각이 없어지면 거부
export function remapRounds(rounds, newTimes) {
  const lost = rounds.filter((r) => isKept(r) && !newTimes.includes(r.time));
  if (lost.length) return { error: '점수가 있거나 손본 라운드의 시간이 없어지게 돼서 바꿀 수 없어요' };
  return { rounds: newTimes.map((t, i) => {
    const old = rounds.find((r) => r.time === t);
    return old ? { ...old, index: i } : { index: i, time: t, locked: false, matches: [], rest: [] };
  }) };
}

// 늦참·조퇴 시각 넣기. 늦참이 조퇴보다 늦으면 아무것도 바꾸지 않는다
export function setAttendeeTime(a, kind, t) {
  const next = { arrive: a.arrive, leave: a.leave, [kind]: t };
  if (next.arrive && next.leave && next.arrive >= next.leave) return { error: '늦참 시각이 조퇴 시각보다 늦어요' };
  a[kind] = t;
  return {};
}
// 라운드별 자동제외: 그 라운드에는 자동 대진에서 빠진다
export function applyExclusions(players, rounds) {
  return players.map((p) => ({ ...p, avail: p.avail.map((ok, i) => ok && !(rounds[i]?.excluded || []).includes(p.pid)) }));
}

// ── 대진취소 · 코트취소 ──
// round.cancelled: 빼 둔 경기(되살릴 때 씀), round.off: 이 라운드에 못 쓰는 코트 번호
const people = (m) => [...m.a, ...m.b].filter(Boolean);
const busy = (m) => !!(m.score || m.started);

// round.manual: 수기로 정하는 코트 번호. 다시 섞어도 그대로 두고 나머지 코트만 짠다
export function setManual(round, court, on) {
  const rest = (round.manual || []).filter((c) => c !== court);
  if (on || round.manual) round.manual = on ? [...rest, court].sort() : rest;
}

// 수기입력 시작: 코트를 빈칸으로 만든다. 시작했거나 점수가 있으면 하지 않는다
export function startManual(round, court) {
  let m = round.matches.find((x) => x.court === court);
  if (m && busy(m)) return false;
  if (!m) { // 자동으로 못 채워 비어 있던 코트
    m = { court, score: null };
    round.matches = [...round.matches, m].sort((x, y) => x.court - y.court);
  }
  Object.assign(m, { a: [null, null], b: [null, null] });
  delete m.group;
  setManual(round, court, true);
  return true;
}

// 수기 코트 자리에 넣기. 다른 코트에 있던 사람이면 그 자리를 비우고 true(그 라운드의 나머지를 다시 짜야 함)
export function seatManual(round, court, team, i, pick) {
  let moved = false;
  for (const m of round.matches) for (const t of ['a', 'b']) m[t].forEach((p, j) => { if (p && p === pick) { m[t][j] = null; if (m.court !== court && !(round.manual || []).includes(m.court)) moved = true; } });
  round.matches.find((m) => m.court === court)[team][i] = pick === '__clear' ? null : pick;
  return moved;
}

function stash(round, court) {
  const m = round.matches.find((x) => x.court === court);
  if (!m) return;
  setManual(round, court, false);
  round.matches = round.matches.filter((x) => x !== m);
  round.cancelled = [...(round.cancelled || []).filter((x) => x.court !== court), m];
}

// 빼 둔 경기를 돌려놓는다. 그사이 다른 코트에 들어갔거나 참가자에서 빠진 사람 자리는 비워 둔다
function unstash(round, court, pids) {
  if (round.matches.some((m) => m.court === court)) return;
  const old = (round.cancelled || []).find((x) => x.court === court) || { court, a: [null, null], b: [null, null], score: null };
  const playing = new Set(round.matches.flatMap(people));
  const seat = (p) => (p && pids.includes(p) && !playing.has(p) ? p : null);
  round.cancelled = (round.cancelled || []).filter((x) => x.court !== court);
  round.matches = [...round.matches, { ...old, a: old.a.map(seat), b: old.b.map(seat) }].sort((x, y) => x.court - y.court);
}

// 이 경기만 취소: 다른 경기는 그대로 두고, 다시 섞어도 유지되게 손본 라운드로 표시한다
export function cancelMatch(round, court) {
  const m = round.matches.find((x) => x.court === court);
  if (!m || busy(m)) return false;
  stash(round, court);
  round.locked = true;
  return true;
}
export function restoreMatch(round, court, pids) { unstash(round, court, pids); round.locked = true; }

// 코트취소/되살리기: 이 라운드에서만 코트를 빼거나 돌려놓는다. 시작했거나 점수가 있는 코트는 그대로 둔다
// 고정된 라운드는 그 경기만 빼고 넣는다. true를 돌려주면 나머지 라운드를 다시 짜야 한다
export function setCourtOff(rounds, court, ri, off, pids) {
  const r = rounds[ri];
  if (off && r.matches.some((m) => m.court === court && busy(m))) return false;
  const isBlank = (r) => !r.matches.some((m) => people(m).length) && r.matches.length > 0;
  const redraw = rounds.some((r, i) => i >= ri && !isKept(r) && !isBlank(r));
  if (off === (r.off || []).includes(court)) return false;
  r.off = off ? [...(r.off || []), court].sort() : r.off.filter((c) => c !== court);
  if (off) setManual(r, court, false);
  if (isKept(r) || !redraw) { if (off) stash(r, court); else unstash(r, court, pids); }
  return redraw;
}

// 다시 짠 라운드에 자동제외 명단과 못 쓰는 코트를 같은 시각끼리 옮겨 준다
export function carryExclusions(oldRounds, newRounds) {
  return newRounds.map((r) => {
    const old = oldRounds.find((o) => o.time === r.time);
    return { ...r, ...(old?.excluded?.length ? { excluded: [...old.excluded] } : {}), ...(old?.off?.length ? { off: [...old.off] } : {}), ...(old?.manual?.length ? { manual: [...old.manual] } : {}) };
  });
}

export function toggleExclusion(round, pid) {
  const list = round.excluded || [];
  round.excluded = list.includes(pid) ? list.filter((x) => x !== pid) : [...list, pid];
}
// 청백전: 청팀은 늘 왼쪽(a), 백팀은 오른쪽(b). 거꾸로면 이름과 점수를 함께 바꾼다
export function orientTeams(session) {
  if (session.mode !== 'team') return session;
  const side = new Map(session.attendees.map((a) => [a.pid, a.team]));
  const sideOf = (t) => side.get(t.find(Boolean));
  for (const r of session.rounds) for (const m of r.matches) {
    if (sideOf(m.a) === 'blue' || sideOf(m.b) === 'white') continue;
    if (sideOf(m.a) === 'white' || sideOf(m.b) === 'blue') {
      [m.a, m.b] = [m.b, m.a];
      if (m.score) m.score = { a: m.score.b, b: m.score.a };
    }
  }
  return session;
}
