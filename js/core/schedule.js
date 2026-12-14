// 로테이션 복식 자동 대진
import { makeRng } from './rng.js';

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
  if (fixedGroup) { groups.push({ four: [...fixedGroup], fixed: true, mixed: false }); pool = pool.filter((p) => !fixedGroup.includes(p)); }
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

function attempt(input, seed) {
  const { players, times, courts, mixed, keepRounds = [], topGroup = null, topRound = -1 } = input;
  const rng = makeRng(seed);
  const ctx = { pts: {}, grade: {}, gender: {}, partner: new Map(), opp: new Map() };
  for (const p of players) { ctx.pts[p.pid] = GRADE_POINTS[p.grade] || 2; ctx.grade[p.pid] = p.grade; ctx.gender[p.pid] = p.gender; }
  const keep = new Map(keepRounds.map((r) => [r.index, r]));
  const games = {}, expected = {};
  players.forEach((p) => { games[p.pid] = 0; expected[p.pid] = 0; });
  const rounds = [];
  let cost = 0;
  const info = [];

  times.forEach((time, ri) => {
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
    const k = Math.min(courts, Math.floor(avail.length / 4));
    avail.forEach((p) => { expected[p] += (4 * k) / Math.max(avail.length, 1); });
    const prio = (p) => games[p] - expected[p] + rng() * 0.01;
    const order = (list) => list.map((p) => [prio(p), p]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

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
    const round = {
      index: ri, time, locked: false,
      matches: matches.map((m, i) => ({ court: i + 1, a: m.a, b: m.b, score: null })),
      rest: players.map((p) => p.pid).filter((p) => !chosen.includes(p)),
    };
    for (const m of round.matches) cost += matchCost(m.a, m.b, ctx);
    recordRound(round, ctx, games);
    rounds.push(round);
    info.push({ k, mixedCourts, wantMixed });
  });

  let fair = 0;
  for (const p of players) { const d = games[p.pid] - expected[p.pid]; fair += d * d; }
  cost += 1e6 * fair;
  return { rounds, cost, info, ctx };
}

function warningsFor(best, input) {
  const w = [];
  const { courts, players, times } = input;
  best.rounds.forEach((r, ri) => {
    if (input.keepRounds?.some((k) => k.index === ri)) return;
    const availN = players.filter((p) => p.avail[ri]).length;
    if (r.matches.length === 0) w.push({ code: 'EMPTY_ROUND', round: ri, message: `${ri + 1}라운드(${times[ri]})는 인원이 4명보다 적어 경기가 없어요` });
    else if (r.matches.length < courts) w.push({ code: 'SHORT_ROUND', round: ri, message: `${ri + 1}라운드(${times[ri]})는 ${availN}명이라 ${r.matches.length}면만 써요` });
    const inf = best.info[ri];
    if (input.mixed && inf.wantMixed > inf.mixedCourts) {
      w.push({ code: 'GENDER_IMBALANCE', round: ri, message: `${ri + 1}라운드: 혼복 ${inf.mixedCourts}면, 섞은 코트 ${r.matches.length - inf.mixedCourts}면` });
    }
  });
  let rep = 0;
  for (const n of best.ctx.partner.values()) if (n > 1) rep += n - 1;
  if (rep > 0) w.push({ code: 'PARTNER_REPEAT', message: `같은 파트너가 ${rep}번 반복돼요(인원에 비해 라운드가 많아요)` });
  return w;
}

export function generateSchedule(input) {
  // 라운드 수에 따라 시도 횟수를 조절해 태블릿에서도 1초 안에 끝나게 한다
  const attempts = input.attempts ?? Math.max(15, Math.round(360 / Math.max(input.times.length, 1)));
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const r = attempt(input, (input.seed >>> 0) + i * 7919);
    if (!best || r.cost < best.cost) best = r;
  }
  return { rounds: best.rounds, warnings: warningsFor(best, input) };
}
