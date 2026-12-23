// 로테이션 복식 자동 대진
import { makeRng } from './rng.js';
import { hasGroups } from './levels.js';

export const GRADE_POINTS = { A: 3, B: 2, C: 1 };

const pairKey = (x, y) => (x < y ? x + '|' + y : y + '|' + x);
const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);

// 매치 하나의 비용(작을수록 좋음). ctx: { pts, partner, opp }
function matchCost(a, b, ctx) {
  const sa = ctx.pts[a[0]] + ctx.pts[a[1]];
  const sb = ctx.pts[b[0]] + ctx.pts[b[1]];
  let c = 100 * Math.abs(sa - sb);
  if (isAC(a, ctx) && isAC(b, ctx)) c += 1000;
  c += 10 * ((ctx.partner.get(pairKey(a[0], a[1])) || 0) + (ctx.partner.get(pairKey(b[0], b[1])) || 0));
  for (const x of a) for (const y of b) { const n = ctx.opp.get(pairKey(x, y)) || 0; c += n * n + n; }
  return c;
}
function isAC(team, ctx) {
  const g = [ctx.grade[team[0]], ctx.grade[team[1]]].sort().join('');
  return g === 'AC';
}

// 네 명으로 만들 수 있는 세 가지 짝 중 가장 좋은 것
function bestPairing(four, ctx, mixedCourt) {
  const [p, q, r, s] = four;
  const options = [[[p, q], [r, s]], [[p, r], [q, s]], [[p, s], [q, r]]];
  let best = null, bestCost = Infinity;
  for (const [a, b] of options) {
    if (mixedCourt && !(isMixedTeam(a, ctx) && isMixedTeam(b, ctx))) continue;
    const c = matchCost(a, b, ctx);
    if (c < bestCost) { bestCost = c; best = { a, b }; }
  }
  return best ? { ...best, cost: bestCost } : { a: [p, q], b: [r, s], cost: Infinity };
}
const isMixedTeam = (t, ctx) => ctx.gender[t[0]] !== ctx.gender[t[1]];

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// 선택된 4k명을 k개 코트로 나눔. mixedCourts개 코트는 남2·여2로 구성
function arrangeRound(chosen, k, mixedCourts, ctx, rng, fixedGroup) {
  const groups = [];
  let pool = [...chosen];
  if (fixedGroup) { const nm = fixedGroup.filter((p) => ctx.gender[p] === 'M').length; groups.push({ four: [...fixedGroup], fixed: true, mixed: ctx.mixedMode && nm === 2 }); pool = pool.filter((p) => !fixedGroup.includes(p)); }
  const men = shuffle(pool.filter((p) => ctx.gender[p] === 'M'), rng);
  const women = shuffle(pool.filter((p) => ctx.gender[p] !== 'M'), rng);
  const startMixed = groups.length;
  for (let i = 0; i < mixedCourts && groups.length < k; i++) groups.push({ four: [men.pop(), men.pop(), women.pop(), women.pop()], fixed: false, mixed: true });
  const rest = shuffle([...men, ...women], rng);
  while (groups.length < k) groups.push({ four: rest.splice(0, 4), fixed: false, mixed: false });

  const evalG = (g) => bestPairing(g.four, ctx, g.mixed);
  let res = groups.map(evalG);
  const movable = groups.map((g, i) => (g.fixed ? -1 : i)).filter((i) => i >= 0);
  const iters = movable.length > 1 ? 60 * movable.length : 0;
  for (let t = 0; t < iters; t++) {
    const gi = movable[Math.floor(rng() * movable.length)];
    const gj = movable[Math.floor(rng() * movable.length)];
    if (gi === gj) continue;
    const xi = Math.floor(rng() * 4), xj = Math.floor(rng() * 4);
    const A = groups[gi], B = groups[gj];
    const pa = A.four[xi], pb = B.four[xj];
    if ((A.mixed || B.mixed) && ctx.gender[pa] !== ctx.gender[pb]) continue;
    A.four[xi] = pb; B.four[xj] = pa;
    const ra = evalG(A), rb = evalG(B);
    if (ra.cost + rb.cost <= res[gi].cost + res[gj].cost) { res[gi] = ra; res[gj] = rb; }
    else { A.four[xi] = pa; B.four[xj] = pb; }
  }
  void startMixed;
  return res.map(({ a, b }) => ({ a, b }));
}

