import { test, eq } from './harness.js';
import { createCloud } from '../js/cloud.js';
const tick = () => new Promise((r) => setTimeout(r));
const err = (code) => Object.assign(new Error(code), { code });
function fake(answer) { let cb; return { sdk: { onUser: (f) => { cb = f; f(null); }, allowedEmails: () => answer() }, login: (email) => cb(email && { email }) }; }
test('로그인: 시작하면 로그인 전 상태', async () => { const f = fake(); const c = createCloud(async () => f.sdk); await c.start(); eq(c.status, 'out'); });
test('로그인: 허락된 계정이면 명단을 받음', async () => { const f = fake(async () => ['a@b.com', 'c@d.com']); const c = createCloud(async () => f.sdk); await c.start(); f.login('a@b.com'); await tick(); eq([c.status, c.email, c.allowed], ['ok', 'a@b.com', ['a@b.com', 'c@d.com']]); });
test('로그인: 허락 안 된 계정은 막힘', async () => { const f = fake(async () => { throw err('permission-denied'); }); const c = createCloud(async () => f.sdk); await c.start(); f.login('x@y.com'); await tick(); eq([c.status, c.allowed], ['denied', []]); });
test('로그인: 인터넷이 없으면 막힘이 아니라 연결 안 됨, 다시 시도 가능', async () => { let on = false; const f = fake(async () => { if (!on) throw err('unavailable'); return ['a@b.com']; }); const c = createCloud(async () => f.sdk); await c.start(); f.login('a@b.com'); await tick(); const before = c.status; on = true; await c.retry(); eq([before, c.status], ['offline', 'ok']); });
test('로그인: 확인 중 로그아웃하면 늦은 답을 버림', async () => { let go; const f = fake(() => new Promise((r) => { go = r; })); const c = createCloud(async () => f.sdk); await c.start(); f.login('a@b.com'); f.login(null); go(['a@b.com']); await tick(); eq([c.status, c.allowed], ['out', []]); });
test('로그인: 처음 불러오기에 실패해도 다시 시도 가능', async () => { let n = 0; const f = fake(); const c = createCloud(async () => { if (!n++) throw new Error('net'); return f.sdk; }); await c.start(); const before = c.status; await c.retry(); eq([before, c.status], ['offline', 'out']); });
