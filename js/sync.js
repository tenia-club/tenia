// 이 기기의 저장소와 인터넷 저장소를 맞춘다. 화면은 늘 이 기기 저장소만 본다.
// base = 마지막으로 인터넷과 같았던 내용. 지금 내용과 base가 다르면 아직 못 올린 수정이다(앱을 껐다 켜도 남는다)
import { splitMember, joinMember, splitSession, joinSession, startOf, diff, apply, isEmpty } from './core/pieces.js';
import { mergeBackup } from './core/merge.js';
import { hasRecord } from './core/roster.js';

// 화면이 갖고 있는 회원·모임에 "읽었을 때의 내용"을 붙여 둔다. 저장할 때 그 화면에서 고친 조각만 골라낸다
// ({...m}로 베껴도 따라가고, 저장소와 백업 파일에는 들어가지 않는다)
const ORIGIN = Symbol('origin');
const KINDS = {
  members: { split: splitMember, join: joinMember },
  sessions: { split: splitSession, join: joinSession },
};
const NAMES = Object.keys(KINDS);
// 지운 회원은 내용을 모두 비우고 이 표시만 남긴다. 표시가 있어야 다른 기기가 되살리지 않는다
const GONE = { x: 'true' };
const isGone = (p) => !!p && 'x' in p;
const same = (a, b) => isEmpty(diff(a, b));

