import { test, eq, ok } from './harness.js';
import { generateSchedule, splitTeams, checkRound, teamScore, regenerate } from '../js/core/schedule.js';
import { newSession, cancelMatch, restoreMatch, setCourtOff, carryExclusions, setManual, startManual, seatManual } from '../js/core/session-ops.js';
import { splitSession, joinSession } from '../js/core/pieces.js';
import { T6, makePlayers, allMatches, gamesPerPlayer, noDuplicates } from './schedule-helpers.js';

const withSides = (ps, sides) => ps.map((p) => ({ ...p, side: sides[p.pid] }));
const teamGen = (ps, seed = 1, extra = {}) => generateSchedule({ players: ps, times: T6, courts: 3, mixed: false, keepRounds: [], rankOrder: ps.map((p) => p.pid), seed, mode: 'team', ...extra });
const levelGen = (ps, seed = 1, extra = {}) => generateSchedule({ players: ps, times: T6, courts: 3, mixed: false, keepRounds: [], rankOrder: ps.map((p) => p.pid), seed, mode: 'level', ...extra });

// 청백전 팀 나누기
test('팀 나누기: 인원 차 1 이하', () => { const ps = makePlayers(17); const s = splitTeams(ps, ps.map((p) => p.pid)); const b = Object.values(s).filter((x) => x === 'blue').length; ok(Math.abs(b - (17 - b)) <= 1); eq(Object.keys(s).length, 17); });
test('팀 나누기: 실력 합 차 2 이하', () => { const ps = makePlayers(18); const s = splitTeams(ps, ps.map((p) => p.pid)); const pt = { A: 3, B: 2, C: 1 }; let d = 0; ps.forEach((p) => { d += (s[p.pid] === 'blue' ? 1 : -1) * pt[p.grade]; }); ok(Math.abs(d) <= 2, 'diff ' + d); });

// 청백전 대진
test('청백전: 모든 경기가 같은 팀 짝 vs 다른 팀 짝', () => {
  const ps = makePlayers(16); const sides = splitTeams(ps, ps.map((p) => p.pid)); const r = teamGen(withSides(ps, sides));
  ok(allMatches(r).length > 0);
  ok(allMatches(r).every((m) => sides[m.a[0]] === sides[m.a[1]] && sides[m.b[0]] === sides[m.b[1]] && sides[m.a[0]] !== sides[m.b[0]]));
});
test('청백전: 같은 라운드 중복 없음, 경기 수 차 1 이하', () => {
  const ps = makePlayers(16); const sides = splitTeams(ps, ps.map((p) => p.pid)); const r = teamGen(withSides(ps, sides));
  ok(r.rounds.every(noDuplicates)); const g = gamesPerPlayer(r, ps); ok(Math.max(...g) - Math.min(...g) <= 1, g.join(','));
});
test('청백전: 한 팀이 2명뿐이면 한 코트만', () => {
  const ps = makePlayers(8); const sides = Object.fromEntries(ps.map((p, i) => [p.pid, i < 2 ? 'blue' : 'white'])); const r = teamGen(withSides(ps, sides));
  ok(r.rounds.every((x) => x.matches.length === 1));
});
test('청백전 점수판: 이긴 경기 수와 게임 득실', () => {
  const sides = { a: 'blue', b: 'blue', c: 'white', d: 'white' };
  const rounds = [{ matches: [{ a: ['a', 'b'], b: ['c', 'd'], score: { a: 6, b: 3 } }, { a: ['c', 'd'], b: ['a', 'b'], score: { a: 6, b: 0 } }, { a: ['a', 'b'], b: ['c', 'd'], score: { a: 6, b: 4 } }, { a: ['a', 'b'], b: ['c', 'd'], score: null }] }];
  eq(teamScore(rounds, sides), { blue: { wins: 2, games: 12 + 0 }, white: { wins: 1, games: 13 } });
});
test('checkRound: 청백 섞이면 경고', () => {
  const ctx = { grades: {}, genders: {}, mixed: false, mode: 'team', sides: { a: 'blue', b: 'white', c: 'white', d: 'blue' }, avail: { a: [true], b: [true], c: [true], d: [true] } };
  ok(checkRound({ index: 0, matches: [{ court: 1, a: ['a', 'b'], b: ['c', 'd'] }] }, ctx).some((i) => i.code === 'TEAM_MIX'));
});

