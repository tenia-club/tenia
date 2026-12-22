import { test, eq, ok } from './harness.js';
import { rankMembers, gradesFromRanking, basisFor } from '../js/core/ranking.js';

const mem = (id, extra = {}) => ({ id, name: id, gender: 'M', phone: '', manualRank: null, active: true, ...extra });
const row = (memberId, games, wins, gf = wins * 6, ga = 0) => ({ memberId, games, wins, losses: games - wins, winRate: games ? wins / games : 0, gamesFor: gf, gamesAgainst: ga });

const M = [mem('m1'), mem('m2'), mem('m3'), mem('newbie')];
const rows = [row('m1', 4, 3), row('m2', 4, 2), row('m3', 3, 1), row('newbie', 2, 2)];

test('3경기 미만은 기록 부족', () => eq(rankMembers(M, rows).find(x=>x.memberId==='newbie').insufficient, true));
test('기록 없는 회원도 기록 부족', () => ok(rankMembers([...M, mem('zero')], rows).find(x=>x.memberId==='zero').insufficient));
test('승률 순', () => eq(rankMembers(M, rows).slice(0,3).map(x=>x.memberId), ['m1','m2','m3']));
test('기록 부족은 맨 뒤, finalRank null', () => { const r = rankMembers(M, rows); eq(r[3].memberId, 'newbie'); eq(r[3].finalRank, null); });
test('수기순위가 우선', () => eq(rankMembers([mem('m1'), mem('m2'), mem('m3', {manualRank:1}), mem('newbie')], rows)[0].memberId, 'm3'));
test('수기순위가 있으면 기록 부족이어도 순위', () => eq(rankMembers([mem('m1'), mem('m2'), mem('m3'), mem('newbie', {manualRank:2})], rows).find(x=>x.memberId==='newbie').finalRank, 2));
test('동률은 경기당 득실로', () => { const r = rankMembers([mem('a'), mem('b')], [row('a',4,2,20,20), row('b',4,2,22,18)]); eq(r.map(x=>x.memberId), ['b','a']); });
test('완전 동률은 같은 자동순위', () => { const r = rankMembers([mem('a'), mem('b')], [row('a',4,2,20,20), row('b',4,2,20,20)]); eq(r.map(x=>x.autoRank), [1,1]); });
const M9 = Array.from({length:9}, (_,i)=>mem('p'+i)); const rows9 = M9.map((m,i)=>row(m.id, 9, 9-i));
test('9명 → A3 B3 C3', () => { const g = gradesFromRanking(rankMembers(M9, rows9)); eq(['A','B','C'].map(k=>Object.values(g).filter(x=>x===k).length), [3,3,3]); eq(g.p0, 'A'); eq(g.p8, 'C'); });
const M10 = Array.from({length:10}, (_,i)=>mem('q'+i)); const rows10 = M10.map((m,i)=>row(m.id, 10, 10-i));
test('10명 → A4 B4 C2', () => { const g = gradesFromRanking(rankMembers(M10, rows10)); eq(['A','B','C'].map(k=>Object.values(g).filter(x=>x===k).length), [4,4,2]); });
test('기록 부족은 B', () => eq(gradesFromRanking(rankMembers(M, rows)).newbie, 'B'));
test('탈퇴 회원 제외', () => ok(!rankMembers([...M, mem('gone', {active:false})], [...rows, row('gone', 5, 5)]).some(x=>x.memberId==='gone')));
test('수기 등급이 자동 등급보다 우선', () => { const ms = M9.map((m) => m.id === 'p0' ? { ...m, manualGrade: 'C' } : m); const g = gradesFromRanking(rankMembers(ms, rows9), ms); eq(g.p0, 'C'); eq(g.p8, 'C'); });
test('자동 기준: 수기순위가 순위·등급에 영향 없음', () => {
  const ms = M9.map((m, i) => ({ ...m, manualRank: 9 - i })); // 수기순위는 기록과 정반대
  const auto = rankMembers(ms, rows9, 'auto'), manual = rankMembers(ms, rows9);
  eq(auto.map((x) => x.memberId), M9.map((m) => m.id)); eq(gradesFromRanking(auto).p0, 'A'); eq(gradesFromRanking(manual).p0, 'C'); eq(manual[0].memberId, 'p8');
});
test('자동 기준: 기록 부족은 수기순위가 있어도 자동순위 없음·B, 보이는 순서만 수기순위대로', () => {
  const r = rankMembers([mem('가'), mem('나', { manualRank: 1 })], [], 'auto'); eq(r.map((x) => [x.memberId, x.finalRank]), [['나', null], ['가', null]]); eq(gradesFromRanking(r).나, 'B');
});
test('대진 기준: 일반·청백전은 수기, 레벨전은 자동', () => eq(['rotation', undefined, 'team', 'level'].map(basisFor), ['manual', 'manual', 'manual', 'auto']));
