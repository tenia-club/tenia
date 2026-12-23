// 인터넷 저장소(Firebase) 로그인. 허락 명단(allowed)에 있는 구글 계정만 자료를 볼 수 있다(막는 일은 Firestore 규칙이 한다)
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';

export async function loadFirebase() {
  const [a, u, f] = await Promise.all(['app', 'auth', 'firestore'].map((n) => import(`${SDK}firebase-${n}.js`)));
  const fb = a.initializeApp(firebaseConfig);
  const auth = u.getAuth(fb);
  const db = f.getFirestore(fb);
  return {
    onUser: (cb) => u.onAuthStateChanged(auth, cb),
    signIn: () => { const p = new u.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return u.signInWithPopup(auth, p); },
    signOut: () => u.signOut(auth),
    // 저장된 사본이 아니라 서버에 직접 물어본다(인터넷이 없으면 오류가 난다)
    remote: firestoreRemote(f, db),
    allowedEmails: async () => (await f.getDocsFromServer(f.collection(db, 'allowed'))).docs.map((d) => d.id),
  };
}

// 보기 전용 링크로 들어온 화면은 로그인 없이 사본만 듣는다
export async function loadViewRemote() {
  const [a, f] = await Promise.all(['app', 'firestore'].map((n) => import(`${SDK}firebase-${n}.js`)));
  return viewRemote(f, f.getFirestore(a.initializeApp(firebaseConfig)));
}

const readDoc = (d) => ({ id: d.id, pieces: d.data().v || {}, pending: d.metadata.hasPendingWrites });
// 서버에서 확인된 내용만 넘긴다(끊겨 있을 때의 임시 내용은 건너뜀)
const listenTo = (f, col, cb, fail) => f.onSnapshot(col, { includeMetadataChanges: true }, (snap) => { if (!snap.metadata.fromCache) cb(snap.docs.map(readDoc)); }, fail);
const writeTo = (f, col, id, d) => f.setDoc(f.doc(col, id), { v: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === null ? f.deleteField() : v])) }, { merge: true });

// 보기 전용 사본: view/{열쇠}/members·sessions. 지금 열쇠는 club/view에 있고 허락된 분만 읽고 바꾼다
export function viewRemote(f, db) {
  const col = (key, kind) => f.collection(db, 'view', key, kind);
  const now = f.doc(db, 'club', 'view');
  return {
    watchKey(cb, fail) {
      let last; // 같은 열쇠를 두 번 알리지 않는다
      return f.onSnapshot(now, { includeMetadataChanges: true }, (d) => {
        if (d.metadata.fromCache || d.metadata.hasPendingWrites) return;
        const key = d.data()?.key || null;
        if (key !== last) { last = key; cb(key); }
      }, fail);
    },
    setKey: (key) => f.setDoc(now, { key }),
    listen: (key, kind, cb, fail) => listenTo(f, col(key, kind), cb, fail),
    write: (key, kind, id, d) => writeTo(f, col(key, kind), id, d),
    clear: async (key) => { for (const kind of ['members', 'sessions']) await Promise.all((await f.getDocsFromServer(col(key, kind))).docs.map((d) => f.deleteDoc(d.ref))); },
  };
}

// 맞추기(sync.js)가 쓰는 통로. 자료는 club/main 아래 members·sessions에, 조각은 문서의 v 안에 둔다
export function firestoreRemote(f, db) {
  const meta = f.doc(db, 'club', 'main');
  const col = (kind) => f.collection(db, 'club', 'main', kind);
  return {
    view: viewRemote(f, db),
    listen: (kind, cb, fail) => listenTo(f, col(kind), cb, fail),
    write: (kind, id, d) => writeTo(f, col(kind), id, d),
    async readAll(device) {
      const [m, members, sessions] = await Promise.all([f.getDocFromServer(meta), f.getDocsFromServer(col('members')), f.getDocsFromServer(col('sessions'))]);
      const x = m.data();
      return { members: members.docs.map(readDoc), sessions: sessions.docs.map(readDoc), ready: !!x?.ready, busy: !!x && !x.ready && x.by !== device };
    },
    // 두 기기가 동시에 "처음 올리기"를 하지 않게 먼저 온 한 대만 맡는다
    claim: (device) => f.runTransaction(db, async (t) => {
      const x = (await t.get(meta)).data();
      if (x && (x.ready || x.by !== device)) return false;
      t.set(meta, { by: device, ready: false });
      return true;
    }),
    finish: (device) => f.setDoc(meta, { by: device, ready: true }),
  };
}

// status: idle(아직 안 켬) · loading · out(로그인 전) · checking · ok · denied(허락 명단에 없음) · offline
export function createCloud(load = loadFirebase) {
  let sdk = null, starting = null, turn = 0;
  const listeners = new Set();
  const cloud = {
    status: 'idle', email: '', allowed: [],
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    start() {
      if (sdk || starting) return starting || Promise.resolve();
      set({ status: 'loading' });
      starting = load().then((s) => { sdk = s; s.onUser(check); }).catch((e) => { console.warn('firebase', e); set({ status: 'offline' }); }).finally(() => { starting = null; });
      return starting;
    },
    // 누르는 즉시 창을 띄워야 브라우저가 막지 않으므로 start()가 끝난 뒤에만 부른다
    get remote() { return sdk?.remote; },
    signIn: () => sdk.signIn(),
    signOut: () => sdk.signOut(),
    retry: () => (sdk ? check(user) : cloud.start()),
    // 허락 명단만 다시 받는다. 로그인 상태는 건드리지 않고, 실패하면 알던 명단을 그대로 둔다
    async refreshAllowed() {
      if (cloud.status !== 'ok') return;
      const mine = turn;
      try { const allowed = await sdk.allowedEmails(); if (mine === turn && cloud.status === 'ok') set({ allowed }); } catch (e) { console.warn('allowed', e); }
    },
  };
  let user = null;
  function set(next) { Object.assign(cloud, next); listeners.forEach((fn) => fn(cloud)); }
  async function check(u) {
    user = u;
    const mine = ++turn; // 확인하는 사이 계정이 바뀌면 늦게 온 답은 버린다
    if (!u) { set({ status: 'out', email: '', allowed: [] }); return; }
    set({ status: 'checking', email: u.email || '', allowed: [] });
    try {
      const allowed = await sdk.allowedEmails();
      if (mine === turn) set({ status: 'ok', allowed });
    } catch (e) {
      if (mine === turn) set({ status: e.code === 'permission-denied' ? 'denied' : 'offline' });
    }
  }
  return cloud;
}

export const cloud = createCloud();