// 레벨별 대진
const levels = (nA, nB, nC) => [...Array(nA)].map((_, i) => ({ pid: 'A' + i, grade: 'A' })).concat([...Array(nB)].map((_, i) => ({ pid: 'B' + i, grade: 'B' })), [...Array(nC)].map((_, i) => ({ pid: 'C' + i, grade: 'C' }))).map((p) => ({ ...p, gender: 'M', avail: T6.map(() => true) }));
test('레벨별: 한 코트 네 명은 같은 레벨', () => { const r = levelGen(levels(8, 6, 6)); ok(allMatches(r).every((m) => new Set([...m.a, ...m.b].map((p) => p[0])).size === 1)); });
test('레벨별: 경기에 조 표시', () => { const r = levelGen(levels(8, 6, 6)); ok(allMatches(r).every((m) => m.group === [...m.a][0][0])); });
test('레벨별: 4명 미만 조는 경기 없음 + 경고', () => { const r = levelGen(levels(8, 6, 3)); ok(!allMatches(r).some((m) => m.a[0].startsWith('C'))); ok(r.warnings.some((w) => w.code === 'LEVEL_TOO_SMALL')); });
test('레벨별: 코트 3면을 모두 씀(가능하면)', () => { const r = levelGen(levels(8, 6, 6)); ok(r.rounds.every((x) => x.matches.length === 3)); });
test('레벨별: 조 안에서 경기 수 고르게', () => { const ps = levels(8, 6, 6); const r = levelGen(ps); for (const g of 'ABC') { const n = gamesPerPlayer(r, ps.filter((p) => p.grade === g)); ok(Math.max(...n) - Math.min(...n) <= 1, g + ':' + n.join(',')); } });
test('레벨별: 상급자 경기 경고 없음', () => ok(!levelGen(levels(8, 6, 6)).warnings.some((w) => w.code === 'TOP_GAME_IMPOSSIBLE')));
test('checkRound: 조가 섞이면 경고', () => {
  const ctx = { grades: { a: 'A', b: 'A', c: 'B', d: 'A' }, genders: {}, mixed: false, mode: 'level', avail: { a: [true], b: [true], c: [true], d: [true] } };
  ok(checkRound({ index: 0, matches: [{ court: 1, a: ['a', 'b'], b: ['c', 'd'] }] }, ctx).some((i) => i.code === 'LEVEL_MIX'));
});
test('regenerate: 세션 방식 유지', () => {
  const ps = makePlayers(12); const sides = splitTeams(ps, ps.map((p) => p.pid)); const P = withSides(ps, sides);
  const s = { courts: 3, mixed: false, mode: 'team', rounds: T6.map((t, i) => ({ index: i, time: t, locked: false, matches: [], rest: [] })) };
  const r = regenerate(s, P, ps.map((p) => p.pid), 5);
  ok(allMatches(r).every((m) => sides[m.a[0]] === sides[m.a[1]] && sides[m.a[0]] !== sides[m.b[0]]));
});
test('레벨별: 1코트 A조, 2코트 B조, 3코트 C조 고정', () => { const r = levelGen(levels(8, 6, 6)); ok(r.rounds.every((x) => x.matches.every((m) => m.court === ' ABC'.indexOf(m.group)))); });
test('레벨별: C조가 4명 미만이면 1·2코트는 그대로, 3코트는 더 칠 수 있는 조가 씀', () => { const r = levelGen(levels(8, 6, 3)); ok(r.rounds.every((x) => x.matches.map((m) => m.court + m.group).join() === '1A,2B,3A')); });