// 청백전: 청 2명 vs 백 2명. 같은 팀끼리만 자리를 바꿔 가며 비용을 줄인다
function arrangeTeam(blue, white, k, ctx, rng) {
  const groups = Array.from({ length: k }, (_, i) => ({ b: [blue[2 * i], blue[2 * i + 1]], w: [white[2 * i], white[2 * i + 1]] }));
  const cost = (g) => matchCost(g.b, g.w, ctx);
  let res = groups.map(cost);
  for (let t = 0; t < (k > 1 ? 60 * k : 0); t++) {
    const gi = Math.floor(rng() * k), gj = Math.floor(rng() * k);
    if (gi === gj) continue;
    const side = rng() < 0.5 ? 'b' : 'w';
    const xi = Math.floor(rng() * 2), xj = Math.floor(rng() * 2);
    const A = groups[gi][side], B = groups[gj][side];
    [A[xi], B[xj]] = [B[xj], A[xi]];
    const ca = cost(groups[gi]), cb = cost(groups[gj]);
    if (ca + cb <= res[gi] + res[gj]) { res[gi] = ca; res[gj] = cb; }
    else [A[xi], B[xj]] = [B[xj], A[xi]];
  }
  return groups.map((g) => ({ a: g.b, b: g.w }));
}

function recordRound(round, ctx, games) {
  for (const m of round.matches) {
    const ps = [...m.a, ...m.b];
    if (ps.some((p) => !p)) continue;
    ps.forEach((p) => { games[p] = (games[p] || 0) + 1; });
    bump(ctx.partner, pairKey(m.a[0], m.a[1]));
    bump(ctx.partner, pairKey(m.b[0], m.b[1]));
    for (const x of m.a) for (const y of m.b) bump(ctx.opp, pairKey(x, y));
  }
}

// offCourts: 라운드 번호 → 못 쓰는 코트 번호들, held: 라운드 번호 → 수기로 넣은 경기들(그대로 두고 나머지 코트만 짠다)
function openCourts({ courts, offCourts = {}, held = {} }, ri) {
  return Array.from({ length: courts }, (_, i) => i + 1).filter((c) => !(offCourts[ri] || []).includes(c) && !(held[ri] || []).some((m) => m.court === c));
}
const heldPeople = (input, ri) => (input.held?.[ri] || []).flatMap((m) => [...m.a, ...m.b]).filter(Boolean);

