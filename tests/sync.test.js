import { test, eq, ok } from './harness.js';
import { openStore } from '../js/store.js';
import { withSync } from '../js/sync.js';
import { splitSession, joinSession, splitMember, joinMember, diff, apply } from '../js/core/pieces.js';
import { hasRecord } from '../js/core/roster.js';
import { newSession } from '../js/core/session-ops.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const mem = (id, name, o = {}) => ({ id, name, phone: '', manualRank: null, active: true, status: 'regular', ...o });
const P = ['가', '나', '다', '라', '마', '바', '사', '아'];
const people = (pre = 'm') => P.map((n, i) => mem(pre + i, n));
function day(pre = 'm', date = '2026-12-26') {
  const p = (i) => pre + i, s = newSession(date, []);
  s.attendees = P.map((_, i) => ({ pid: p(i), memberId: p(i), arrive: null, leave: null }));
  s.rounds = ['13:00', '13:30'].map((time, index) => ({ index, time, locked: false, rest: [], matches: [
    { court: 1, a: [p(0), p(1)], b: [p(2), p(3)], score: null }, { court: 2, a: [p(4), p(5)], b: [p(6), p(7)], score: null }] }));
  return s;
}
// 인터넷 저장소 흉내: 기기마다 온라인/오프라인을 바꿀 수 있고, 못 보낸 것은 다시 연결되면 순서대로 간다
function fakeCloud() {
  const docs = { members: {}, sessions: {} }; let meta = null; const devices = [];
  const all = (k) => Object.entries(docs[k]).map(([id, p]) => ({ id, pieces: { ...p } }));
  const device = () => {
    const d = { online: true, box: [], subs: [], writes: 0 };
    const emit = () => { if (d.online) d.subs.forEach(({ kind, cb }) => cb(all(kind).map((x) => ({ ...x, pending: d.box.some((w) => w.kind === kind && w.id === x.id) })))); };
    const flush = () => { while (d.online && d.box.length) { const w = d.box.shift(); docs[w.kind][w.id] = apply(docs[w.kind][w.id] || {}, w.d); w.res(); } devices.forEach((x) => x.emit()); };
    d.emit = emit; devices.push(d);
    d.setOnline = (v) => { d.online = v; if (v) flush(); };
    d.remote = {
      listen: (kind, cb) => { const x = { kind, cb }; d.subs.push(x); setTimeout(emit); return () => { d.subs = d.subs.filter((y) => y !== x); }; },
      write: (kind, id, dd) => { d.writes++; return new Promise((res) => { d.box.push({ kind, id, d: dd, res }); setTimeout(flush, 5); }); },
      readAll: async (dev) => ({ members: all('members'), sessions: all('sessions'), ready: !!meta?.ready, busy: !!meta && !meta.ready && meta.by !== dev }),
      claim: async (dev) => { if (meta && meta.by !== dev) return false; meta = { by: dev }; return true; },
      finish: async () => { meta.ready = true; },
    };
    return d;
  };
  return { docs, device };
}
const never = () => ({ lineup: () => { throw new Error('대진을 물으면 안 됨'); }, score: () => { throw new Error('점수를 물으면 안 됨'); } });
let n = 0;
async function makeDevice(cloud, members = [], sessions = []) {
  const name = 'tenia-sync-' + (++n);
  await new Promise((r) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = r; });
  const raw = await openStore(name); await raw.putAll(members, sessions);
  const store = withSync(raw, name); await store.sync.load();
  return { name, raw, store, net: cloud.device(), session: async () => (await store.getSessions())[0] };
}
async function pair(a = [people(), [day()]], b = [[], []]) {
  const cloud = fakeCloud(), A = await makeDevice(cloud, ...a), B = await makeDevice(cloud, ...b);
  await A.store.sync.join(A.net.remote, never, async () => true); await wait();
  await B.store.sync.join(B.net.remote, never, async () => true); await wait();
  return { cloud, A, B };
}
const scores = (s) => s.rounds.map((r) => r.matches.map((m) => (m.score ? `${m.score.a}:${m.score.b}` : '-')).join(' '));
async function score(D, r, m, a, b) { const s = await D.session(); s.rounds[r].matches[m].score = { a, b }; await D.store.putSession(s); }

