import { test, eq, ok } from './harness.js';
import { generateSchedule, splitTeams, checkRound, teamScore, regenerate } from '../js/core/schedule.js';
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
test('레벨별: C조가 4명 미만이면 3코트는 비고 1·2코트는 그대로', () => { const r = levelGen(levels(8, 6, 3)); ok(r.rounds.every((x) => x.matches.map((m) => m.court + m.group).join() === '1A,2B')); });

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