// 레벨전 AB전
const abGen = (nA, nB, extra = {}) => { const ps = levels(nA, nB, 0); return { ps, r: levelGen(ps, 1, { mode: 'ab', ...extra }) }; };
test('AB전: 같은 조끼리만, 1코트 A조·2코트 B조, 라운드마다 3면', () => { const { r } = abGen(9, 9); ok(r.rounds.every((x) => x.matches.length === 3 && x.matches[0].court === 1 && x.matches[0].group === 'A' && x.matches[1].court === 2 && x.matches[1].group === 'B' && x.matches[2].court === 3)); ok(allMatches(r).every((m) => [...m.a, ...m.b].every((p) => p[0] === m.group))); ok(r.rounds.every(noDuplicates)); });
test('AB전: 3코트를 두 조가 고르게 나눠 써 경기 수 차 1 이하', () => { const { ps, r } = abGen(9, 9); const n = gamesPerPlayer(r, ps); ok(Math.max(...n) - Math.min(...n) <= 1, n.join(',')); });
test('AB전: 코트 2면이면 A조·B조 한 면씩', () => { const { r } = abGen(8, 7, { courts: 2 }); ok(r.rounds.every((x) => x.matches.map((m) => m.court + m.group).join() === '1A,2B')); });
test('AB전: 다른 조와 섞이면 알림', () => { const all = [true]; ok(checkRound({ index: 0, matches: [{ court: 1, a: ['a', 'b'], b: ['c', 'd'] }] }, { grades: { a: 'A', b: 'A', c: 'B', d: 'A' }, genders: {}, mode: 'ab', avail: { a: all, b: all, c: all, d: all } }).some((i) => i.code === 'LEVEL_MIX')); });
test('레벨전: 코트 수와 상관없이(2면 이상) 모든 라운드 1코트는 A조', () => {
  for (const courts of [2, 3, 4, 5]) for (const seed of [1, 2, 3]) {
    const abc = levelGen(levels(6, 7, 6), seed, { courts }), ab = levelGen(levels(9, 8, 0), seed, { courts, mode: 'ab' });
    for (const r of [abc, ab]) ok(r.rounds.every((x) => x.matches.find((m) => m.court === 1)?.group === 'A'), `${courts}면`);
  }
});
test('레벨전 ABC전 2면: 2코트는 B조·C조가 돌아가며', () => { const g = levelGen(levels(6, 7, 6), 1, { courts: 2 }).rounds.map((x) => x.matches[1].group); ok(g.includes('B') && g.includes('C') && !g.includes('A'), g.join('')); });
test('레벨전: A조가 4명 미만이면 1코트를 다른 조가 돌아가며 씀', () => {
  const r = levelGen(levels(3, 9, 9), 1); ok(r.rounds.every((x) => x.matches.length === 3 && x.matches[0].court === 1 && x.matches.every((m) => m.group !== 'A') && noDuplicates(x)));
  const g = r.rounds.map((x) => x.matches[0].group); ok(g.includes('B') && g.includes('C'), g.join(''));
});
test('레벨전: A조가 늦게 모이면 모인 라운드부터 1코트는 A조', () => {
  const ps = levels(5, 9, 6).map((p) => (p.pid === 'A0' || p.pid === 'A1' ? { ...p, avail: T6.map((_, i) => i >= 2) } : p));
  const c1 = levelGen(ps, 1).rounds.map((x) => x.matches.find((m) => m.court === 1)?.group); ok(c1.slice(0, 2).every((g) => g && g !== 'A') && c1.slice(2).every((g) => g === 'A'), c1.join(','));
});

