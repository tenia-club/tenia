import { test, eq } from './harness.js';
import { feeCsv } from '../js/core/export.js';
import { FEES, feeOrder, sessionFees, feeTotals, periodKey } from '../js/core/fees.js';

const S = (date, matches, extra = {}) => ({ id: 's_' + date, date, attendees: [
  { pid: 'm1', memberId: 'm1' }, { pid: 'm2', memberId: 'm2' }, { pid: 'm3', memberId: 'm3' }, { pid: 'g1', memberId: null, guestName: '김민수G' }],
  rounds: [{ matches }], ...extra });
const M = (a, b, sa, sb) => ({ a, b, score: sa == null ? null : { a: sa, b: sb } });

test('요금표', () => eq(FEES, { loss: 1000, love: 6000, commentLate: 3000, meetingLate: 3000, noShow: 3000, guest: 5000 }));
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
  eq(dec.people.find((x) => x.key === 'm3'), { key: 'm3', memberId: 'm3', guestName: null, losses: 1, loves: 1, game: 6000, commentLate: 0, meetingLate: 3000, noShow: 0, guestFee: 0, total: 9000, paid: false, unpaid: 9000, fromPrepay: 0, prepayIn: 0, balance: 0 });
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
  '[테니아클럽] 12월 19일(토) 게임비\n\n강다은 11,000원 (3패 · 0패 1 · 댓글지각)\n\n합계 11,000원 · 1명'));
test('각각 메시지: 항목별 금액', () => eq(personFeeMessage('12월 19일(토)', ROW, '강다은'),
  '[테니아클럽] 12월 19일(토) 게임비\n강다은님 11,000원\n- 게임비 8,000원 (3패 · 0패 1)\n- 댓글지각 3,000원'));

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

// 선납: member.prepay = [{ date, amount }] → 그 뒤 모임 게임비에서 자동 차감
const MEM = (prepay) => [{ id: 'm3', name: 'c', prepay }];
const one = (date, sa, sb, extra) => S(date, [M(['m1', 'm2'], ['m3', 'g1'], sa, sb)], extra); // m3 패
const pick = (p, key = 'm3') => p.people.find((x) => x.key === key);
test('선납에서 차감, 미납 0, 잔액', () => {
  const p = feeTotals([one('2026-12-05', 6, 4)], 'day', MEM([{ date: '2026-12-01', amount: 10000 }]))[0];
  const r = pick(p); eq([r.fromPrepay, r.unpaid, r.balance], [1000, 0, 9000]);
});
test('잔액 = 선납 − 게임비, 모자라면 잔액이 마이너스', () => {
  const r = pick(feeTotals([one('2026-12-05', 6, 0)], 'day', MEM([{ date: '2026-12-01', amount: 2000 }]))[0]);
  eq([r.fromPrepay, r.balance], [6000, -4000]);
});
test('마이너스 잔액은 다음 선납에서 메움', () => {
  const ps = feeTotals([one('2026-12-05', 6, 0), one('2026-12-12', 6, 4)], 'day', MEM([{ date: '2026-12-01', amount: 2000 }, { date: '2026-12-10', amount: 10000 }]));
  eq([pick(ps[0]).balance, pick(ps[1]).prepayIn, pick(ps[1]).balance], [-4000, 10000, 5000]);
});
test('직접 낸 날은 선납에서 안 뺌', () => {
  const r = pick(feeTotals([one('2026-12-05', 6, 4, { feePaid: { m3: true } })], 'day', MEM([{ date: '2026-12-01', amount: 10000 }]))[0]);
  eq([r.fromPrepay, r.unpaid, r.balance], [0, 0, 10000]);
});
test('모임 뒤에 낸 선납은 그 전 모임에 안 씀', () => {
  const ps = feeTotals([one('2026-12-05', 6, 4), one('2026-12-12', 6, 4)], 'day', MEM([{ date: '2026-12-08', amount: 5000 }]));
  eq([pick(ps[0]).unpaid, pick(ps[1]).fromPrepay, pick(ps[1]).balance], [1000, 1000, 4000]);
});
test('월별: 넣은 선납·차감·월말 잔액', () => {
  const p = feeTotals([one('2026-12-05', 6, 4), one('2026-12-12', 6, 0)], 'month', MEM([{ date: '2026-12-01', amount: 10000 }]))[0];
  const r = pick(p); eq([r.prepayIn, r.fromPrepay, r.unpaid, r.balance], [10000, 7000, 0, 3000]);
});
test('선납만 있고 게임 없는 사람도 줄에 나옴', () => {
  const p = feeTotals([one('2026-12-05', 6, 4)], 'month', [{ id: 'm1', prepay: [{ date: '2026-12-02', amount: 20000 }] }])[0];
  eq([pick(p, 'm1').prepayIn, pick(p, 'm1').balance], [20000, 20000]);
});
test('각각 메시지: 선납 잔액 마이너스면 낼 돈', () => eq(personFeeMessage('12월 19일(토)', { ...ROW, fromPrepay: 11000, unpaid: 0, balance: -6000 }, '강다은'),
  '[테니아클럽] 12월 19일(토) 게임비\n강다은님 11,000원\n- 게임비 8,000원 (3패 · 0패 1)\n- 댓글지각 3,000원\n- 선납 잔액 -6,000원 (선납 − 게임비)\n→ 낼 돈 6,000원'));
