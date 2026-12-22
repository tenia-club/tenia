import { test, eq, ok } from './harness.js';
import { mergeBackup, matchMembers } from '../js/core/merge.js';
import { openStore } from '../js/store.js';
import { sess, M } from './fixtures.js';

const mem = (id, name, o = {}) => ({ id, name, phone: '', manualRank: null, active: true, status: 'regular', ...o });
const P = ['가', '나', '다', '라', '마', '바', '사', '아'];
const side = (pre) => P.map((n, i) => mem(pre + i, n));
const day = (pre, s1, s2, date = '2026-12-26') => {
  const p = (i) => pre + i;
  const s = sess(date, [M([p(0), p(1)], [p(2), p(3)], ...(s1 || [])), M([p(4), p(5)], [p(6), p(7)], ...(s2 || []))]);
  s.id = 's_' + date; s.rounds.forEach((r, i) => { r.time = `1${3 + i}:00`; });
  return s;
};
const never = { lineup: () => { throw new Error('대진을 물으면 안 됨'); }, score: () => { throw new Error('점수를 물으면 안 됨'); } };
const always = (v) => ({ lineup: async () => v, score: async () => v });
const scores = (s) => s.rounds.map((r) => r.matches[0].score);

test('합치기: 서로 다른 코트 점수가 둘 다 남음', async () => {
  const r = await mergeBackup({ members: side('m'), sessions: [day('m', [6, 2])] }, { members: side('m'), sessions: [day('m', null, [3, 6])] }, never);
  eq(scores(r.sessions[0]), [{ a: 6, b: 2 }, { a: 3, b: 6 }]); eq(r.summary.scoresAdded, 1); eq(r.members.length, 0);
});
test('합치기: 회원 번호가 달라도 이름으로 맞추고 대진 속 번호도 바꿈', async () => {
  const t = day('x', null, [6, 1]); t.feePaid = { x0: true }; t.lateFees = { x1: { meeting: true } };
  const r = await mergeBackup({ members: side('m'), sessions: [day('m')] }, { members: side('x'), sessions: [t, day('x', [6, 0], null, '2027-01-02')] }, never);
  eq(r.summary.membersAdded, 0); eq(r.sessions[0].feePaid, { m0: true }); eq(r.sessions[0].lateFees, { m1: { meeting: true } });
  eq(r.sessions[1].rounds[0].matches[0].a, ['m0', 'm1']); eq(r.sessions[1].attendees[0].memberId, 'm0');
  ok(!JSON.stringify(r.sessions).includes('"x'));
});
test('합치기: 같은 파일을 두 번 합쳐도 그대로', async () => {
  const d = { members: side('m').map((m) => ({ ...m, prepay: [{ date: '2026-12-01', amount: 10000 }] })), sessions: [day('m', [6, 2])] };
  const r = await mergeBackup(d, JSON.parse(JSON.stringify(d)), never);
  eq([r.members.length, r.sessions.length], [0, 0]);
});
test('합치기: 점수가 다르면 묻고, 고른 점수를 씀. 좌우가 바뀌어도 맞춤', async () => {
  const t = day('m', [4, 6]); const m0 = t.rounds[0].matches[0]; [m0.a, m0.b] = [m0.b, m0.a]; // m2m3가 4 → m0m1이 6
  const same = await mergeBackup({ members: side('m'), sessions: [day('m', [6, 4])] }, { members: side('m'), sessions: [t] }, never);
  eq(same.sessions.length, 0);
  const mk = (v) => mergeBackup({ members: side('m'), sessions: [day('m', [6, 1])] }, { members: side('m'), sessions: [t] }, always(v));
  eq(scores((await mk('theirs')).sessions[0])[0], { a: 6, b: 4 }); eq((await mk('mine')).sessions.length, 0); eq(await mk(null), null);
});
test('합치기: 대진이 다르면 고른 대진을 쓰고, 같은 경기 점수는 옮김', async () => {
  const t = day('m', [6, 3], [6, 0]); const x = t.rounds[1].matches[0]; [x.a[1], x.b[1]] = [x.b[1], x.a[1]];
  let info; const ask = (v) => ({ ...never, lineup: async (i) => { info = i; return v; } });
  const mine = { members: side('m'), sessions: [day('m')] };
  const a = await mergeBackup(mine, { members: side('m'), sessions: [t] }, ask('mine'));
  eq(info.mine.lost, 1); eq(scores(a.sessions[0]), [{ a: 6, b: 3 }, null]);
  const b = await mergeBackup(mine, { members: side('m'), sessions: [t] }, ask('theirs'));
  eq(scores(b.sessions[0]), [{ a: 6, b: 3 }, { a: 6, b: 0 }]);
});
test('합치기: 이 기기에 대진이 없으면 묻지 않고 받음, 저쪽에 없으면 그대로', async () => {
  const empty = day('m'); empty.rounds = [];
  const r = await mergeBackup({ members: side('m'), sessions: [empty] }, { members: side('m'), sessions: [day('m', [6, 2])] }, never);
  eq(scores(r.sessions[0])[0], { a: 6, b: 2 });
  eq((await mergeBackup({ members: side('m'), sessions: [day('m', [6, 2])] }, { members: side('m'), sessions: [empty] }, never)).sessions.length, 0);
});
test('합치기: 게스트는 이름으로 맞춤', async () => {
  const mk = (g, sc) => { const s = day('m', sc); s.rounds[0].matches[0].a[0] = g; s.attendees[0] = { pid: g, memberId: null, guestName: '손님', arrive: null, leave: null }; return s; };
  const r = await mergeBackup({ members: side('m'), sessions: [mk('g_1')] }, { members: side('m'), sessions: [mk('g_2', [6, 5])] }, never);
  eq(scores(r.sessions[0])[0], { a: 6, b: 5 }); eq(r.sessions[0].attendees.length, 8);
});
test('합치기: 회원 빈 칸만 채우고 다른 값은 이 기기 것, 선납은 합침', async () => {
  const a = mem('m1', '가', { phone: '010-1', prepay: [{ date: '2026-12-01', amount: 10000 }] });
  const b = mem('x1', '가', { phone: '010-2', birthYear: 1980, prepay: [{ date: '2026-12-01', amount: 10000 }, { date: '2026-12-08', amount: 5000 }] });
  const r = await mergeBackup({ members: [a], sessions: [] }, { members: [b], sessions: [] }, never);
  const m = r.members[0]; eq([m.id, m.phone, m.birthYear, m.prepay.length], ['m1', '010-1', 1980, 2]); eq(r.summary.membersDiffer, ['가']);
});
test('합치기: 동명이인은 연락처가 같을 때만 맞춤', () => {
  const map = matchMembers([mem('m1', '가', { phone: '1' }), mem('m2', '가', { phone: '2' })], [mem('x1', '가', { phone: '2' }), mem('x2', '가')]);
  eq([map.get('x1'), map.get('x2')], ['m2', undefined]);
});
test('합치기: 저장은 한 번에, 설정(암호)은 그대로', async () => {
  const s = await openStore('tenia-merge-test');
  await s.setSetting('pinHash', 'mine'); await s.putMember(mem('m1', '가'));
  const t = s.readBackup(JSON.stringify({ schemaVersion: 1, members: [mem('x2', '나')], sessions: [day('m')], settings: { pinHash: 'other' } }));
  const r = await mergeBackup({ members: await s.getMembers(), sessions: await s.getSessions() }, t, never);
  await s.putAll(r.members, r.sessions);
  eq([(await s.getMembers()).length, (await s.getSessions()).length, await s.getSetting('pinHash')], [2, 1, 'mine']);
  s.close(); indexedDB.deleteDatabase('tenia-merge-test');
});