// 대진취소 · 코트취소
const PS = makePlayers(16), ids = PS.map((p) => p.pid);
const made = (extra = {}) => ({ courts: 3, mode: 'rotation', rounds: generateSchedule({ players: PS, times: T6, courts: 3, keepRounds: [], rankOrder: null, seed: 1, ...extra }).rounds });
const again = (s, players = PS) => carryExclusions(s.rounds, regenerate(s, players, null, 2).rounds);
const courtsOf = (r) => r.matches.map((m) => m.court).join('');
test('대진취소: 그 경기만 빠지고 다른 경기는 그대로, 다시 섞어도 유지, 되살리면 원래대로', () => {
  const s = made(), r = s.rounds[1], before = JSON.stringify(r.matches), others = JSON.stringify(r.matches.filter((m) => m.court !== 2));
  ok(cancelMatch(r, 2)); eq(JSON.stringify(r.matches), others); s.rounds = again(s); eq(JSON.stringify(s.rounds[1].matches), others);
  restoreMatch(s.rounds[1], 2, ids); eq(JSON.stringify(s.rounds[1].matches), before); eq(s.rounds[1].cancelled, []);
});
test('대진취소: 시작했거나 점수가 있으면 취소 안 됨', () => { const s = made(); s.rounds[0].matches[0].started = true; ok(!cancelMatch(s.rounds[0], 1)); eq(s.rounds[0].matches.length, 3); });
test('대진취소: 되살릴 때 이미 다른 코트에 있거나 빠진 사람 자리는 비움', () => {
  const s = made(), r = s.rounds[0], m = r.matches[1], [p, q] = m.a; cancelMatch(r, 2); r.matches[0].a[0] = p; restoreMatch(r, 2, ids.filter((x) => x !== q)); eq(r.matches[1].a, [null, null]); ok(r.matches[1].b.every(Boolean));
});
test('코트취소: 이 라운드만 빼고 다시 짜며, 다시 섞어도 유지되고 되살리면 돌아옴', () => {
  const a = made(); ok(setCourtOff(a.rounds, 3, 2, true, ids)); a.rounds = again(a); a.rounds = again(a); eq(a.rounds.map(courtsOf).join(), '123,123,12,123,123,123'); ok(a.rounds.every(noDuplicates));
  const n = gamesPerPlayer(a, PS); ok(Math.max(...n) - Math.min(...n) <= 1, n.join(','));
  ok(setCourtOff(a.rounds, 3, 2, false, ids)); a.rounds = again(a); eq(courtsOf(a.rounds[2]), '123');
});
test('코트취소: 점수 있는 라운드는 다른 경기를 두고 그 경기만 빼며, 시작한 코트는 안 빠짐', () => {
  const s = made(); s.rounds[0].matches[0].score = { a: 6, b: 2 }; s.rounds[1].matches[2].started = true; const keep = JSON.stringify(s.rounds[0].matches.slice(0, 2)), all = JSON.stringify(s.rounds[0].matches);
  setCourtOff(s.rounds, 3, 0, true, ids); s.rounds = again(s); eq(JSON.stringify(s.rounds[0].matches), keep);
  eq(setCourtOff(s.rounds, 3, 1, true, ids), false); eq(courtsOf(s.rounds[1]), '123');
  setCourtOff(s.rounds, 3, 0, false, ids); eq(JSON.stringify(s.rounds[0].matches), all);
});
test('코트취소: 레벨전은 남은 코트 중 앞 번호가 A조', () => {
  const ps = levels(6, 6, 6), g = (off, mode, p = ps) => levelGen(p, 1, { mode, offCourts: { 0: off } }).rounds[0].matches.map((m) => m.court + m.group).join();
  ok(['1A,2B', '1A,2C'].includes(g([3], 'level'))); ok(['2A,3B', '2A,3C'].includes(g([1], 'level'))); eq(g([3], 'ab', levels(8, 8, 0)), '1A,2B'); eq(g([1], 'ab', levels(8, 8, 0)), '2A,3B');
});
test('코트취소: 코트를 모두 빼도 멈추지 않고 그 라운드만 비움', () => { const r = generateSchedule({ players: PS, times: T6, courts: 3, offCourts: { 0: [1, 2, 3] }, keepRounds: [], rankOrder: ids, seed: 1 }); eq(r.rounds[0].matches.length, 0); eq(r.rounds[1].matches.length, 3); ok(!r.warnings.some((w) => w.round === 0)); });
test('코트취소: 이름을 안 넣은 수동 대진표는 저절로 채우지 않음', () => { const s = made(); s.rounds.forEach((r) => r.matches.forEach((m) => { m.a = [null, null]; m.b = [null, null]; })); eq(setCourtOff(s.rounds, 3, 0, true, ids), false); eq(courtsOf(s.rounds[0]), '12'); eq(courtsOf(s.rounds[1]), '123'); });
test('취소한 내용도 기기끼리 맞춰짐', () => { const s = { ...newSession('2026-12-26', []), attendees: ids.map((p) => ({ pid: p, memberId: p })), rounds: made().rounds }; cancelMatch(s.rounds[0], 2); s.rounds[1].off = [3]; const t = joinSession(s.id, splitSession(s)); eq(t.rounds[0].cancelled.map((m) => m.court), [2]); eq(t.rounds[1].off, [3]); });
test('레벨전: 같은 조로 채울 수 있으면 코트를 비우지 않고, 1코트는 되도록 A조', () => {
  for (const mode of ['level', 'ab']) for (let a = 0; a <= 9; a++) for (let b = 0; b <= 9; b += 3) for (const c of mode === 'ab' ? [0] : [0, 3, 5, 8]) for (const off of [[], [1], [3]]) {
    const r = levelGen(levels(a, b, c), 1, { mode, attempts: 1, offCourts: { 0: off } }).rounds[0], can = [a, b, c].reduce((n, x) => n + Math.floor(x / 4), 0), open = [1, 2, 3].filter((x) => !off.includes(x));
    eq(r.matches.length, Math.min(can, open.length)); ok(noDuplicates(r) && r.matches.every((m) => open.includes(m.court)) && new Set(r.matches.map((m) => m.court)).size === r.matches.length);
    if (a >= 4) eq(r.matches.find((m) => m.court === open[0])?.group, 'A');
  }
});

