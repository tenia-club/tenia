import { test, eq, ok } from './harness.js';
import { topFour, checkRound, regenerate, generateSchedule } from '../js/core/schedule.js';
import { T6, makePlayers, mixedPlayers, gen, allMatches, allTeams, gamesPerPlayer, teamSum } from './schedule-helpers.js';
import { availableRounds } from '../js/core/time.js';

const P25 = makePlayers(25); const order25 = P25.map(p => p.pid);
const gradeOf = (pid, ps = P25) => ps.find(p => p.pid === pid).grade;
const gen2 = (ps, opts = {}) => gen(ps, opts.seed ?? 1, { rankOrder: ps.map(p => p.pid), ...opts });
const sameSet = (x, y) => x.length === y.length && x.every(v => y.includes(v));
const countTopGame = (r, four) => allMatches(r).filter(m => sameSet([...m.a, ...m.b], four)).length;
const countACvsAC = (r, ps) => allMatches(r).filter(m => [m.a, m.b].every(t => t.map(p => gradeOf(p, ps)).sort().join('') === 'AC')).length;
const genderOf = (ps) => (pid) => ps.find(p => p.pid === pid).gender;
const isMixedMatch = (ps) => (m) => [m.a, m.b].every(t => genderOf(ps)(t[0]) !== genderOf(ps)(t[1]));

test('topFour: A 4명', () => eq(topFour(P25, order25), ['p0', 'p3', 'p6', 'p9']));
const P_A2 = [...makePlayers(6)].map((p, i) => ({ ...p, grade: ['B', 'A', 'C', 'B', 'A', 'C'][i] }));
test('A가 2명이면 B 2명으로 채움', () => eq(topFour(P_A2, P_A2.map(p => p.pid)).map(pid => gradeOf(pid, P_A2)), ['A', 'A', 'B', 'B']));
test('A+B가 4명 미만이면 null', () => eq(topFour(makePlayers(6).map(p => ({ ...p, grade: 'C' })), []), null));
test('상급자 4명 경기 1경기', () => eq(countTopGame(gen2(P25), topFour(P25, order25)), 1));
test('상급자 경기는 모두 가능한 가장 이른 라운드', () => { const four = topFour(P25, order25); const r = gen2(P25); ok(r.rounds[0].matches.some(m => sameSet([...m.a, ...m.b], four))); });
test('상급자 늦참이면 그 뒤 라운드', () => { const ps = P25.map(p => p.pid === 'p0' ? { ...p, avail: availableRounds({ arrive: '14:00' }, T6) } : p); const four = topFour(ps, order25); const r = gen2(ps); ok(r.rounds[2].matches.some(m => sameSet([...m.a, ...m.b], four))); });
test('A·C vs A·C 없음(25명)', () => eq(countACvsAC(gen2(P25), P25), 0));
const MP93 = mixedPlayers(9, 3);
test('mixed fills remaining courts', () => { const r = gen2(MP93, { mixed: true }); ok(r.rounds.every(x => x.matches.length === 3)); ok(r.rounds.every(x => x.matches.filter(isMixedMatch(MP93)).length >= 1)); ok(r.warnings.some(w => w.code === 'GENDER_IMBALANCE')); });
const MP86 = mixedPlayers(8, 6);
test('혼복 코트를 만들 수 있으면 섞은 코트보다 우선', () => ok(gen2(MP86, { mixed: true }).rounds.every(x => x.matches.filter(isMixedMatch(MP86)).length >= 2)));
const MP1212 = mixedPlayers(12, 12);
test('혼복 남12 여12 → 모든 팀 남·여', () => { const r = gen2(MP1212, { mixed: true }); ok(allTeams(r).every(t => genderOf(MP1212)(t[0]) !== genderOf(MP1212)(t[1]))); ok(!r.warnings.some(w => w.code === 'GENDER_IMBALANCE')); });

