// 앱 시작: 저장소 열기, 탭 전환, 업데이트 안내
import { openStore } from '../store.js';
import { todayISO } from '../core/time.js';

const TAB_MODULES = { 1: './tab-members.js', 2: './tab-records.js', 3: './tab-bracket.js', 4: './tab-partners.js' };

const app = {
  state: { store: null, members: [], sessions: [], tab: 3, unlocked: false },
  async refresh() {
    this.state.members = await this.state.store.getMembers();
    this.state.sessions = (await this.state.store.getSessions()).sort((a, b) => b.date.localeCompare(a.date));
  },
  async saveMember(m) { await this.state.store.putMember(m); await this.refresh(); },
  async saveSession(s) { await this.state.store.putSession(s); await this.refresh(); },
  async deleteSession(id) { await this.state.store.deleteSession(id); await this.refresh(); },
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
