import { test, eq, ok } from './harness.js';
import { openStore } from '../js/store.js';
import { regenerate, checkRound } from '../js/core/schedule.js';
import { applySlotPick, remapRounds, pickCurrentSession, setAttendeeTime } from '../js/core/session-ops.js';
import { makePlayers, gen, T6 } from './schedule-helpers.js';
import { sess, M } from './fixtures.js';

// #1 잘못된 백업이 데이터를 지우면 안 됨
const fresh = () => new Promise((res) => { const r = indexedDB.deleteDatabase('tenia-fix'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
const S1 = sess('2026-12-19', [M(['m1','m2'], ['m3','m4'], 6, 4)]);
test('id 없는 세션이 든 백업은 거부하고 기존 데이터 유지', async () => {
  await fresh(); const s = await openStore('tenia-fix'); await s.putSession(S1); await s.putMember({ id: 'm1', name: 'a', gender: 'M', active: true });
  let threw = false;
  try { await s.importBackup(JSON.stringify({ schemaVersion: 1, members: [], sessions: [{ date: '2026-12-26', attendees: [], rounds: [] }], settings: {} })); } catch { threw = true; }
  ok(threw); eq((await s.getSessions()).length, 1); eq((await s.getMembers()).length, 1); s.close();
});
test('rounds 없는 세션이 든 백업은 거부', async () => {
  const s = await openStore('tenia-fix'); let threw = false;
  try { await s.importBackup(JSON.stringify({ schemaVersion: 1, members: [], sessions: [{ id: 'x', date: '2026-12-26', attendees: [] }], settings: {} })); } catch { threw = true; }
  ok(threw); eq((await s.getSessions()).length, 1); s.close();
});

// #2 맞바꾸기가 다른 점수 경기를 건드리는지 알려야 함
const round = { index: 0, time: '13:00', locked: false, rest: ['p9'], matches: [
  { court: 1, a: ['p1', 'p2'], b: ['p3', 'p4'], score: null },
  { court: 2, a: ['p5', 'p6'], b: ['p7', 'p8'], score: { a: 6, b: 3 } }] };
test('다른 점수 경기 사람과 맞바꾸면 touchedScored', () => { const r = applySlotPick(round, 1, 'a', 0, 'p5'); ok(r.touchedScored); eq(r.round.matches[1].a[0], 'p1'); eq(r.round.matches[0].a[0], 'p5'); ok(r.round.locked); });
test('쉬는 사람과 바꾸면 touchedScored 아님', () => ok(!applySlotPick(round, 1, 'a', 0, 'p9').touchedScored));
test('원본 라운드는 바뀌지 않음', () => { applySlotPick(round, 1, 'a', 0, 'p5'); eq(round.matches[0].a[0], 'p1'); });

// #3 오늘 이미 지난(진행 중) 라운드는 다시 짜지 않음
test('regenerate keepThrough: 지난 라운드 그대로', () => {
  const P = makePlayers(20); const r = gen(P, 4, { rankOrder: P.map(p => p.pid) });
  const s = { id: 's', date: '2026-12-19', courts: 3, start: '13:00', end: '16:00', slotMin: 30, mixed: false, attendees: [], grades: {}, rounds: JSON.parse(JSON.stringify(r.rounds)) };
  const out = regenerate(s, P, P.map(p => p.pid), 777, { keepThrough: 1 });
  eq(out.rounds[0].matches, s.rounds[0].matches); eq(out.rounds[1].matches, s.rounds[1].matches);
});

// #4 시각이 바뀌면 시각 기준으로 옮기고, 고정 라운드 시각이 없어지면 거부
const kept = (time, extra = {}) => ({ index: 0, time, locked: true, matches: [{ court: 1, a: ['p1','p2'], b: ['p3','p4'], score: { a: 6, b: 1 } }], rest: [], ...extra });
test('시작을 늦추면 13:00 점수 라운드가 사라지므로 거부', () => ok(remapRounds([kept('13:00')], ['13:30','14:00']).error));
test('끝을 늘리면 시각 그대로 유지', () => { const r = remapRounds([kept('13:00'), { index: 1, time: '13:30', locked: false, matches: [], rest: [] }], ['13:00','13:30','14:00']); ok(!r.error); eq(r.rounds.map(x => x.time), ['13:00','13:30','14:00']); ok(r.rounds[0].locked); eq(r.rounds[2].matches, []); });
test('시작을 앞당기면 점수 라운드가 같은 시각 자리로', () => { const r = remapRounds([kept('13:00')], ['12:30','13:00']); ok(!r.error); eq(r.rounds[1].matches[0].score, { a: 6, b: 1 }); eq(r.rounds[1].index, 1); eq(r.rounds[0].matches, []); });

// #5 명단에서 빠진 사람이 고정 라운드에 남으면 block 표시
test('checkRound: 참가자가 아닌 사람 → block', () => { const ctx = { grades: {}, genders: {}, mixed: false, avail: { p1: T6.map(() => true), p2: T6.map(() => true), p3: T6.map(() => true) }, earlierRounds: [] }; ok(checkRound({ index: 0, matches: [{ court: 1, a: ['p1','p2'], b: ['p3','gone'] }] }, ctx).some(i => i.code === 'NOT_ATTENDING' && i.block)); });

// #6 다른 날짜 새 모임 초안을 열 수 있어야 함
test('새 모임 초안을 sessionId로 고름', () => { const draft = { id: 's_2027-01-02', date: '2027-01-02' }; const st = { sessions: [{ id: 's_2026-12-19', date: '2026-12-19' }], draft, sessionId: draft.id }; eq(pickCurrentSession(st, '2026-12-19').id, 's_2027-01-02'); });
test('없으면 다가오는 토요일 모임', () => { const st = { sessions: [{ id: 's_2026-12-19', date: '2026-12-19' }], draft: null, sessionId: null }; eq(pickCurrentSession(st, '2026-12-19').id, 's_2026-12-19'); });
test('아무것도 없으면 새 초안', () => { const st = { sessions: [], draft: null, sessionId: null }; const s = pickCurrentSession(st, '2026-12-19'); eq([s.date, st.draft.id, st.sessionId], ['2026-12-19', s.id, s.id]); });

// #9 잘못된 늦참·조퇴 조합은 이전 값을 지우지 않음
test('늦참이 조퇴보다 늦으면 거부하고 그대로', () => { const a = { arrive: null, leave: '14:00' }; const r = setAttendeeTime(a, 'arrive', '14:30'); ok(r.error); eq(a, { arrive: null, leave: '14:00' }); });
test('정상 시각은 반영', () => { const a = { arrive: null, leave: null }; ok(!setAttendeeTime(a, 'leave', '15:00').error); eq(a.leave, '15:00'); });
