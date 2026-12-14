import { test, eq, ok } from './harness.js';
import { validateScore } from '../js/core/score.js';
import { playerResults, weeklyStats, cumulativeStats } from '../js/core/stats.js';
import { sess, M } from './fixtures.js';

const S1 = sess('2026-12-19', [M(['m1','m2'], ['m3','m4'], 6, 4)]);
const S2 = sess('2026-12-26', [M(['m1','m3'], ['m2','m4'], 2, 6)]);
const S_noScore = sess('2026-12-19', [M(['m1','m2'], ['m3','m4'])]);
const S_guest = sess('2026-12-19', [M(['m1','g1'], ['m3','m4'], 6, 1)]);
const S_guestSameName = sess('2026-12-19', [M(['m1','m2'], ['g1','m4'], 6, 3)], [
  { pid: 'm1', memberId: 'm1' }, { pid: 'm2', memberId: 'm2' }, { pid: 'm4', memberId: 'm4' },
  { pid: 'g1', memberId: null, guestName: '김민수G', guestGrade: 'A', guestGender: 'M' }]);

test('6:4 유효', () => ok(validateScore(6,4).ok));
test('4:6 유효', () => ok(validateScore(4,6).ok));
test('6:6 무효', () => eq(validateScore(6,6), {ok:false, message:'6게임 선취 규칙에 맞지 않음'}));
test('5:4 무효', () => ok(!validateScore(5,4).ok));
test('범위 밖 7:5 무효', () => ok(!validateScore(7,5).ok));
test('한 경기 → 결과 4개', () => eq(playerResults([S1]).length, 4));
test('결과에 파트너와 상대', () => { const r = playerResults([S1]).find(x=>x.pid==='m1'); eq([r.partnerPid, r.opponents, r.won, r.gamesFor, r.gamesAgainst], ['m2',['m3','m4'],true,6,4]); });
test('주별 승률', () => eq(weeklyStats(S1).find(r=>r.memberId==='m1'), {memberId:'m1',games:1,wins:1,losses:0,winRate:1,gamesFor:6,gamesAgainst:4}));
test('점수 없는 경기는 제외', () => eq(playerResults([S_noScore]).length, 0));
test('게스트는 행이 없지만 회원 기록엔 들어감', () => { const rows = weeklyStats(S_guest); ok(!rows.some(r=>r.memberId==null)); eq(rows.find(r=>r.memberId==='m1').games, 1); eq(rows.length, 3); });
test('guest with member name is not merged', () => eq(weeklyStats(S_guestSameName).find(r=>r.memberId==='m1').games, 1));
test('누적 합계', () => { const r = cumulativeStats([S1,S2], {}).find(r=>r.memberId==='m1'); eq([r.games, r.wins, r.losses, r.gamesFor, r.gamesAgainst], [2,1,1,8,10]); });
test('누적 기간 필터', () => eq(cumulativeStats([S1,S2], {from:'2026-12-20'}).find(r=>r.memberId==='m1').games, 1));
test('누적 기간 to 필터', () => eq(cumulativeStats([S1,S2], {to:'2026-12-20'}).find(r=>r.memberId==='m1').games, 1));