function attempt(input, seed) {
  const { players, times, keepRounds = [], topGroup = null, topRound = -1 } = input;
  const mode = input.mode || 'rotation';
  const mixed = mode === 'rotation' && input.mixed;
  const rng = makeRng(seed);
  const ctx = { pts: {}, grade: {}, gender: {}, side: {}, partner: new Map(), opp: new Map(), mixedMode: !!mixed };
  for (const p of players) { ctx.pts[p.pid] = GRADE_POINTS[p.grade] || 2; ctx.grade[p.pid] = p.grade || 'B'; ctx.gender[p.pid] = p.gender; ctx.side[p.pid] = p.side; }
  const keep = new Map(keepRounds.map((r) => [r.index, r]));
  const games = {}, expected = {};
  players.forEach((p) => { games[p.pid] = 0; expected[p.pid] = 0; });
  const rounds = [];
  let cost = 0;
  const info = [];

  times.forEach((time, ri) => {
    // 이 라운드에 쓸 수 있는 코트. 아래에서는 1번부터 센 자리로 짜고, 넣을 때 실제 코트 번호로 바꾼다
    const open = openCourts(input, ri), courts = open.length;
    const avail = players.filter((p) => p.avail[ri]).map((p) => p.pid);
    if (keep.has(ri)) {
      const kr = keep.get(ri);
      const playing = kr.matches.flatMap((m) => [...m.a, ...m.b]).filter(Boolean);
      avail.forEach((p) => { expected[p] += playing.length / Math.max(avail.length, 1); });
      recordRound(kr, ctx, games);
      rounds.push(kr);
      info.push({ k: kr.matches.length, mixedCourts: 0, wantMixed: 0 });
      return;
    }
    // 수기 코트에 있는 사람은 다른 코트에 넣지 않고, 친 것으로 세어 경기 수를 고르게 맞춘다
    const heldMatches = input.held?.[ri] || [], sitting = heldPeople(input, ri);
    for (const p of sitting) { const i = avail.indexOf(p); if (i >= 0) avail.splice(i, 1); }
    const share = (list, slots, test) => {
      const all = [...list, ...sitting.filter(test)];
      all.forEach((p) => { expected[p] += (slots + all.length - list.length) / all.length; });
    };
    const prio = (p) => games[p] - expected[p] + rng() * 0.01;
    const order = (list) => list.map((p) => [prio(p), p]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    const pushRound = (matches, chosen, extra = {}) => {
      const round = {
        index: ri, time, locked: false,
        matches: matches.map((m, i) => ({ court: open[(m.court ?? i + 1) - 1], a: m.a, b: m.b, score: null, ...(m.group ? { group: m.group } : {}) })),
        rest: players.map((p) => p.pid).filter((p) => !chosen.includes(p) && !sitting.includes(p)),
      };
      for (const m of round.matches) cost += matchCost(m.a, m.b, ctx);
      if (heldMatches.length) {
        round.matches = [...round.matches, ...heldMatches].sort((x, y) => x.court - y.court);
        for (const m of heldMatches) { const ps = [...m.a, ...m.b]; if (ps.some((p) => !p)) ps.filter(Boolean).forEach((p) => { games[p]++; }); }
      }
      recordRound(round, ctx, games);
      rounds.push(round);
      info.push({ k: round.matches.length, mixedCourts: 0, wantMixed: 0, ...extra });
    };

    if (mode === 'team') {
      const blue = avail.filter((p) => ctx.side[p] === 'blue'), white = avail.filter((p) => ctx.side[p] === 'white');
      const kt = Math.min(courts, Math.floor(blue.length / 2), Math.floor(white.length / 2));
      share(blue, 2 * kt, (p) => ctx.side[p] === 'blue');
      share(white, 2 * kt, (p) => ctx.side[p] === 'white');
      const cb = order(blue).slice(0, 2 * kt), cw = order(white).slice(0, 2 * kt);
      pushRound(kt > 0 ? arrangeTeam(cb, cw, kt, ctx, rng) : [], [...cb, ...cw]);
      return;
    }
    if (hasGroups(mode)) {
      const GS = mode === 'ab' ? ['A', 'B'] : ['A', 'B', 'C'];
      const byLevel = { A: [], B: [], C: [] };
      avail.forEach((p) => (byLevel[ctx.grade[p]] || byLevel.B).push(p));
      const cnt = { A: 0, B: 0, C: 0 };
      const played = (g) => byLevel[g].reduce((n, p) => n + games[p], 0);
      // 코트가 조 수 이상이면 먼저 1코트 A조, 2코트 B조, (ABC전은) 3코트 C조. 모자라면(ABC전 2면) A조부터 넣는다
      // 4명이 안 되는 조의 코트와 남는 코트는 비우지 않고, 더 칠 수 있는 조가 고르게 쓴다
      const fixed = courts >= GS.length;
      if (fixed) GS.forEach((g) => { if (byLevel[g].length >= 4) cnt[g] = 1; });
      else if (courts >= 2 && byLevel.A.length >= 4) cnt.A = 1;
      const base = { ...cnt };
      const extraCourts = Array.from({ length: courts }, (_, i) => i + 1).filter((c) => !base[' ABC'[c]]);
      for (let t = cnt.A + cnt.B + cnt.C; t < courts; t++) {
        const cand = GS.filter((g) => byLevel[g].length >= 4 * (cnt[g] + 1));
        if (!cand.length) break;
        cand.sort((x, y) => (played(x) + 4 * cnt[x]) / byLevel[x].length - (played(y) + 4 * cnt[y]) / byLevel[y].length);
        cnt[cand[0]]++;
      }
      const matches = [], chosen = [];
      for (const g of GS) {
        share(byLevel[g], 4 * cnt[g], (p) => ctx.grade[p] === g);
        if (!cnt[g]) continue;
        const cg = order(byLevel[g]).slice(0, 4 * cnt[g]);
        chosen.push(...cg);
        arrangeRound(cg, cnt[g], 0, ctx, rng, null).forEach((m, j) => matches.push({ ...m, group: g, ...(fixed ? { court: j === 0 ? ' ABC'.indexOf(g) : extraCourts.shift() } : {}) }));
      }
      matches.sort((x, y) => (x.court ?? 0) - (y.court ?? 0));
      pushRound(matches, chosen, { small: GS.filter((g) => byLevel[g].length > 0 && byLevel[g].length < 4) });
      return;
    }

    const k = Math.min(courts, Math.floor(avail.length / 4));
    share(avail, 4 * k, () => true);

    let chosen = [];
    let fixedGroup = null;
    if (ri === topRound && topGroup && k > 0) { fixedGroup = topGroup; chosen.push(...topGroup); }
    let mixedCourts = 0, wantMixed = 0;
    if (mixed && k > 0) {
      const restAvail = avail.filter((p) => !chosen.includes(p));
      const men = order(restAvail.filter((p) => ctx.gender[p] === 'M'));
      const women = order(restAvail.filter((p) => ctx.gender[p] !== 'M'));
      const slots = k - (fixedGroup ? 1 : 0);
      wantMixed = slots;
      mixedCourts = Math.min(slots, Math.floor(men.length / 2), Math.floor(women.length / 2));
      chosen.push(...men.slice(0, 2 * mixedCourts), ...women.slice(0, 2 * mixedCourts));
    }
    const others = order(avail.filter((p) => !chosen.includes(p)));
    chosen.push(...others.slice(0, 4 * k - chosen.length));

    const matches = k > 0 ? arrangeRound(chosen, k, mixedCourts, ctx, rng, fixedGroup) : [];
    pushRound(matches, chosen, { mixedCourts, wantMixed });
  });

  let fair = 0;
  for (const p of players) { const d = games[p.pid] - expected[p.pid]; fair += d * d; }
  cost += 1e6 * fair;
  return { rounds, cost, info, ctx };
}

function warningsFor(best, input) {
  const w = [];
  const { players, times } = input;
  best.rounds.forEach((r, ri) => {
    if (input.keepRounds?.some((k) => k.index === ri)) return;
    const courts = openCourts(input, ri).length;
    if (!courts) return; // 코트를 모두 취소했거나 수기로 정한 라운드
    const made = r.matches.length - (input.held?.[ri] || []).length;
    const availN = players.filter((p) => p.avail[ri]).length - heldPeople(input, ri).length;
    if (r.matches.length === 0) w.push({ code: 'EMPTY_ROUND', round: ri, message: `${ri + 1}라운드(${times[ri]})는 인원이 4명보다 적어 경기가 없어요` });
    else if (made < courts) w.push({ code: 'SHORT_ROUND', round: ri, message: `${ri + 1}라운드(${times[ri]})는 ${availN}명이라 ${made}면만 써요` });
    const inf = best.info[ri];
    if (input.mixed && inf.wantMixed > inf.mixedCourts) {
      w.push({ code: 'GENDER_IMBALANCE', round: ri, message: `${ri + 1}라운드: 혼복 ${inf.mixedCourts}면, 섞은 코트 ${r.matches.length - inf.mixedCourts}면` });
    }
  });
  if (hasGroups(input.mode)) {
    for (const g of ['A', 'B', 'C']) {
      const rs = best.info.map((inf, ri) => (inf.small?.includes(g) ? ri + 1 : 0)).filter(Boolean);
      if (rs.length) w.push({ code: 'LEVEL_TOO_SMALL', message: `${g}조는 4명이 안 돼 경기가 없는 라운드가 있어요 (${rs.join('·')}라운드)` });
    }
  }
  let rep = 0;
  for (const n of best.ctx.partner.values()) if (n > 1) rep += n - 1;
  if (rep > 0) w.push({ code: 'PARTNER_REPEAT', message: `같은 파트너가 ${rep}번 반복돼요(인원에 비해 라운드가 많아요)` });
  return w;
}

const GRADE_ORDER = { A: 0, B: 1, C: 2 };

// 상급자 4명: 등급 높은 순(A → B), 같은 등급은 순위 순서. A+B가 4명 미만이면 null
// 혼복이면 남 상위 2명 + 여 상위 2명으로 혼복 경기를 만든다(안 되면 일반 방식)
export function topFour(players, rankOrder, mixed = false) {
  const idx = (pid) => { const i = rankOrder.indexOf(pid); return i < 0 ? 1e9 : i; };
  const cand = players.filter((p) => p.grade === 'A' || p.grade === 'B')
    .sort((x, y) => GRADE_ORDER[x.grade] - GRADE_ORDER[y.grade] || idx(x.pid) - idx(y.pid));
  if (mixed) {
    const men = cand.filter((p) => p.gender === 'M'), women = cand.filter((p) => p.gender !== 'M');
    if (men.length >= 2 && women.length >= 2) return [men[0], men[1], women[0], women[1]].map((p) => p.pid);
  }
  return cand.length < 4 ? null : cand.slice(0, 4).map((p) => p.pid);
}

const sameSet = (x, y) => x.length === y.length && x.every((v) => y.includes(v));

export function generateSchedule(input) {
  input = { ...input };
  const rotation = !input.mode || input.mode === 'rotation';
  if (!rotation) input.rankOrder = null; // 상급자 경기는 일반 로테이션에서만
  const four = input.rankOrder ? topFour(input.players, input.rankOrder, input.mixed) : null;
  const keepIdx = new Set((input.keepRounds || []).map((r) => r.index));
  const topWarn = [];
  if (input.rankOrder) {
    const already = four && (input.keepRounds || []).some((r) => r.matches.some((m) => sameSet([...m.a, ...m.b], four)));
    if (!four) topWarn.push({ code: 'TOP_GAME_IMPOSSIBLE', message: '상급자 4명이 모이지 않아 상급자 경기를 넣지 못했어요' });
    else if (!already) {
      const byPid = new Map(input.players.map((p) => [p.pid, p]));
      const ri = input.times.findIndex((_, i) => !keepIdx.has(i) && openCourts(input, i).length && four.every((pid) => byPid.get(pid).avail[i] && !heldPeople(input, i).includes(pid)));
      if (ri < 0) topWarn.push({ code: 'TOP_GAME_IMPOSSIBLE', message: '상급자 4명이 함께 있는 라운드가 없어 상급자 경기를 넣지 못했어요' });
      else { input.topGroup = four; input.topRound = ri; }
    }
  }
  // 라운드 수에 따라 시도 횟수를 조절해 태블릿에서도 1초 안에 끝나게 한다
  const attempts = input.attempts ?? Math.max(15, Math.round(360 / Math.max(input.times.length, 1)));
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const r = attempt(input, (input.seed >>> 0) + i * 7919);
    if (!best || r.cost < best.cost) best = r;
  }
  return { rounds: best.rounds, warnings: [...topWarn, ...warningsFor(best, input)] };
}

