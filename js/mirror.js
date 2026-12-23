// 보기 전용 링크: 회원들이 볼 내용을 인터넷의 view/{열쇠} 아래에 한 벌 더 둔다.
// 함께 쓰는 분의 기기가 켜져 있는 동안, 원래 자료(club)와 다른 조각만 골라 사본에 옮긴다.
// 여러 기기가 같이 돌아도 마지막에는 원래 자료와 같아진다. 여기서 실패해도 원래 자료 맞추기에는 영향이 없다
import { diff, isEmpty } from './core/pieces.js';

const KINDS = ['members', 'sessions'];
// 사본에 넣지 않는 것: 운영자 이메일, 수기순위(순위는 회원에게 안 보인다)
const HIDE = ['f:email', 'f:manualRank'];
export const forView = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !HIDE.includes(k)));

export function makeKey() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
}
export const viewKeyOf = (hash) => /^#view=([\w-]{20,})$/.exec(hash || '')?.[1] || null;

export function createMirror({ delay = () => 1000 + Math.random() * 3000 } = {}) {
  let remote = null, stopKey = null, stops = [], timer = null, main, copy;
  const listeners = new Set();
  const mirror = {
    status: 'off', key: null, // off · on · error(규칙이 아직 없거나 막힘)
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    start(r) {
      if (remote === r || !r?.view) return;
      mirror.stop();
      remote = r;
      stopKey = r.view.watchKey((key) => { if (remote === r) follow(key); }, (e) => { if (remote === r) fail(e); });
    },
    stop() { unfollow(); stopKey?.(); stopKey = null; remote = null; set({ status: 'off', key: null }); },
    // 새 열쇠로 바꾸면 규칙이 옛 열쇠를 바로 막는다. 옛 사본도 지운다. key가 null이면 보여 주기를 그만둔다
    async change(key) {
      const r = remote, old = mirror.key;
      await r.view.setKey(key);
      if (old) await r.view.clear(old).catch((e) => console.warn('view clear', e));
    },
  };
  function set(next) { Object.assign(mirror, next); listeners.forEach((fn) => fn(mirror)); }
  function unfollow() { clearTimeout(timer); timer = null; stops.forEach((f) => f()); stops = []; }
  function fail(e) { console.warn('view', e); unfollow(); set({ status: 'error' }); }
  function follow(key) {
    unfollow();
    main = {}; copy = {};
    set({ key, status: key ? 'on' : 'off' });
    if (!key) return;
    const r = remote, still = () => remote === r && mirror.key === key && mirror.status === 'on';
    const later = () => { if (!timer && still()) timer = setTimeout(() => { timer = null; if (still()) copyOver(r, key, still); }, delay()); };
    for (const kind of KINDS) {
      stops.push(r.listen(kind, (docs) => { main[kind] = docs; later(); }, (e) => { if (still()) fail(e); }));
      stops.push(r.view.listen(key, kind, (docs) => { copy[kind] = new Map(docs.map((d) => [d.id, d])); later(); }, (e) => { if (still()) fail(e); }));
    }
  }
  function copyOver(r, key, still) {
    for (const kind of KINDS) {
      if (!main[kind] || !copy[kind]) continue;
      for (const d of main[kind]) {
        const c = copy[kind].get(d.id);
        if (d.pending || c?.pending) continue; // 도착하면 다시 온다
        const x = diff(c?.pieces || {}, forView(d.pieces));
        if (!isEmpty(x)) r.view.write(key, kind, d.id, x).catch((e) => { if (still()) fail(e); });
      }
    }
  }
  return mirror;
}
