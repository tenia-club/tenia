// IndexedDB 저장소. 모든 변경은 즉시 저장된다
export const SCHEMA_VERSION = 1;
const STORES = ['members', 'sessions', 'settings'];

export function migrate(data, fromVersion) {
  // 버전이 올라가면 여기서 예전 형식을 새 형식으로 바꾼다
  void fromVersion;
  return data;
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });

export async function openStore(dbName = 'tenia') {
  const open = indexedDB.open(dbName, 1);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('members')) db.createObjectStore('members', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
  };
  const db = await req(open);
  try { await navigator.storage?.persist?.(); } catch { /* 지원하지 않으면 무시 */ }

  const all = (name) => req(db.transaction(name).objectStore(name).getAll());
  const put = async (name, value, key) => { const tx = db.transaction(name, 'readwrite'); tx.objectStore(name).put(value, key); await done(tx); };

  const store = {
    getMembers: () => all('members'),
    putMember: (m) => put('members', m),
    async deleteMember(id) { const tx = db.transaction('members', 'readwrite'); tx.objectStore('members').delete(id); await done(tx); },
    getSessions: () => all('sessions'),
    putSession: (s) => put('sessions', s),
    async deleteSession(id) { const tx = db.transaction('sessions', 'readwrite'); tx.objectStore('sessions').delete(id); await done(tx); },
    getSetting: (key) => req(db.transaction('settings').objectStore('settings').get(key)),
    setSetting: (key, value) => put('settings', value, key),
    async exportBackup() {
      const tx = db.transaction('settings'); const os = tx.objectStore('settings');
      const [keys, values] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
      const settings = Object.fromEntries(keys.map((k, i) => [k, values[i]]).filter(([k]) => !k.startsWith('sync:') && !['allowedEmails', 'shareEmails', 'shareEmail'].includes(k))); // 맞추기 상태와 이메일 주소는 넣지 않는다
      return JSON.stringify({ app: 'tenia', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), members: (await all('members')).map(({ email, ...m }) => m), sessions: await all('sessions'), settings });
    },
    // 백업 글자를 읽고 검사만 한다
    readBackup(json) {
      let data;
      try { data = JSON.parse(json); } catch { throw new Error('백업 파일을 읽을 수 없어요'); }
      if (!data || !Array.isArray(data.members) || !Array.isArray(data.sessions) || typeof data.schemaVersion !== 'number') throw new Error('테니아대진표 백업 파일이 아니에요');
      if (data.schemaVersion > SCHEMA_VERSION) throw new Error('더 새 버전 앱에서 만든 백업이에요');
      data = migrate(data, data.schemaVersion);
      const badMember = data.members.some((m) => !m || typeof m.id !== 'string' || typeof m.name !== 'string');
      const badSession = data.sessions.some((s) => !s || typeof s.id !== 'string' || typeof s.date !== 'string' || !Array.isArray(s.attendees) || !Array.isArray(s.rounds));
      if (badMember || badSession) throw new Error('백업 파일 내용이 손상됐어요. 기존 기록은 그대로 뒀어요');
      return data;
    },
    // 여러 회원·모임을 한 번에 저장(하나라도 실패하면 모두 취소)
    async putAll(members, sessions) {
      const tx = db.transaction(['members', 'sessions'], 'readwrite');
      members.forEach((m) => tx.objectStore('members').put(m));
      sessions.forEach((x) => tx.objectStore('sessions').put(x));
      await done(tx);
    },
    async importBackup(json) {
      const data = store.readBackup(json);
      const tx = db.transaction(STORES, 'readwrite');
      try {
        STORES.forEach((n) => tx.objectStore(n).clear());
        data.members.forEach((m) => tx.objectStore('members').put(m));
        data.sessions.forEach((s) => tx.objectStore('sessions').put(s));
        Object.entries(data.settings || {}).filter(([k]) => !k.startsWith('sync:')).forEach(([k, v]) => tx.objectStore('settings').put(v, k));
      } catch (e) {
        try { tx.abort(); } catch {}
        throw new Error('백업을 불러오지 못했어요. 기존 기록은 그대로 뒀어요');
      }
      await done(tx);
    },
    // 기기 맞추기(sync.js): base는 settings의 "sync:b:종류:번호"에 둔다
    getBase: (kind, id) => store.getSetting(`sync:b:${kind}:${id}`),
    async getBases(kind) {
      const pre = `sync:b:${kind}:`, range = IDBKeyRange.bound(pre, pre + '\uffff');
      const os = db.transaction('settings').objectStore('settings');
      const [keys, values] = await Promise.all([req(os.getAllKeys(range)), req(os.getAll(range))]);
      return new Map(keys.map((k, i) => [k.slice(pre.length), values[i]]));
    },
    async applySync({ members = [], sessions = [], base = [], remove = [] }) {
      const tx = db.transaction(STORES, 'readwrite');
      members.forEach((m) => tx.objectStore('members').put(m));
      sessions.forEach((x) => tx.objectStore('sessions').put(x));
      remove.forEach(([kind, id]) => tx.objectStore(kind).delete(id));
      base.forEach(([kind, id, p]) => tx.objectStore('settings').put(p, `sync:b:${kind}:${id}`));
      await done(tx);
    },
    // 처음 맞출 때: 회원·모임을 통째로 바꾸고, 바꾸기 전 기록은 한 벌 남겨 둔다
    async replaceForSync({ members, sessions }, base, before) {
      const tx = db.transaction(STORES, 'readwrite');
      const st = tx.objectStore('settings');
      ['members', 'sessions'].forEach((n) => tx.objectStore(n).clear());
      st.delete(IDBKeyRange.bound('sync:b:', 'sync:b:\uffff'));
      members.forEach((m) => tx.objectStore('members').put(m));
      sessions.forEach((x) => tx.objectStore('sessions').put(x));
      base.forEach(([kind, id, p]) => st.put(p, `sync:b:${kind}:${id}`));
      st.put(before, 'sync:before'); st.put(true, 'sync:on');
      await done(tx);
    },
    close: () => db.close(),
  };
  return store;
}
