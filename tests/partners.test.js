import { test, eq, ok } from './harness.js';
import { partnerStats, pairStats } from '../js/core/partners.js';
import { sess, M } from './fixtures.js';

// m1의 파트너 기록: m2 3승0패, m5 2승1패, m3 1승2패, m6 0승2패, m9 1승(1경기), g1 1경기
const games = [
  M(['m1','m2'],['x1','x2'],6,1), M(['m1','m2'],['x1','x2'],6,2), M(['m1','m2'],['x1','x2'],6,3),
  M(['m1','m5'],['x1','x2'],6,1), M(['m1','m5'],['x1','x2'],6,2), M(['m1','m5'],['x1','x2'],2,6),
  M(['m1','m3'],['x1','x2'],6,1), M(['m1','m3'],['x1','x2'],1,6), M(['m1','m3'],['x1','x2'],1,6),
  M(['m1','m6'],['x1','x2'],1,6), M(['m1','m6'],['x1','x2'],2,6),
  M(['m1','m9'],['x1','x2'],6,0),
  M(['m1','g1'],['x1','x2'],6,0),
];
const SS = [sess('2026-12-19', games)];
const SS3 = [sess('2026-12-19', [
  M(['m1','m2'],['x1','x2'],6,1), M(['m1','m2'],['x1','x2'],6,1),
  M(['m1','m3'],['x1','x2'],6,1), M(['m1','m3'],['x1','x2'],1,6),
  M(['m1','m4'],['x1','x2'],1,6), M(['m1','m4'],['x1','x2'],1,6)])];
const SStie = [sess('2026-12-19', [
  M(['m1','m8'],['x1','x2'],6,1), M(['m1','m8'],['x1','x2'],6,1),
  M(['m1','m7'],['x1','x2'],6,1), M(['m1','m7'],['x1','x2'],6,1), M(['m1','m7'],['x1','x2'],6,1)])];

test('최고 1·2위', () => eq(partnerStats('m1', SS, {}).best.map(p=>p.partnerId), ['m2','m5']));
test('최저 1·2위', () => eq(partnerStats('m1', SS, {}).worst.map(p=>p.partnerId), ['m6','m3']));
test('승률·전적 값', () => eq(partnerStats('m1', SS, {}).best[1], {partnerId:'m5', games:3, wins:2, losses:1, winRate:2/3}));
test('1경기 파트너는 순위 제외, 전체엔 포함', () => { const r = partnerStats('m1', SS, {}); ok(!r.best.concat(r.worst).some(p=>p.partnerId==='m9')); ok(r.all.some(p=>p.partnerId==='m9')); });
test('게스트 파트너 제외', () => ok(!partnerStats('m1', SS, {}).all.some(p=>p.partnerId.startsWith('g'))));
test('파트너 3명이면 best와 worst가 겹치지 않음', () => { const r = partnerStats('m1', SS3, {}); eq(r.best.length + r.worst.length, 3); ok(!r.worst.some(w=>r.best.some(b=>b.partnerId===w.partnerId))); });
test('승률 같으면 경기 많은 쪽 먼저', () => eq(partnerStats('m1', SStie, {}).best[0].partnerId, 'm7'));
test('기간 필터', () => eq(partnerStats('m1', SS, {from:'2027-01-01'}).all.length, 0));
test('클럽 콤비: 한 경기를 한 번만 셈', () => { const r = pairStats(SS, {}); const m12 = r.best.find((p) => p.a === 'm1' && p.b === 'm2'); eq([m12.games, m12.wins], [3, 3]); });
test('클럽 콤비: 베스트·워스트 3쌍, 겹치지 않음', () => { const r = pairStats(SS, {}); ok(r.best.length <= 3 && r.worst.length <= 3); ok(!r.worst.some((w) => r.best.includes(w))); eq(r.worst[0].b, 'm6'); });
test('파트너 순위 3명까지', () => eq(partnerStats('m1', SS, {}, 2, 3).best.map(p=>p.partnerId), ['m2','m5','m3']));
