// 모임 데이터 조작 (화면과 분리해 테스트 가능하게)
export const DEFAULT_CELLS = 25;
const isKept = (r) => r.locked || r.matches.some((m) => m.score);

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