test('조각: 나눴다 붙이면 그대로', () => {
  const s = { ...day(), mode: 'level', levelMoves: { A: { up: 'none' } }, feePaid: { m0: true }, lateFees: { m1: { meeting: true } }, grades: { m0: 'A' }, warnings: [{ message: 'x' }] };
  s.rounds[0].matches[0].score = { a: 6, b: 2 }; s.rounds[0].matches[1].started = true; s.rounds[1].excluded = ['m3']; s.attendees[2].absent = true;
  const back = joinSession(s.id, splitSession(s));
  eq(diff(splitSession(s), splitSession(back)), {}); eq(back.rounds[0].matches[0].score, { a: 6, b: 2 }); eq(back.rounds[1].index, 1);
  eq(back.attendees.map((a) => a.pid), s.attendees.map((a) => a.pid)); eq(back.levelMoves, s.levelMoves); eq(back.warnings, s.warnings);
  const m = mem('m1', '가', { prepay: [{ date: '2026-12-01', amount: 1 }], birthYear: 1977 }); eq(diff(splitMember(m), splitMember(joinMember('m1', splitMember(m)))), {});
});
test('맞추기: 한 기기 기록이 새 기기에 그대로 나타남', async () => { const { A, B } = await pair(); eq((await B.store.getMembers()).map((m) => m.name).sort(), P); eq(scores(await B.session()), scores(await A.session())); });
test('맞추기: 점수가 저절로 건너감, 지운 점수도 되살아나지 않음', async () => {
  const { A, B } = await pair(); await score(A, 0, 0, 6, 2); await wait(); eq(scores(await B.session())[0], '6:2 -');
  const s = await B.session(); s.rounds[0].matches[0].score = null; await B.store.putSession(s); await wait();
  eq([scores(await A.session())[0], scores(await B.session())[0]], ['- -', '- -']);
});
test('맞추기: 둘 다 끊긴 채 다른 경기 점수를 넣어도 둘 다 남음', async () => {
  const { A, B } = await pair(); A.net.setOnline(false); B.net.setOnline(false);
  await score(A, 0, 0, 6, 1); await score(A, 1, 0, 6, 4); await score(B, 0, 1, 3, 6); await wait(); A.net.setOnline(true); B.net.setOnline(true); await wait();
  for (const D of [A, B]) eq(scores(await D.session()), ['6:1 3:6', '6:4 -']);
});
test('맞추기: 옛 화면을 붙들고 저장해도 그새 온 점수를 지우지 않음', async () => {
  const { A, B } = await pair(); const old = await B.session(); await score(A, 0, 0, 6, 1); await wait();
  old.rounds[0].matches[1].score = { a: 2, b: 6 }; await B.store.putSession(old); await wait();
  for (const D of [A, B]) eq(scores(await D.session())[0], '6:1 2:6');
});
test('맞추기: 끊긴 채 고치고 앱을 껐다 켜도 올라감', async () => {
  const { cloud, A, B } = await pair(); A.net.setOnline(false); await score(A, 0, 0, 6, 3); A.store.sync.disconnect(); A.net.box = [];
  await score(B, 0, 1, 1, 6); await wait();
  const again = { ...A, store: withSync(A.raw, A.name), net: cloud.device() }; await again.store.sync.load(); again.store.sync.connect(again.net.remote); await wait();
  for (const D of [again, B]) eq(scores(await (await D.store.getSessions())[0])[0], '6:3 1:6');
});
test('맞추기: 두 기기가 같은 날 새 모임을 따로 만들어도 참가자가 모두 남음', async () => {
  const { A, B } = await pair([people(), []]); A.net.setOnline(false); B.net.setOnline(false);
  const mk = (ids, o) => ({ ...newSession('2027-01-02', []), ...o, attendees: ids.map((id) => ({ pid: id, memberId: id, arrive: null, leave: null })) });
  await A.store.putSession(mk(['m0', 'm1'], { courts: 2 })); await B.store.putSession(mk(['m2'], {})); A.net.setOnline(true); await wait(); B.net.setOnline(true); await wait();
  for (const D of [A, B]) { const s = await D.session(); eq(s.attendees.map((a) => a.pid).sort(), ['m0', 'm1', 'm2']); eq(s.courts, 2); }
});
test('맞추기: 회원 정보를 두 기기에서 다른 칸씩 고쳐도 둘 다 남음', async () => {
  const { A, B } = await pair(); const get = async (D) => (await D.store.getMembers()).find((m) => m.id === 'm0'); A.net.setOnline(false);
  await A.store.putMember({ ...(await get(A)), phone: '1' }); await B.store.putMember({ ...(await get(B)), manualGrade: 'A' }); A.net.setOnline(true); await wait();
  for (const D of [A, B]) { const m = await get(D); eq([m.phone, m.manualGrade], ['1', 'A']); }
});
test('맞추기: 회원을 따로 넣은 기기(번호가 다름)도 이름으로 합쳐짐', async () => {
  const mine = day(); mine.rounds[0].matches[0].score = { a: 6, b: 0 }; const other = day('x'); other.rounds[1].matches[1].score = { a: 4, b: 6 };
  const { A, B } = await pair([people(), [mine]], [[...people('x'), mem('x9', '자')], [other]]);
  for (const D of [A, B]) { eq((await D.store.getMembers()).length, 9); eq(scores(await D.session()), ['6:0 -', '- 4:6']); ok(!JSON.stringify(await D.session()).includes('"x0')); }
});
test('맞추기: 다시 섞은 라운드는 통째로 바뀌고 한 사람이 두 번 나오지 않음', async () => {
  const { A, B } = await pair(); A.net.setOnline(false); B.net.setOnline(false);
  const swap = async (D, i, j) => { const s = await D.session(), m = s.rounds[0].matches; [m[0].a[i], m[1].a[j]] = [m[1].a[j], m[0].a[i]]; await D.store.putSession(s); };
  await swap(A, 0, 0); await swap(B, 1, 1); A.net.setOnline(true); await wait(); B.net.setOnline(true); await wait();
  const [x, y] = [await A.session(), await B.session()]; eq(x.rounds[0].matches, y.rounds[0].matches);
  eq(new Set(x.rounds[0].matches.flatMap((m) => [...m.a, ...m.b])).size, 8);
});
test('맞추기: 바뀐 것이 없으면 더 올리지 않음(서로 계속 주고받지 않음)', async () => { const { A, B } = await pair(); await score(A, 0, 0, 6, 2); await wait(); const w = [A.net.writes, B.net.writes]; await wait(200); eq([A.net.writes, B.net.writes], w); eq(B.net.writes, 0); eq(A.store.sync.pending(), 0); });
test('맞추기: 넣자마자 되돌려도 되돌린 값이 남음', async () => { const { A, B } = await pair(); await score(A, 0, 0, 6, 2); const s = await A.session(); s.rounds[0].matches[0].score = null; await A.store.putSession(s); await wait(); for (const D of [A, B]) eq(scores(await D.session())[0], '- -'); });
test('맞추기: 그만두면 아무것도 바뀌지 않음', async () => { const cloud = fakeCloud(), A = await makeDevice(cloud, people(), [day()]); eq(await A.store.sync.join(A.net.remote, never, async () => false), null); eq([A.net.writes, A.store.sync.joined], [0, false]); });
test('맞추기: 백업에 맞추기 상태가 안 들어가고, 불러오면 맞추기가 끊김', async () => { const { A } = await pair(); const j = await A.store.exportBackup(); ok(!j.includes('sync:')); await A.store.importBackup(j); await A.store.sync.load(); eq(A.store.sync.joined, false); });
test('백업: 함께 쓰는 분 이메일은 파일에 들어가지 않음', async () => { const { A } = await pair(); for (const k of ['allowedEmails', 'shareEmails']) await A.store.setSetting(k, ['a@b.com']); await A.store.setSetting('shareEmail', 'a@b.com'); ok(!(await A.store.exportBackup()).includes('a@b.com')); });