// 저장소를 감싸서 저장할 때마다 맞추기가 끼어들게 한다. 나머지 쓰는 법은 그대로다
export function withSync(store, deviceId) {
  let tail = Promise.resolve();
  const lock = (fn) => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
  let remote = null, stops = [], on = false;
  const fresh = () => ({ members: new Map(), sessions: new Map() });
  let latest = fresh(), sent = fresh(), flying = fresh(), ready = { members: false, sessions: false };
  const listeners = new Set();
  const sync = {
    status: 'off', // off(시작 전) · waiting(인터넷 기다림) · on · error
    joined: false,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    pending: () => NAMES.reduce((n, k) => n + flying[k].size, 0),
  };
  const tell = (changed = false) => listeners.forEach((fn) => fn(sync, changed));
  const setStatus = (s) => { sync.status = s; tell(); };
  const tag = (kind, x) => { x[ORIGIN] = KINDS[kind].split(x); return x; };

  const local = (kind) => (kind === 'members' ? store.getMembers() : store.getSessions());
  const blank = (kind, p) => (kind === 'sessions' && p['f:date'] ? startOf(JSON.parse(p['f:date'])) : {});
  const normal = (kind, id, p) => isGone(p) ? GONE : KINDS[kind].split(KINDS[kind].join(id, p));

  function push(kind, id, d) {
    if (isEmpty(d)) return;
    const run = remote;
    // 올린 것을 받은 내용에도 바로 반영해 둔다. 도착 확인이 새 내용보다 먼저 와도 옛 값으로 되돌아가지 않게
    const seen = latest[kind].get(id);
    latest[kind].set(id, { id, pending: false, ...seen, pieces: apply(seen?.pieces || {}, d) });
    flying[kind].set(id, (flying[kind].get(id) || 0) + 1);
    const landed = () => { const n = flying[kind].get(id) - 1; if (n) flying[kind].set(id, n); else flying[kind].delete(id); };
    run.write(kind, id, d).then(() => {
      if (remote !== run) return;
      landed(); tell();
      schedule();
    }, (e) => {
      if (remote !== run) return;
      console.warn('sync write', e);
      stop(); setStatus('error');
    });
  }

  // 이 기기에서 고친 것 저장 + 올리기. whole이면 넘겨받은 내용으로 통째로 바꾼다(파일 합치기)
  async function save(kind, items, whole = false) {
    const cur = new Map((await local(kind)).map((x) => [x.id, x]));
    const out = [], todo = [];
    for (const x of items) {
      const now = KINDS[kind].split(x), old = cur.get(x.id);
      let next = now;
      if (old) {
        const from = KINDS[kind].split(old);
        const origin = whole ? from : x[ORIGIN] || (kind === 'sessions' ? blank(kind, now) : from);
        next = apply(from, diff(origin, now));
      }
      const joined = KINDS[kind].join(x.id, next);
      out.push(joined);
      todo.push([x, joined]);
    }
    await store.applySync({ [kind]: out });
    for (const [x, joined] of todo) {
      tag(kind, x);
      if (!ready[kind]) continue; // 아직 인터넷 내용을 못 받았으면 받은 뒤에 한꺼번에 올린다
      const l = KINDS[kind].split(joined);
      const known = sent[kind].get(x.id) || (await store.getBase(kind, x.id)) || blank(kind, l);
      sent[kind].set(x.id, l);
      push(kind, x.id, diff(known, l));
    }
    tell();
  }

  // 이 기기에서 지우기 + 올리기. 끊겨 있으면 "base는 있는데 기록이 없는 것"으로 남아 다음에 올라간다
  async function remove(kind, id) {
    const old = (await local(kind)).find((x) => x.id === id);
    if (!old) return;
    await store.applySync({ remove: [[kind, id]] });
    if (ready[kind]) {
      const known = sent[kind].get(id) || (await store.getBase(kind, id)) || KINDS[kind].split(old);
      sent[kind].set(id, GONE);
      push(kind, id, diff(known, GONE));
    }
    tell();
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    const run = remote;
    lock(async () => { queued = false; if (remote === run && run) await receive(); }).catch((e) => { console.warn('sync receive', e); stop(); setStatus('error'); });
  }

  // 인터넷에서 온 내용을 이 기기에 섞는다: 여기서 고친 조각은 여기 것, 나머지는 인터넷 것
  async function receive() {
    const put = { members: [], sessions: [] }, base = [], up = [], gone = [];
    for (const kind of NAMES) {
      if (!latest[kind].size && !ready[kind]) continue;
      const mine = new Map((await local(kind)).map((x) => [x.id, KINDS[kind].split(x)]));
      const bases = await store.getBases(kind);
      const ids = new Set([...latest[kind].keys(), ...(ready[kind] ? mine.keys() : [])]);
      for (const id of ids) {
        const got = latest[kind].get(id);
        if (got?.pending || flying[kind].has(id)) continue; // 올린 것이 도착하면 다시 온다
        const l = mine.get(id), b = bases.get(id);
        // 지운 것: 인터넷에서 지워졌거나, 이 기기에서 지우고 아직 못 올렸거나
        const goneThere = isGone(got?.pieces), goneHere = !l && got && !goneThere && (isGone(sent[kind].get(id)) || (b && !isGone(b)));
        // 지워지는 사이 이 기기에서 대진에 넣었거나 선납한 회원은 살린다
        const keep = goneThere && l && kind === 'members' && hasRecord(KINDS[kind].join(id, l), await store.getSessions());
        if ((goneThere && !keep) || goneHere) {
          if (l) gone.push([kind, id]);
          if (!isGone(b)) base.push([kind, id, goneThere ? GONE : normal(kind, id, got.pieces)]);
          const d = diff(got.pieces, GONE);
          if (isEmpty(d)) sent[kind].delete(id); else { sent[kind].set(id, GONE); up.push([kind, id, d]); }
          continue;
        }
        const r = got ? normal(kind, id, got.pieces) : blank(kind, l);
        const known = sent[kind].get(id) || b || (l ? blank(kind, l) : {});
        const merged = keep ? l : normal(kind, id, apply(r, l ? diff(known, l) : {}));
        if (!l || !same(l, merged)) put[kind].push(KINDS[kind].join(id, merged));
        if (got && (!b || !same(b, r))) base.push([kind, id, r]);
        const d = diff(r, merged);
        if (isEmpty(d)) sent[kind].delete(id); else { sent[kind].set(id, merged); up.push([kind, id, d]); }
      }
    }
    const changed = put.members.length + put.sessions.length + gone.length > 0;
    if (changed || base.length) await store.applySync({ ...put, base, remove: gone });
    up.forEach((x) => push(...x));
    tell(changed);
  }

  function stop() {
    stops.forEach((f) => f()); stops = []; remote = null; queued = false;
    latest = fresh(); sent = fresh(); flying = fresh(); ready = { members: false, sessions: false };
  }

  function listen(r) {
    stop();
    remote = r;
    setStatus('waiting');
    stops = NAMES.map((kind) => r.listen(kind, (docs) => {
      if (remote !== r) return;
      for (const d of docs) latest[kind].set(d.id, d);
      ready[kind] = true;
      if (ready.members && ready.sessions && sync.status === 'waiting') setStatus('on');
      schedule();
    }, (e) => { if (remote !== r) return; console.warn('sync listen', e); stop(); setStatus('error'); }));
  }

  sync.load = async () => { sync.joined = !!(await store.getSetting('sync:on')); tell(); };
  // 로그인되면 부른다. 이 기기가 맞추기를 시작한 적이 있을 때만 움직인다
  sync.connect = (r) => { if (sync.joined) listen(r); };
  sync.disconnect = () => { stop(); setStatus('off'); };

  // 이 기기에서 처음 맞추기. 인터넷이 비어 있으면 이 기기 기록을 올리고, 있으면 이 기기 기록을 거기에 더한다
  // ask(인터넷 회원) → mergeBackup의 ask(mine = 인터넷, theirs = 이 기기). 그만두면 null
  sync.join = async (r, ask, confirm) => {
    const cloudData = await r.readAll(deviceId);
    if (cloudData.busy) return { busy: true };
    const data = { members: await store.getMembers(), sessions: await store.getSessions() };
    const theirs = Object.fromEntries(NAMES.map((k) => [k, cloudData[k].filter((d) => !isGone(d.pieces)).map((d) => KINDS[k].join(d.id, d.pieces))]));
    const first = !cloudData.ready;
    const m = first ? { members: data.members, sessions: data.sessions, summary: null } : await mergeBackup(theirs, data, ask(theirs.members));
    if (!m || !(await confirm({ first, members: data.members.length, sessions: data.sessions.length, cloudMembers: theirs.members.length, cloudSessions: theirs.sessions.length, summary: m.summary }))) return null;
    if (first) {
      if (!(await r.claim(deviceId))) return { busy: true };
      const old = Object.fromEntries(NAMES.map((k) => [k, new Map(cloudData[k].map((d) => [d.id, d.pieces]))]));
      await Promise.all(NAMES.flatMap((k) => data[k].map((x) => { const d = diff(old[k].get(x.id) || {}, KINDS[k].split(x)); return isEmpty(d) ? null : r.write(k, x.id, d); })));
      await r.finish(deviceId);
    }
    await lock(async () => {
      const all = Object.fromEntries(NAMES.map((k) => { const by = new Map((first ? [] : theirs[k]).map((x) => [x.id, x])); m[k].forEach((x) => by.set(x.id, x)); return [k, [...by.values()]]; }));
      const base = NAMES.flatMap((k) => (first ? data[k] : theirs[k]).map((x) => [k, x.id, KINDS[k].split(x)]));
      await store.replaceForSync(all, base, JSON.stringify(data));
    });
    sync.joined = true;
    listen(r);
    tell(true);
    return { first };
  };

  const wrapped = {
    ...store, sync,
    getMembers: async () => (await store.getMembers()).map((x) => tag('members', x)),
    getSessions: async () => (await store.getSessions()).map((x) => tag('sessions', x)),
    putMember: (m) => lock(() => (sync.joined ? save('members', [m]) : store.putMember(m))),
    putSession: (s) => lock(() => (sync.joined ? save('sessions', [s]) : store.putSession(s))),
    deleteMember: (id) => lock(() => (sync.joined ? remove('members', id) : store.deleteMember(id))),
    deleteSession: (id) => lock(() => (sync.joined ? remove('sessions', id) : store.deleteSession(id))),
    putAll: (ms, ss) => lock(async () => {
      if (!sync.joined) return store.putAll(ms, ss);
      await save('members', ms, true); await save('sessions', ss, true);
    }),
    // 백업 불러오기는 기록을 통째로 바꾸므로 맞추기를 끊는다. 다시 시작하면 인터넷 기록에 더해진다
    importBackup: (json) => lock(async () => { await store.importBackup(json); stop(); sync.joined = false; setStatus('off'); }),
  };
  return wrapped;
}
