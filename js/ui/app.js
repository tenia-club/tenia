// 앱 시작: 저장소 열기, 탭 전환, 업데이트 안내
import { openStore } from '../store.js';
import { todayISO } from '../core/time.js';
import { toast } from './picker.js';
import { withSync } from '../sync.js';
import { cloud } from '../cloud.js';
import { uid } from './util.js';
import { openExport } from './export.js';

const TAB_MODULES = { 1: './tab-members.js', 2: './tab-records.js', 3: './tab-bracket.js', 4: './tab-partners.js', 5: './tab-fees.js' };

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
    return Date.now() - lastTouch < 700 || (app.state.tab === 1 && !app.state.unlocked) || (el?.matches('input, textarea, select') && document.getElementById('view').contains(el));
  };
  const show = async () => {
    clearTimeout(timer);
    if (busy()) { timer = setTimeout(show, 500); return; }
    await app.refresh();
    app.keepScroll = true;
    await app.rerender();
  };
  sync.subscribe((_, changed) => { if (changed) show(); });
  cloud.subscribe(() => {
    if (cloud.status === 'ok' && (sync.status === 'off' || sync.status === 'error')) sync.connect(cloud.remote);
    if (cloud.status === 'out' || cloud.status === 'denied') sync.disconnect();
  });
  const retry = () => { if (sync.joined && navigator.onLine !== false && (cloud.status === 'offline' || (cloud.status === 'ok' && sync.status === 'error'))) cloud.retry(); };
  addEventListener('online', retry);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
  setInterval(retry, 60 * 1000);
  await sync.load();
  if (sync.joined) cloud.start();
}

async function start() {
  const raw = await openStore();
  let device = await raw.getSetting('sync:device');
  if (!device) { device = uid('d'); await raw.setSetting('sync:device', device); }
  app.state.store = withSync(raw, device);
  await app.state.store.sync.load();
  await app.refresh();
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => app.showTab(Number(b.dataset.tab))));
  document.getElementById('export-btn').addEventListener('click', () => openExport(app.state));
  await app.showTab(3);
  setupSync(app.state.store.sync).catch((e) => console.warn('sync', e));
  setupServiceWorker().catch((e) => console.warn('service worker', e));
}
start();
