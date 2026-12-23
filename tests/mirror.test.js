import { test, eq, ok } from './harness.js';
import { createMirror, forView, makeKey, viewKeyOf } from '../js/mirror.js';
import { createViewStore, lockView } from '../js/viewer.js';
import { splitMember, splitSession, apply } from '../js/core/pieces.js';
import { newSession } from '../js/core/session-ops.js';
import { h } from '../js/ui/util.js';

const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));
// 인터넷 흉내: 원래 자료 main, 사본 view[열쇠]. 규칙처럼 지금 열쇠가 아니면 쓰기를 막는다
function fake() {
  const main = { members: {}, sessions: {} }, view = {}; let key = null; const subs = new Set(), n = { writes: 0 };
  const at = (k, kind) => ((view[k] ||= { members: {}, sessions: {} })[kind]);
  const docs = (o) => Object.entries(o).map(([id, p]) => ({ id, pieces: { ...p }, pending: false }));
  const sub = (fn) => { subs.add(fn); setTimeout(fn); return () => subs.delete(fn); };
  const emit = () => subs.forEach((fn) => fn());
  const remote = () => ({
    listen: (kind, cb) => sub(() => cb(docs(main[kind]))),
    view: {
      watchKey: (cb) => { let last; return sub(() => { if (key !== last) { last = key; cb(key); } }); },
      setKey: async (k) => { key = k; emit(); }, listen: (k, kind, cb) => sub(() => cb(docs(at(k, kind)))),
      write: async (k, kind, id, d) => { if (k !== key) throw Object.assign(new Error('x'), { code: 'permission-denied' }); n.writes++; at(k, kind)[id] = apply(at(k, kind)[id] || {}, d); emit(); },
      clear: async (k) => { delete view[k]; },
    },
  });
  return { main, view, n, remote, emit, put(kind, id, p) { main[kind][id] = p; emit(); } };
}
const M = { id: 'm1', name: '홍길동', phone: '010-1234-5678', email: 'a@b.com', birthYear: 1970, manualRank: 3, active: true, status: 'regular' };
const run = async () => { const c = fake(); c.put('members', 'm1', splitMember(M)); c.put('sessions', 's1', splitSession({ ...newSession('2026-12-26', []), id: 's1' })); const m = createMirror({ delay: () => 1 }); m.start(c.remote()); await wait(); return { c, m }; };

test('보기 링크: 열쇠는 짐작하기 어려운 긴 글자이고 주소에서 읽힘', () => { const k = makeKey(); eq(k.length, 24); ok(k !== makeKey()); eq(viewKeyOf('#view=' + k), k); eq(viewKeyOf('#view=short'), null); eq(viewKeyOf(''), null); });
test('보기 링크: 만들기 전에는 사본이 없음', async () => { const { c, m } = await run(); eq(m.status, 'off'); eq(c.n.writes, 0); m.stop(); });
test('보기 링크: 만들면 사본이 생기고 연락처는 들어가고 이메일·수기순위는 안 들어감', async () => {
  const { c, m } = await run(); await m.change('K1'); await wait(80);
  const all = JSON.stringify(c.view); ok(all.includes('홍길동')); ok(all.includes('1234') && !all.includes('a@b.com') && !all.includes('manualRank')); ok(c.view.K1.sessions.s1); m.stop();
});
test('보기 링크: 바뀐 것만 옮기고, 두 기기가 돌아도 원래 자료와 같아짐', async () => {
  const { c, m } = await run(); const m2 = createMirror({ delay: () => 5 }); m2.start(c.remote()); await m.change('K1'); await wait(80);
  const before = c.n.writes; await wait(60); eq(c.n.writes, before);
  c.put('members', 'm1', splitMember({ ...M, name: '홍길순', phone: undefined })); await wait(80);
  eq(c.view.K1.members.m1, forView(c.main.members.m1)); m.stop(); m2.stop();
});
test('보기 링크: 새 링크로 바꾸면 옛 사본을 지우고 새 사본을 만듦, 끄면 모두 지움', async () => {
  const { c, m } = await run(); await m.change('K1'); await wait(80); await m.change('K2'); await wait(80);
  eq(Object.keys(c.view).filter((k) => Object.keys(c.view[k].members).length), ['K2']); eq(m.key, 'K2');
  await m.change(null); await wait(80); eq(Object.values(c.view).filter((v) => Object.keys(v.members).length).length, 0); eq(m.status, 'off'); m.stop();
});
test('보기 화면 저장소: 사본을 읽고, 지운 회원은 빼고, 저장은 막음', async () => {
  const s = createViewStore(); ok(!s.loaded); s.set('members', [{ id: 'm1', pieces: forView(splitMember(M)) }, { id: 'm2', pieces: { x: 'true' } }]); s.set('sessions', []); ok(s.loaded);
  const list = await s.getMembers(); eq(list.length, 1); eq([list[0].name, list[0].phone, list[0].email], ['홍길동', M.phone, undefined]);
  let blocked = false; try { await s.putMember(M); } catch { blocked = true; } ok(blocked);
});
test('보기 화면: 표시(data-ok)한 버튼만 눌림', () => {
  let n = 0; const hit = () => { n++; }; const root = h('div', {}, h('button', { class: 'chip', onclick: hit }, '고치기'), h('button', { class: 'primary', onclick: hit }, '다시 섞기'), h('div', { class: 'court', onclick: hit }, h('button', { class: 'slot', onclick: hit }, '이름')), h('button', { class: 'secondary', 'data-ok': true, onclick: hit }, '보기'));
  lockView(root); root.querySelectorAll('button, .court').forEach((b) => b.click()); eq(n, 1); eq(root.textContent, '고치기이름보기');
});
