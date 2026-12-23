import { test, eq } from './harness.js';
import { dayRecord, autoMoves, finalMoves, memberLevels, levelOrder, splitAB } from '../js/core/levels.js';

const M = (a, b, sa, sb, group) => ({ a, b, score: sa == null ? null : { a: sa, b: sb }, group });
const att = (ids) => ids.map((id) => ({ pid: id, memberId: id }));

test('하루 기록: 승·패·딴 게임·득실', () => {
  const s = { attendees: att(['a', 'b', 'c', 'd']), rounds: [{ matches: [M(['a', 'b'], ['c', 'd'], 6, 3), M(['a', 'c'], ['b', 'd'], 4, 6)] }] };
  const r = dayRecord(s);
  eq(r.get('a'), { wins: 1, losses: 1, gamesFor: 10, gamesAgainst: 9, diff: 1 });
  eq(r.get('d'), { wins: 1, losses: 1, gamesFor: 9, gamesAgainst: 10, diff: -1 });
});
test('하루 기록: 점수 없는 경기는 빼고, 경기 없던 사람은 0', () => { const s = { attendees: att(['a', 'b', 'c', 'd', 'e']), rounds: [{ matches: [M(['a', 'b'], ['c', 'd'])] }] }; eq(dayRecord(s).get('e'), { wins: 0, losses: 0, gamesFor: 0, gamesAgainst: 0, diff: 0 }); });

// B조 4명: a 2승, b 1승1패, c 1승1패, d 2패
const lv = { a: 'B', b: 'B', c: 'B', d: 'B' };
const sB = { attendees: att(['a', 'b', 'c', 'd']), rounds: [{ matches: [M(['a', 'b'], ['c', 'd'], 6, 2, 'B'), M(['a', 'c'], ['b', 'd'], 6, 4, 'B')] }] };
test('최다승 승급, 최다패 강등', () => eq(autoMoves(sB, lv, {}).B, { up: 'a', down: 'd' }));
test('A조 최다승은 올라갈 곳이 없음, C조 최다패는 내려갈 곳이 없음', () => {
  eq(autoMoves(sB, { a: 'A', b: 'A', c: 'A', d: 'A' }, {}).A, { up: null, down: 'd' });
  eq(autoMoves(sB, { a: 'C', b: 'C', c: 'C', d: 'C' }, {}).C, { up: 'a', down: null });
});
// 동률: a·c 2승, b·d 2패 ... 득실로
const sTie = { attendees: att(['a', 'b', 'c', 'd']), rounds: [{ matches: [M(['a', 'c'], ['b', 'd'], 6, 1, 'B'), M(['a', 'c'], ['b', 'd'], 6, 4, 'B')] }] };
test('최다승 같으면 득실로도 같으면 나이 많은 사람 승급', () => eq(autoMoves(sTie, lv, { a: 1990, c: 1975 }).B.up, 'c'));
test('최다패 같으면 나이 어린 사람 강등', () => eq(autoMoves(sTie, lv, { b: 1990, d: 1975 }).B.down, 'b'));
const sDiff = { attendees: att(['a', 'b', 'c', 'd']), rounds: [{ matches: [M(['a', 'b'], ['c', 'd'], 6, 0, 'B'), M(['a', 'c'], ['b', 'd'], 6, 5, 'B')] }] };
test('최다승 같으면 득실 높은 사람 승급', () => eq(autoMoves(sDiff, lv, {}).B, { up: 'a', down: 'd' }));
test('게스트는 승급·강등 대상이 아님', () => {
  const s = { attendees: [...att(['a', 'b', 'c']), { pid: 'g', memberId: null, guestName: 'xG' }], rounds: [{ matches: [M(['g', 'b'], ['c', 'a'], 6, 2, 'B')] }] };
  const r = autoMoves(s, { ...lv, g: 'B' }, {}).B; eq([r.up, r.down].includes('g'), false);
});
test('경기가 없으면 이동 없음', () => eq(autoMoves({ attendees: att(['a']), rounds: [] }, { a: 'B' }, {}).B, { up: null, down: null }));
test('수기 입력이 자동보다 우선, 없음(none)도 가능', () => {
  const s = { ...sB, levelMoves: { B: { up: 'b', down: 'none' } } };
  eq(finalMoves(s, lv, {}).B, { up: 'b', down: null });
});

// 레벨 흐름: 기본 레벨 → 레벨별 모임 결과가 다음 모임부터 반영
const members = [{ id: 'a', levelBase: 'B' }, { id: 'b', levelBase: 'B' }, { id: 'c', levelBase: 'B' }, { id: 'd', levelBase: 'B' }];
const L1 = { ...sB, id: 's1', date: '2026-12-19', mode: 'level' };
test('레벨별 모임 다음부터 승급·강등 반영', () => {
  eq(memberLevels(members, [L1], '2026-12-19'), { a: 'B', b: 'B', c: 'B', d: 'B' });
  eq(memberLevels(members, [L1], '2026-12-26'), { a: 'A', b: 'B', c: 'B', d: 'C' });
});
test('일반 모임은 레벨에 영향 없음', () => eq(memberLevels(members, [{ ...L1, mode: 'rotation' }], '2026-12-26'), { a: 'B', b: 'B', c: 'B', d: 'B' }));
test('기본 레벨을 정한 날 이전 결과는 무시', () => eq(memberLevels(members.map((m) => ({ ...m, levelBaseDate: '2026-12-20' })), [L1], '2026-12-26').a, 'B'));
test('레벨 없는 회원은 대신 준 등급으로', () => eq(memberLevels([{ id: 'x' }], [], '2026-12-26', { x: 'C' }), { x: 'C' }));
test('두 번 연속 반영', () => {
  const L2 = { ...sB, id: 's2', date: '2026-12-26', mode: 'level' };
  // 12-26엔 a가 A조라 B조 결과에 a가 없음 → b·c·d 중 승급·강등
  const lv2 = memberLevels(members, [L1, L2], '2027-01-02'); eq(lv2.a, 'A'); eq(lv2.d, 'C');
});

// 레벨전 순위와 AB전 나누기
test('레벨전 순위: 레벨 A→B→C, 같은 레벨은 수기순위 높은 사람부터, 수기순위 없으면 자동순위', () => eq(levelOrder([
  { id: 'c1', level: 'C', manualRank: 1 }, { id: 'b5', level: 'B', manualRank: 5 }, { id: 'bx', level: 'B', autoRank: 2 }, { id: 'by', level: 'B', autoRank: 1 }, { id: 'b2', level: 'B', manualRank: 2 }, { id: 'a9', level: 'A', manualRank: 9 }]),
  ['a9', 'b2', 'b5', 'by', 'bx', 'c1']));
test('AB전 나누기: 위 절반 A조, 홀수면 A조가 1명 많음', () => eq(splitAB(['p1', 'p2', 'p3', 'p4', 'p5']), { p1: 'A', p2: 'A', p3: 'A', p4: 'B', p5: 'B' }));
test('AB전 나누기: 정해진 조는 지키고 새로 온 사람만 순위로 끼워 넣음', () => eq(splitAB(['n1', 'p1', 'p2', 'n2', 'p3', 'p4', 'n3'], { p1: 'A', p2: 'A', p3: 'B', p4: 'B' }), { n1: 'A', p1: 'A', p2: 'A', n2: 'B', p3: 'B', p4: 'B', n3: 'B' }));
test('AB전 결과는 승급·강등에 영향 없음', () => eq(memberLevels(members, [{ ...L1, mode: 'ab' }], '2026-12-26'), { a: 'B', b: 'B', c: 'B', d: 'B' }));