// 점수가 있거나 손본(locked) 라운드는 그대로 두고 나머지만 다시 짠다
// opts.keepThrough: 이 번호까지의 라운드(이미 치렀거나 치르는 중)는 그대로 둔다
export function regenerate(session, players, rankOrder, seed, opts = {}) {
  const times = session.rounds.map((r) => r.time);
  const ids = players.map((p) => p.pid);
  const through = opts.keepThrough ?? -1;
  const keepRounds = session.rounds
    .filter((r, i) => r.locked || r.matches.some((m) => m.score || m.started) || (i <= through && r.matches.length))
    .map((r) => {
      const playing = r.matches.flatMap((m) => [...m.a, ...m.b]);
      return { ...r, rest: ids.filter((p) => !playing.includes(p)) };
    });
  const offCourts = Object.fromEntries(session.rounds.map((r, i) => [i, r.off || []]));
  // 수기 코트: 빠진 사람 자리만 비우고 그대로 둔다
  const byPid = new Map(players.map((p) => [p.pid, p]));
  const held = Object.fromEntries(session.rounds.map((r, i) => {
    const seat = (p) => (p && byPid.get(p)?.avail[i] ? p : null);
    return [i, r.matches.filter((m) => (r.manual || []).includes(m.court) && m.court <= session.courts).map((m) => ({ ...m, a: m.a.map(seat), b: m.b.map(seat) }))];
  }));
  return generateSchedule({ players, times, courts: session.courts, offCourts, held, mixed: session.mixed, mode: session.mode || 'rotation', keepRounds, rankOrder, seed });
}