const names = async (D) => (await D.store.getMembers()).map((m) => m.name).sort().join('');
const plus = () => [[...people(), mem('m9', '자', { phone: '010-1' })], [day()]];
test('삭제: 한 기기에서 지우면 다른 기기에서도 지워지고 연락처도 인터넷에서 없어짐', async () => {
  const { cloud, A, B } = await pair(plus()); await A.store.deleteMember('m9'); await wait();
  for (const D of [A, B]) eq(await names(D), P.slice().sort().join('')); eq(cloud.docs.members.m9, { x: 'true' });
  const w = [A.net.writes, B.net.writes]; await wait(150); eq([A.net.writes, B.net.writes], w);
});
test('삭제: 끊긴 채 지우고 앱을 껐다 켜도 되살아나지 않음', async () => {
  const { cloud, A, B } = await pair(plus()); A.net.setOnline(false); await A.store.deleteMember('m9'); A.store.sync.disconnect(); A.net.box = [];
  const again = { ...A, store: withSync(A.raw, A.name), net: cloud.device() }; await again.store.sync.load(); again.store.sync.connect(again.net.remote); await wait();
  for (const D of [again, B]) ok(!(await names(D)).includes('자'));
});
test('삭제: 지우는 사이 다른 기기가 연락처를 고쳐도 지워짐', async () => {
  const { cloud, A, B } = await pair(plus()); B.net.setOnline(false); const m = (await B.store.getMembers()).find((x) => x.id === 'm9'); await B.store.putMember({ ...m, phone: '010-2' });
  await A.store.deleteMember('m9'); await wait(); B.net.setOnline(true); await wait(); for (const D of [A, B]) ok(!(await names(D)).includes('자')); eq(cloud.docs.members.m9, { x: 'true' });
});
test('삭제: 지우는 사이 다른 기기가 참가자로 넣었으면 살림', async () => {
  const { A, B } = await pair(plus()); B.net.setOnline(false); const s = await B.session(); s.attendees.push({ pid: 'm9', memberId: 'm9', arrive: null, leave: null }); await B.store.putSession(s);
  await A.store.deleteMember('m9'); await wait(); B.net.setOnline(true); await wait(150);
  for (const D of [A, B]) { ok((await names(D)).includes('자')); eq((await D.session()).attendees.length, 9); eq((await D.store.getMembers()).find((x) => x.id === 'm9').phone, '010-1'); }
});
test('삭제: 지운 뒤 새로 맞추기 시작한 기기에도 나타나지 않음', async () => {
  const { cloud, A } = await pair(plus()); await A.store.deleteMember('m9'); await wait(); const C = await makeDevice(cloud); await C.store.sync.join(C.net.remote, never, async () => true); await wait(); eq(await names(C), P.slice().sort().join(''));
});
test('삭제: 기록 있는 회원 구분', () => { eq([hasRecord({ id: 'm0' }, [day()]), hasRecord({ id: 'm9' }, [day()]), hasRecord({ id: 'm9', prepay: [{ date: 'd', amount: 1 }] }, []), hasRecord({ id: 'm9', prepay: [] }, [])], [true, false, true, false]); });
test('백업: 회원에 이은 이메일도 파일에 들어가지 않음', async () => { const { A } = await pair(); await A.store.putMember({ id: 'mail1', name: '홍길동', email: 'a@b.com' }); const t = await A.store.exportBackup(); ok(t.includes('홍길동') && !t.includes('a@b.com')); });
