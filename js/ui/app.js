// 앱 시작: 저장소 열기, 탭 전환, 업데이트 안내
import { openStore } from '../store.js';
import { todayISO, nextSaturday } from '../core/time.js';
import { toast } from './picker.js';
import { withSync } from '../sync.js';
import { cloud, loadViewRemote } from '../cloud.js';
import { createMirror, viewKeyOf } from '../mirror.js';
import { createViewStore, lockView } from '../viewer.js';
import { uid } from './util.js';
import { openExport } from './export.js';
import { setupSaver } from './saver.js';

const TAB_MODULES = { 1: './tab-members.js', 2: './tab-records.js', 3: './tab-bracket.js', 4: './tab-partners.js', 5: './tab-fees.js' };

// 보기 전용에서 고치는 버튼을 없앨 탭(주별 기록·파트너 궁합은 원래 보기만 한다)
const LOCKED_TABS = [1, 3, 5];

const app = {
  state: { store: null, members: [], sessions: [], tab: 3, unlocked: false },
  async refresh() {
    this.state.members = await this.state.store.getMembers();
    this.state.sessions = (await this.state.store.getSessions()).sort((a, b) => b.date.localeCompare(a.date));
  },
  saveMember(m) { return this.write(() => this.state.store.putMember(m)); },
  deleteMember(id) { return this.write(() => this.state.store.deleteMember(id)); },
  saveSession(s) { return this.write(() => this.state.store.putSession(s)); },
  deleteSession(id) { return this.write(() => this.state.store.deleteSession(id)); },
  // 저장에 실패하면 알리고, 화면을 실제 저장된 내용으로 되돌린다
  async write(fn) {
    if (this.state.viewer) { toast('보기 전용이라 고칠 수 없어요'); await this.refresh(); return false; }
    try { await fn(); await this.refresh(); return true; }
    catch (e) {
      console.error('save failed', e);
      toast('저장하지 못했어요. 방금 바꾼 내용은 저장되지 않았으니 다시 해 주세요', 6000);
      try { await this.refresh(); } catch {}
      return false;
    }
  },
  async showTab(n) {
    if (this.state.tab === 1 && n !== 1) this.state.unlocked = false; // 탭 1을 떠나면 다시 잠금
    this.state.tab = n;
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', Number(b.dataset.tab) === n));
    await this.rerender();
  },
  async rerender() {
    const view = document.getElementById('view');
    const mod = await import(TAB_MODULES[this.state.tab]);
    const scroll = view.scrollTop;
    view.replaceChildren();
    await mod.render(view, this.state, this);
    if (this.state.viewer && LOCKED_TABS.includes(this.state.tab)) lockView(view);
    if (this.keepScroll) { view.scrollTop = scroll; this.keepScroll = false; }
  },
  // 진행 중인 모임: 오늘 모임에 점수가 비어 있는 경기가 있음
  sessionInProgress() {
    const s = this.state.sessions.find((x) => x.date === todayISO());
    return !!s && s.rounds.some((r) => r.matches.some((m) => !m.score));
  },
};
window.__app = app;

async function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || location.search.includes('nosw')) return;
  const reg = await navigator.serviceWorker.register('sw.js');
  const banner = document.getElementById('update-banner');
  const maybeShow = () => { if (reg.waiting && navigator.serviceWorker.controller && !app.sessionInProgress()) banner.hidden = false; };
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', maybeShow));
  maybeShow();
  setInterval(() => { reg.update().catch(() => {}); maybeShow(); }, 60 * 60 * 1000);
  document.getElementById('update-apply').onclick = () => reg.waiting?.postMessage('SKIP_WAITING');
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

// 로그인과 기기 맞추기를 잇고, 다른 기기에서 온 내용을 화면에 보인다
async function setupSync(sync) {
  let lastTouch = 0, timer = null;
  addEventListener('pointerdown', () => { lastTouch = Date.now(); }, true);
  // 글을 쓰거나 암호를 누르거나 막 화면을 만진 순간에는 기다렸다가 다시 그린다
  const busy = () => {
    const el = document.activeElement;
    return Date.now() - lastTouch < 700 || (app.state.tab === 1 && app.state.membersView === 'rank' && !app.state.unlocked) || (el?.matches('input, textarea, select') && document.getElementById('view').contains(el));
  };
  const show = async () => {
    clearTimeout(timer);
    if (busy()) { timer = setTimeout(show, 500); return; }
    await app.refresh();
    app.keepScroll = true;
    await app.rerender();
  };
  sync.subscribe((_, changed) => { if (changed) show(); });
  const { mirror } = app.state;
  const mirrorToo = () => { if (cloud.status === 'ok' && sync.joined) mirror.start(cloud.remote); };
  sync.subscribe(mirrorToo);
  cloud.subscribe(() => {
    mirrorToo();
    if (cloud.status === 'ok' && (sync.status === 'off' || sync.status === 'error')) sync.connect(cloud.remote);
    if (cloud.status === 'out' || cloud.status === 'denied') { sync.disconnect(); mirror.stop(); }
  });
  const retry = () => { if (sync.joined && navigator.onLine !== false && (cloud.status === 'offline' || (cloud.status === 'ok' && sync.status === 'error'))) cloud.retry(); };
  addEventListener('online', retry);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
  setInterval(retry, 60 * 1000);
  await sync.load();
  if (sync.joined) cloud.start();
}