// 수동으로 짠 라운드 검사. 등급 문자는 라벨에 드러내지 않는다
export function checkRound(round, ctx) {
  const issues = [];
  const seen = new Set();
  const pts = (pid) => GRADE_POINTS[ctx.grades[pid]] || 2;
  const pairsBefore = new Set();
  for (const r of ctx.earlierRounds || []) for (const m of r.matches) for (const t of [m.a, m.b]) if (t[0] && t[1]) pairsBefore.add(pairKey(t[0], t[1]));
  for (const m of round.matches) {
    for (const pid of [...m.a, ...m.b]) {
      if (!pid) continue;
      if (seen.has(pid)) issues.push({ court: m.court, code: 'DUPLICATE', block: true, label: '같은 사람이 두 번 들어감' });
      seen.add(pid);
      if (!ctx.avail[pid]) issues.push({ court: m.court, code: 'NOT_ATTENDING', block: true, label: '참가자 명단에 없는 사람' });
      else if (ctx.avail[pid][round.index] === false) issues.push({ court: m.court, code: 'UNAVAILABLE', block: true, label: '이 시간에 없는 사람' });
    }
    const full = (t) => t[0] && t[1];
    if (!full(m.a) || !full(m.b)) continue;
    const gctx = { grade: ctx.grades };
    if (Math.abs(pts(m.a[0]) + pts(m.a[1]) - pts(m.b[0]) - pts(m.b[1])) >= 2) issues.push({ court: m.court, code: 'SKILL_GAP', block: false, label: '실력 차 큼' });
    if (isAC(m.a, gctx) && isAC(m.b, gctx)) issues.push({ court: m.court, code: 'AC_VS_AC', block: false, label: '실력 조합 주의' });
    if (ctx.mixed && [m.a, m.b].some((t) => ctx.genders[t[0]] === ctx.genders[t[1]])) issues.push({ court: m.court, code: 'MIXED_VIOLATION', block: false, label: '혼복 조건 아님' });
    if (ctx.mode === 'team') {
      const sd = (p) => ctx.sides?.[p];
      if (sd(m.a[0]) !== sd(m.a[1]) || sd(m.b[0]) !== sd(m.b[1]) || sd(m.a[0]) === sd(m.b[0])) issues.push({ court: m.court, code: 'TEAM_MIX', block: false, label: '청백 섞임' });
    }
    if (hasGroups(ctx.mode) && new Set([...m.a, ...m.b].map((p) => ctx.grades[p] || 'B')).size > 1) issues.push({ court: m.court, code: 'LEVEL_MIX', block: false, label: '다른 조와 섞임' });
    if ([m.a, m.b].some((t) => pairsBefore.has(pairKey(t[0], t[1])))) issues.push({ court: m.court, code: 'PARTNER_REPEAT', block: false, label: '같은 파트너 반복' });
  }
  return issues;
}