// 수기입력
const flat = (m) => [...m.a, ...m.b];
test('수기입력: 다시 섞어도 그 코트는 그대로, 넣은 사람은 다른 코트에 중복 안 되고 경기 수도 고름', () => {
  const s = made(), r = s.rounds[2]; ok(startManual(r, 2)); eq(flat(r.matches[1]), [null, null, null, null]);
  [['a', 0], ['a', 1], ['b', 0], ['b', 1]].forEach(([t, i], k) => seatManual(r, 2, t, i, ids[k]));
  for (let k = 0; k < 2; k++) s.rounds = again(s);
  const x = s.rounds[2]; eq(flat(x.matches[1]), ids.slice(0, 4)); eq(courtsOf(x), '123'); ok(s.rounds.every(noDuplicates)); ok(!x.locked); eq(x.manual, [2]); ok(ids.slice(0, 4).every((p) => !x.rest.includes(p)));
  const n = gamesPerPlayer(s, PS); ok(Math.max(...n) - Math.min(...n) <= 1, n.join(','));
  setManual(x, 2, false); s.rounds = again(s); ok(flat(s.rounds[2].matches[1]).every(Boolean)); eq(s.rounds[2].manual, undefined);
});
test('수기입력: 다른 코트 사람을 데려오면 그 자리를 비우고 다시 짜라고 알림', () => { const s = made(), r = s.rounds[0], p = r.matches[0].a[0]; startManual(r, 2); ok(seatManual(r, 2, 'a', 0, p)); eq(r.matches[0].a[0], null); eq(r.matches[1].a[0], p); s.rounds = again(s); ok(flat(s.rounds[0].matches[0]).every(Boolean) && !flat(s.rounds[0].matches[0]).includes(p)); ok(!seatManual(s.rounds[0], 2, 'b', 1, p)); eq(flat(s.rounds[0].matches[1]), [null, null, null, p]); });
test('수기입력: 빈칸이 남아 있어도, 넣은 사람이 빠져도 멈추지 않음', () => { const s = made(), r = s.rounds[0]; startManual(r, 3); seatManual(r, 3, 'a', 0, ids[0]); seatManual(r, 3, 'a', 1, ids[1]); s.rounds = again(s, PS.filter((p) => p.pid !== ids[0])); eq(flat(s.rounds[0].matches[2]), [null, ids[1], null, null]); ok(s.rounds.every(noDuplicates)); });
test('수기입력: 시작했거나 점수가 있으면 안 됨, 코트취소하면 수기도 풀림', () => { const s = made(); s.rounds[0].matches[0].started = true; ok(!startManual(s.rounds[0], 1)); startManual(s.rounds[1], 3); setCourtOff(s.rounds, 3, 1, true, ids); s.rounds = again(s); eq(courtsOf(s.rounds[1]), '12'); });
test('수기입력: 레벨전에서 섞어 넣어도 나머지는 같은 조끼리, 1코트가 수기면 A조는 다음 코트', () => {
  const ps = levels(8, 6, 4), hand = { court: 1, a: ['A0', 'B0'], b: ['A1', 'B1'], score: null }, r = levelGen(ps, 1, { held: { 0: [hand] } });
  eq(r.rounds[0].matches[0], hand); eq(r.rounds[0].matches.map((m) => m.court + (m.group || '-')).slice(0, 2), ['1-', '2A']); ok(r.rounds.every(noDuplicates)); ok(r.rounds[0].matches.slice(1).every((m) => flat(m).every((p) => p[0] === m.group)));
});
test('수기입력: 청백전·AB전도 중복 없이 짬', () => {
  const sides = splitTeams(PS, ids), t = withSides(PS, sides), hand = { court: 3, a: [ids[0], ids[1]], b: [ids[2], null], score: null };
  ok(teamGen(t, 1, { held: { 1: [hand] } }).rounds.every(noDuplicates)); const ab = levels(8, 8, 0); ok(levelGen(ab, 1, { mode: 'ab', held: { 0: [{ court: 3, a: ['A0', 'B0'], b: ['A1', 'B1'], score: null }] } }).rounds.every((r) => r.matches.length === 3 && noDuplicates(r)));
});
test('수기입력: 같은 조로 못 채운 빈 코트에도 넣을 수 있고 다시 섞어도 그대로', () => {
  const ps = levels(7, 7, 0), s = { courts: 3, mode: 'ab', rounds: levelGen(ps, 1, { mode: 'ab' }).rounds }, r = s.rounds[0]; eq(courtsOf(r), '12');
  const free = r.rest.slice(0, 4); ok(startManual(r, 3)); eq(courtsOf(r), '123'); [['a', 0], ['a', 1], ['b', 0], ['b', 1]].forEach(([t, i], k) => ok(!seatManual(r, 3, t, i, free[k])));
  s.rounds = again(s, ps); eq(flat(s.rounds[0].matches.find((m) => m.court === 3)), free); ok(s.rounds.every(noDuplicates)); setManual(s.rounds[0], 3, false); s.rounds = again(s, ps); eq(courtsOf(s.rounds[0]), '12');
});