function sessionFrom(r, mutate) {
  const s = { id: 's', date: '2026-12-19', courts: 3, start: '13:00', end: '16:00', slotMin: 30, mixed: false, attendees: [], grades: {}, rounds: JSON.parse(JSON.stringify(r.rounds)) };
  mutate && mutate(s.rounds); return s;
}
test('regenerate keeps scored and locked rounds', () => { const s = sessionFrom(gen2(P25), r => { r[0].matches[0].score = { a: 6, b: 2 }; r[2].locked = true; }); const out = regenerate(s, P25, order25, 99); eq(out.rounds[0], s.rounds[0]); eq(out.rounds[2], s.rounds[2]); });
test('regenerate는 나머지 라운드를 바꿈', () => { const s = sessionFrom(gen2(P25), r => { r[0].locked = true; }); const out = regenerate(s, P25, order25, 12345); ok(JSON.stringify(out.rounds.slice(1)) !== JSON.stringify(s.rounds.slice(1))); });
test('regenerate는 고정 라운드의 경기 수를 반영', () => { const s = sessionFrom(gen2(P25), r => { r[0].locked = true; r[1].locked = true; }); const out = regenerate(s, P25, order25, 5); const c = gamesPerPlayer(out, P25); ok(Math.max(...c) - Math.min(...c) <= 1, JSON.stringify(c)); });
test('regenerate: 빠진 사람은 남은 라운드에 없음', () => { const s = sessionFrom(gen2(P25), r => { r[0].matches[0].score = { a: 6, b: 1 }; }); const gone = s.rounds[1].matches[0].a[0]; const out = regenerate(s, P25.filter(p => p.pid !== gone), order25, 3); ok(out.rounds.slice(1).every(rd => rd.matches.every(m => ![...m.a, ...m.b].includes(gone)))); });
test('regenerate: 상급자 경기가 고정 라운드에 있으면 다시 넣지 않음', () => { const s = sessionFrom(gen2(P25), r => { r[0].locked = true; }); const out = regenerate(s, P25, order25, 8); eq(countTopGame(out, topFour(P25, order25)), 1); });

const ctxBase = { grades: Object.fromEntries(P25.map(p => [p.pid, p.grade])), genders: Object.fromEntries(P25.map(p => [p.pid, p.gender])), mixed: false, avail: Object.fromEntries(P25.map(p => [p.pid, T6.map(() => true)])), earlierRounds: [] };
const rd = (matches, index = 1) => ({ index, time: T6[index], locked: true, matches: matches.map(([a, b], i) => ({ court: i + 1, a, b, score: null })), rest: [] });
test('checkRound: 같은 사람 두 번 → block', () => ok(checkRound(rd([[['p0', 'p1'], ['p0', 'p4']]]), ctxBase).some(i => i.code === 'DUPLICATE' && i.block)));
test('checkRound: 늦참자 이른 라운드 → block', () => { const ctx = { ...ctxBase, avail: { ...ctxBase.avail, p1: availableRounds({ arrive: '14:00' }, T6) } }; ok(checkRound(rd([[['p0', 'p1'], ['p3', 'p4']]], 0), ctx).some(i => i.code === 'UNAVAILABLE' && i.block)); });
const acRound = rd([[['p0', 'p2'], ['p3', 'p5']]]);  // A·C vs A·C
test('checkRound: A·C vs A·C 경고(막지 않음)', () => ok(checkRound(acRound, ctxBase).some(i => i.code === 'AC_VS_AC' && !i.block)));
test('checkRound: 실력 차 큼', () => ok(checkRound(rd([[['p0', 'p3'], ['p2', 'p5']]]), ctxBase).some(i => i.code === 'SKILL_GAP' && i.label === '실력 차 큼')));
test('checkRound: 같은 파트너 반복', () => ok(checkRound(rd([[['p0', 'p1'], ['p3', 'p4']]]), { ...ctxBase, earlierRounds: [rd([[['p1', 'p0'], ['p6', 'p7']]], 0)] }).some(i => i.code === 'PARTNER_REPEAT')));
test('checkRound: 혼복 조건 아님', () => ok(checkRound(rd([[['p0', 'p2'], ['p1', 'p3']]]), { ...ctxBase, mixed: true }).some(i => i.code === 'MIXED_VIOLATION' && !i.block)));
test('checkRound 라벨에 등급 문자 없음', () => ok(checkRound(acRound, ctxBase).every(i => !/[ABC]/.test(i.label))));
test('checkRound: 빈 자리는 문제 아님', () => eq(checkRound(rd([[['p0', null], [null, null]]]), ctxBase), []));
test('혼복이면 상급자 경기도 남2·여2', () => { const four = topFour(MP1212, MP1212.map(p => p.pid), true); eq(four.map(genderOf(MP1212)).sort().join(''), 'FFMM'); });
