import { test, eq } from './harness.js';
import { FEES, sessionFees, feeTotals, periodKey } from '../js/core/fees.js';

const S = (date, matches, extra = {}) => ({ id: 's_' + date, date, attendees: [
  { pid: 'm1', memberId: 'm1' }, { pid: 'm2', memberId: 'm2' }, { pid: 'm3', memberId: 'm3' }, { pid: 'g1', memberId: null, guestName: '김민수G' }],
  rounds: [{ matches }], ...extra });
const M = (a, b, sa, sb) => ({ a, b, score: sa == null ? null : { a: sa, b: sb } });

test('요금표', () => eq(FEES, { loss: 1000, love: 6000, commentLate: 3000, meetingLate: 3000, noShow: 3000 }));
test('지면 1,000원, 이기면 0원', () => {
  const r = sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)]));
  eq(r.find((x) => x.key === 'm3').game, 1000); eq(r.find((x) => x.key === 'm1').game, 0);
});
test('6:0으로 지면 6,000원', () => eq(sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 0)])).find((x) => x.key === 'm3').game, 6000));
test('점수 없는 경기는 게임비 없음', () => eq(sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'])])).every((x) => x.game === 0), true));
test('여러 경기 합산과 진 횟수·러브 횟수', () => {
  const r = sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4), M(['m3', 'm1'], ['m2', 'g1'], 0, 6)])).find((x) => x.key === 'm3');
  eq([r.losses, r.loves, r.game], [2, 1, 7000]);
});
test('댓글지각·정모지각 3,000원씩', () => {
  const r = sessionFees(S('2026-12-19', [], { lateFees: { m1: { comment: true, meeting: true }, m2: { comment: true } } }));
  eq([r.find((x) => x.key === 'm1').total, r.find((x) => x.key === 'm2').total, r.find((x) => x.key === 'm3').total], [6000, 3000, 0]);
});
test('게스트는 이름으로 구분', () => eq(sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)])).find((x) => x.key === 'guest:김민수G').game, 1000));
test('기간 키', () => eq(['day', 'month', 'year'].map((k) => periodKey('2026-12-19', k)), ['2026-12-19', '2026-12', '2026']));
test('월별 합계: 사람별·전체', () => {
  const ss = [S('2026-12-05', [M(['m1', 'm2'], ['m3', 'g1'], 6, 0)]), S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 4, 6)], { lateFees: { m3: { meeting: true } } }), S('2026-11-28', [M(['m1', 'm2'], ['m3', 'g1'], 6, 1)])];
  const t = feeTotals(ss, 'month');
  eq(t.map((p) => p.period), ['2026-11', '2026-12']);
  const dec = t[1];
  eq(dec.people.find((x) => x.key === 'm3'), { key: 'm3', memberId: 'm3', guestName: null, losses: 1, loves: 1, game: 6000, commentLate: 0, meetingLate: 3000, noShow: 0, total: 9000, paid: false, unpaid: 9000 });
  eq(dec.total, 6000 + 6000 + 1000 + 1000 + 3000);
});

test('불참 3,000원', () => {
  const s = S('2026-12-19', []); s.attendees[1].absent = true;
  const r = sessionFees(s).find((x) => x.key === 'm2'); eq([r.noShow, r.total], [3000, 3000]);
});
test('불참 요금', () => eq(FEES.noShow, 3000));
test('기간 합계에 불참 포함', () => { const s = S('2026-12-19', []); s.attendees[0].absent = true; eq(feeTotals([s], 'day')[0].people.find((x) => x.key === 'm1').noShow, 3000); });

import { feeMessage, personFeeMessage } from '../js/core/fees.js';
const ROW = { key: 'm1', losses: 3, loves: 1, game: 8000, commentLate: 3000, meetingLate: 0, noShow: 0, total: 11000 };
test('일괄 메시지: 제목·사람별·합계, 0원은 빼기', () => eq(feeMessage('12월 19일(토)', [ROW, { ...ROW, key: 'm2', losses: 0, loves: 0, game: 0, commentLate: 0, total: 0 }], () => '강다은'),
  '[테니아클럽] 12월 19일(토) 게임비\n\n강다은 11,000원 (진 경기 3 · 러브 1 · 댓글지각)\n\n합계 11,000원 · 1명'));
test('각각 메시지: 항목별 금액', () => eq(personFeeMessage('12월 19일(토)', ROW, '강다은'),
  '[테니아클럽] 12월 19일(토) 게임비\n강다은님 11,000원\n- 게임비 8,000원 (진 경기 3 · 러브 1)\n- 댓글지각 3,000원'));

test('납부 체크: 낸 사람은 미납 0', () => {
  const s = S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)], { feePaid: { m3: true } });
  const r = sessionFees(s);
  eq([r.find((x) => x.key === 'm3').paid, r.find((x) => x.key === 'm3').unpaid], [true, 0]);
  eq([r.find((x) => x.key === 'g1' || x.key === 'guest:김민수G').paid, r.find((x) => x.key === 'guest:김민수G').unpaid], [false, 1000]);
});
test('월별 미납: 안 낸 날만 더함', () => {
  const a = S('2026-12-05', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)], { feePaid: { m3: true } });
  const b = S('2026-12-12', [M(['m1', 'm2'], ['m3', 'g1'], 6, 0)]);
  const p = feeTotals([a, b], 'month')[0];
  eq([p.people.find((x) => x.key === 'm3').unpaid, p.unpaid], [6000, 6000 + 7000]);
});
test('게임비 0원인 사람은 미납 아님', () => eq(sessionFees(S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)])).find((x) => x.key === 'm1').unpaid, 0));