function setupTabs() {
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => app.showTab(Number(b.dataset.tab))));
  document.getElementById('export-btn').addEventListener('click', () => openExport(app.state));
}

// ── 보기 전용 링크(#view=열쇠)로 들어온 화면 ─────────────
const VIEW_KEY = 'tenia:view';
const savedView = { get() { try { return localStorage.getItem(VIEW_KEY); } catch { return null; } }, set(v) { try { if (v) localStorage.setItem(VIEW_KEY, v); else localStorage.removeItem(VIEW_KEY); } catch { /* 저장이 막힌 브라우저 */ } } };

async function startViewer(key, load = loadViewRemote) {
  const { state } = app, store = createViewStore();
  Object.assign(state, { viewer: true, store, membersView: 'list' });
  document.body.classList.add('viewer');
  document.querySelector('link[rel=manifest]')?.remove(); // 홈 화면에 추가할 때 열쇠가 든 이 주소 그대로 들어가게
  document.querySelector('.tabs [data-tab="1"]').textContent = '회원명단';
  const text = document.createElement('span'), exit = document.createElement('button'), bar = document.createElement('div');
  bar.className = 'banner view-banner'; exit.textContent = '나가기'; bar.append(text, exit);
  document.getElementById('view').before(bar);
  exit.onclick = () => { savedView.set(null); history.replaceState(null, '', location.pathname + location.search); location.reload(); };
  const say = (t) => { text.textContent = t; };
  setupTabs();
  let timer = null, touched = 0, first = true, stops = [];
  addEventListener('pointerdown', () => { touched = Date.now(); }, true);
  const show = async () => {
    clearTimeout(timer);
    if (Date.now() - touched < 700) { timer = setTimeout(show, 500); return; }
    await app.refresh();
    if (first) { // 다가오는 모임이 아직 없으면 가장 최근 모임부터 보여 준다
      first = false;
      const sat = nextSaturday(new Date());
      state.sessionId = (state.sessions.find((s) => s.date === sat) || state.sessions[0])?.id;
      await app.showTab(state.tab);
    } else { app.keepScroll = true; await app.rerender(); }
  };
  const connect = async () => {
    stops.forEach((f) => f()); stops = [];
    try {
      const r = await (remote ||= load());
      const fail = (e) => {
        console.warn('view', e); stops.forEach((f) => f()); stops = [];
        if (e.code === 'permission-denied') { savedView.set(null); say('이 링크는 더 이상 쓸 수 없어요. 단톡방에서 새 링크를 받아 주세요'); }
        else { say('연결이 끊겼어요. 잠시 뒤 다시 해 볼게요'); setTimeout(connect, 30000); }
      };
      stops = ['members', 'sessions'].map((kind) => r.listen(key, kind, (docs) => {
        store.set(kind, docs);
        if (store.loaded) { savedView.set(key); say('보기 전용이에요. 점수가 바뀌면 저절로 보여요'); show(); }
      }, fail));
    } catch (e) { console.warn('view load', e); remote = null; say('인터넷에 연결되지 않았어요. 잠시 뒤 다시 해 볼게요'); setTimeout(connect, 30000); }
  };
  let remote = null;
  say('불러오고 있어요… 오래 걸리면 인터넷을 확인해 주세요');
  await connect();
}

async function start(load) {
  addEventListener('hashchange', () => { if (viewKeyOf(location.hash)) location.reload(); });
  setupServiceWorker().catch((e) => console.warn('service worker', e));
  const linked = viewKeyOf(location.hash);
  if (linked) return startViewer(linked, load);
  const raw = await openStore();
  // 예전에 링크로 봤던 기기가 그냥 열었을 때: 이 기기에 자기 기록이 없을 때만 보기 전용으로 연다
  if (savedView.get() && !(await raw.getSetting('sync:on')) && !(await raw.getMembers()).length) return startViewer(savedView.get(), load);
  app.state.mirror = createMirror();
  let device = await raw.getSetting('sync:device');
  if (!device) { device = uid('d'); await raw.setSetting('sync:device', device); }
  app.state.store = withSync(raw, device);
  await app.state.store.sync.load();
  await app.refresh();
  setupTabs();
  await app.showTab(3);
  setupSync(app.state.store.sync).catch((e) => console.warn('sync', e));
}
// 예전에 가로 고정으로 설치된 앱: 다시 설치하지 않아도 돌아가게 고정을 풀어 본다(안 되는 기기에서는 그냥 넘어간다)
function freeRotation() {
  if (!matchMedia('(display-mode: standalone)').matches) return;
  try { screen.orientation?.lock?.('any')?.catch(() => {}); } catch { /* 지원하지 않는 브라우저 */ }
}
freeRotation();
setupSaver();
start(window.__viewLoad);
