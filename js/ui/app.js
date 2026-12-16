// 앱 시작: 저장소 열기, 탭 전환, 업데이트 안내
import { openStore } from '../store.js';
import { todayISO } from '../core/time.js';
import { toast } from './picker.js';

const TAB_MODULES = { 1: './tab-members.js', 2: './tab-records.js', 3: './tab-bracket.js', 4: './tab-partners.js', 5: './tab-fees.js' };

const app = {
  state: { store: null, members: [], sessions: [], tab: 3, unlocked: false },
  async refresh() {
    this.state.members = await this.state.store.getMembers();
    this.state.sessions = (await this.state.store.getSessions()).sort((a, b) => b.date.localeCompare(a.date));
  },
  saveMember(m) { return this.write(() => this.state.store.putMember(m)); },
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

async function start() {
  app.state.store = await openStore();
  await app.refresh();
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => app.showTab(Number(b.dataset.tab))));
  await app.showTab(3);
  setupServiceWorker().catch((e) => console.warn('service worker', e));
}
start();
