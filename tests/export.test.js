import { test, eq, ok } from './harness.js';
import { exportPeriods, exportCsv, bracketTable } from '../js/core/export.js';
import { makeXlsx } from '../js/core/xlsx.js';

const members = [{ id: 'm1', name: '가' }, { id: 'm2', name: '나' }, { id: 'm3', name: '다' }];
const S = (date, score, extra = {}) => ({ id: 's' + date, date, attendees: [...members.map((m) => ({ pid: m.id, memberId: m.id })), { pid: 'g1', memberId: null, guestName: '박G' }],
  rounds: [{ time: '13:00', matches: [{ court: 1, a: ['m1', 'm2'], b: ['m3', 'g1'], score, group: 'B' }] }], ...extra });
const state = { members, sessions: [S('2026-12-19', { a: 6, b: 3 }, { mode: 'level' }), S('2026-11-28', { a: 2, b: 6 }), S('2026-12-26', null)] };
const lines = (what, p) => exportCsv(what, p, state).slice(1).trimEnd().split('\r\n');

test('내보내기 기간: 최근 먼저, 점수 없는 모임은 빠짐', () => {
  eq(exportPeriods('week', state), { all: true, years: ['2026'], months: ['2026-12', '2026-11'], days: ['2026-12-19', '2026-11-28'] });
  eq(exportPeriods('bracket', state).days, ['2026-12-19', '2026-11-28']);
  eq(exportPeriods('fees', state).all, false);
  eq(exportPeriods('week', { members, sessions: [] }), { all: false, years: [], months: [], days: [] });
});
test('주별 기록: 날짜마다 줄, 같은 성적은 같은 순위', () => {
  const L = lines('week', '');
  eq(L[0], '날짜,순위,이름,경기,승,패,승률,득실'); eq(L.length, 7);
  eq(L.slice(4), ['2026-12-19,1,가,1,1,0,100%,3', '2026-12-19,1,나,1,1,0,100%,3', '2026-12-19,3,다,1,0,1,0%,-3']);
});
test('누적 기록: 고른 기간만 합산', () => { eq(lines('total', '')[1], '1,가,2,1,1,50%,-1'); eq(lines('total', '2026-11')[1], '1,다,1,1,0,100%,4'); });
const table = (p, st = state) => bracketTable(p, st).rows.map((r) => r.map((c) => (c.percent != null ? Math.round(c.percent * 100) + '%' : c)).join(','));
test('대진표: 순위 순서, 윗줄은 날짜, 안 나온 날은 빈칸, 합계·승률, 게스트는 빠짐', () => {
  eq(table(''), ['순위,이름,11월 28일,12월 19일,합계,승률', '1,가,0승 1패,1승 0패,1승 1패,50%', '1,나,0승 1패,1승 0패,1승 1패,50%', '1,다,1승 0패,0승 1패,1승 1패,50%']);
  eq(table('2026-11'), ['순위,이름,11월 28일,합계,승률', '1,다,1승 0패,1승 0패,100%', '2,가,0승 1패,0승 1패,0%', '2,나,0승 1패,0승 1패,0%']);
  const some = { members, sessions: [...state.sessions, { ...S('2026-10-31', null), rounds: [{ time: '13:00', matches: [{ court: 1, a: ['m1', 'm2'], b: ['g1', 'g2'], score: { a: 6, b: 1 } }] }] }] };
  eq(table('', some)[3], '3,다,,1승 0패,0승 1패,1승 1패,50%');
  eq(table('', { members, sessions: [...state.sessions, S('2027-01-02', { a: 6, b: 1 })] })[0], '순위,이름,2026년 11월 28일,2026년 12월 19일,2027년 1월 2일,합계,승률');
});
test('대진표: 굵은 선은 달이 바뀌는 칸과 합계', () => {
  const st = { members, sessions: ['2026-11-21', '2026-11-28', '2026-12-05', '2026-12-12', '2027-12-04'].map((d) => S(d, { a: 6, b: 1 })) };
  eq(bracketTable('', st).lines, [2, 4, 6, 7]); eq(bracketTable('2026-12', st).lines, [2, 4]);
});
test('엑셀 파일: 특수 글자·숫자·% ·굵은 선 칸 모양', () => {
  const t = new TextDecoder().decode(makeXlsx([['순위', '이름', '12월 5일', '승률'], [1, '가<&', '', { percent: 0.5 }]], [2]));
  ok(t.startsWith('PK')); ok(t.includes('가&lt;&amp;')); ok(t.includes('<c r="C1" s="6"')); ok(t.includes('<c r="C2" s="2"/>')); ok(t.includes('<c r="B2" s="3"'));
  ok(t.includes('<c r="A2" s="1"><v>1</v></c>')); ok(t.includes('<c r="D2" s="9"><v>0.5</v></c>'));
});
test('게임비: 날짜·달·해', () => {
  eq(lines('fees', '2026-12-19').at(-1), '합계,2,0,2000,0,0,0,0,2000,0,0,2000,'); eq(lines('fees', '2026-11').at(-1), '합계,2,0,2000,0,0,0,0,2000,0,0,2000,'); eq(lines('fees', '2026').at(-1), '합계,4,0,4000,0,0,0,0,4000,0,0,4000,');
  eq(lines('fees', '2026').at(-2).split(',')[0], '박G');
});