test('각각 메시지: 선납 잔액 남으면 낼 돈 없음', () => eq(personFeeMessage('12월 19일(토)', { ...ROW, fromPrepay: 11000, unpaid: 0, balance: 4000 }, '강다은').split('\n').slice(-2),
  ['- 선납 잔액 4,000원 (선납 − 게임비)', '→ 낼 돈 없음']));
test('선납으로 낸 날은 직접 납부로 표시하지 않음', () => eq(pick(feeTotals([one('2026-12-05', 6, 4)], 'day', MEM([{ date: '2026-12-01', amount: 10000 }]))[0]).paid, false));
test('선납 회원은 미납 대신 마이너스 잔액으로 표시', () => {
  const ps = feeTotals([one('2026-12-05', 6, 0), one('2026-12-12', 6, 4)], 'month', MEM([{ date: '2026-12-01', amount: 2000 }, { date: '2026-12-10', amount: 10000 }]));
  eq([pick(ps[0]).unpaid, pick(ps[0]).balance, ps[0].unpaid], [0, 5000, 7000]);
});

test('엑셀로 내보내기: 금액은 숫자, 합계 줄, 한글 표시, 특수 글자 이름', () => {
  const p = feeTotals([S('2026-12-19', [M(['m1', 'm2'], ['m3', 'g1'], 6, 0)], { lateFees: { m1: { comment: true } } })], 'day', [{ id: 'm3', prepay: [{ date: '2026-12-01', amount: 10000 }] }])[0];
  const names = { m1: '가,나', m2: '=1+1', m3: '박"세' };
  const csv = feeCsv(p.people, (r) => names[r.memberId] || r.guestName);
  eq(csv[0], '\ufeff'); const L = csv.slice(1).trimEnd().split('\r\n');
  eq(L[0], '이름,패,0패,게임비,댓글지각,정모지각,불참,게스트비,합계,선납 넣음,선납에서 뺌,미납,선납 잔액');
  eq(L.find((x) => x.startsWith('"가,나"')), '"가,나",0,0,0,3000,0,0,0,3000,0,0,3000,');
  eq(L.find((x) => x.startsWith('"박""세"')), '"박""세",1,1,6000,0,0,0,0,6000,10000,6000,0,4000');
  eq(L.some((x) => x.startsWith("'=1+1,")), true);
  eq(L[L.length - 1], '합계,2,2,12000,3000,0,0,0,15000,10000,6000,9000,');
});

// 게스트비
const gFee = (s) => { const x = sessionFees(s).find((r) => r.key === 'guest:김민수G'); return [x.guestFee, x.total]; };
test('게스트비: 12-26부터 게스트에게만 자동 5,000원, 진 게임비와 따로 더함', () => {
  const s = S('2026-12-26', [M(['m1', 'm2'], ['m3', 'g1'], 6, 4)]);
  eq(gFee(s), [5000, 6000]); eq(sessionFees(s).filter((x) => x.memberId).every((x) => x.guestFee === 0), true);
});
test('게스트비: 그 전 모임은 자동으로 안 붙고, 직접 넣으면 붙음', () => {
  eq(gFee(S('2026-12-19', [])), [0, 0]); eq(gFee(S('2026-12-19', [], { lateFees: { g1: { guest: true } } })), [5000, 5000]);
});
test('게스트비: 직접 빼면 0, 지각비는 그대로', () => eq(gFee(S('2026-12-26', [], { lateFees: { g1: { guest: false, comment: true } } })), [0, 3000]));
test('게스트비: 불참한 게스트는 불참비만', () => { const s = S('2026-12-26', []); s.attendees[3].absent = true; eq(gFee(s), [0, 3000]); });
test('게스트비: 월별 합계와 미납에 포함', () => { const p = feeTotals([S('2026-12-26', []), S('2027-01-02', [])], 'year'); eq(p.map((x) => [x.total, x.unpaid]), [[5000, 5000], [5000, 5000]]); });
test('게임비 표 순서: 게임비 많은 순, 같으면 가나다, 게스트도 섞임', () => {
  const p = [{ n: '나', game: 1000, total: 9000 }, { n: '손님', game: 6000 }, { n: '가', game: 1000 }, { n: '다', game: 0, total: 5000 }];
  eq(feeOrder(p, (r) => r.n).map((r) => r.n), ['손님', '가', '나', '다']);
});