// 청백전 팀 자동 나누기: 실력 높은 순서로 청·백·백·청… 지그재그로 나눠 균형을 맞춘다
export function splitTeams(players, rankOrder = []) {
  const idx = (pid) => { const i = rankOrder.indexOf(pid); return i < 0 ? 1e9 : i; };
  const sorted = [...players].sort((x, y) => (GRADE_POINTS[y.grade] || 2) - (GRADE_POINTS[x.grade] || 2) || idx(x.pid) - idx(y.pid));
  const out = {};
  sorted.forEach((p, i) => { out[p.pid] = (i % 4 === 0 || i % 4 === 3) ? 'blue' : 'white'; });
  return out;
}

// 청백전 점수판: 이긴 경기 수와 딴 게임 수
export function teamScore(rounds, sides) {
  const t = { blue: { wins: 0, games: 0 }, white: { wins: 0, games: 0 } };
  for (const r of rounds) for (const m of r.matches) {
    if (!m.score) continue;
    const sa = sides[m.a[0]], sb = sides[m.b[0]];
    if (!t[sa] || !t[sb] || sa === sb) continue;
    t[sa].games += m.score.a; t[sb].games += m.score.b;
    if (m.score.a > m.score.b) t[sa].wins++; else if (m.score.b > m.score.a) t[sb].wins++;
  }
  return t;
}
