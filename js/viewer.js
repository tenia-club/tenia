// 보기 전용: 링크로 들어온 회원의 화면. 이 기기 저장소를 건드리지 않고 사본(view/{열쇠})만 메모리에 담아 보여 준다
import { joinMember, joinSession } from './core/pieces.js';

const JOIN = { members: joinMember, sessions: joinSession };

export function createViewStore() {
  const docs = { members: null, sessions: null }, settings = new Map();
  const read = (kind) => (docs[kind] || []).filter((d) => !('x' in d.pieces)).map((d) => JOIN[kind](d.id, d.pieces));
  const no = async () => { throw new Error('보기 전용'); };
  return {
    set(kind, list) { docs[kind] = list; },
    get loaded() { return !!docs.members && !!docs.sessions; },
    getMembers: async () => read('members'),
    getSessions: async () => read('sessions').filter((s) => s.date),
    getSetting: async (k) => settings.get(k), setSetting: async (k, v) => { settings.set(k, v); },
    putMember: no, putSession: no, deleteMember: no, deleteSession: no, putAll: no, importBackup: no,
    sync: { joined: false, status: 'off', pending: () => 0, subscribe: () => () => {} },
  };
}

// 화면을 그린 뒤 고치는 버튼을 없앤다. 새 버튼이 생겨도 안전하게, data-ok 표시가 있는 버튼만 남기고 모두 멈춘다
const REMOVE = '.clock, .empty-cell, .edit-hint, .warnings, .court .tag.warn, .court .tag.bad, .court-head button, .rest-row button, .score-btn.none, .score-pad, .primary:not([data-ok]), .secondary:not([data-ok]), .ghost:not([data-ok]), .chip.kakao, .fee-toggle:not(.on)';
export function lockView(root) {
  root.querySelectorAll(REMOVE).forEach((e) => e.remove());
  root.querySelectorAll('.seg button:not(.on):not([data-ok])').forEach((e) => e.remove());
  const freeze = (e) => { const c = e.cloneNode(true); c.classList.add('frozen'); e.replaceWith(c); return c; };
  root.querySelectorAll('.court').forEach(freeze);
  root.querySelectorAll('button:not([data-ok])').forEach((b) => { const c = freeze(b); c.tabIndex = -1; });
}
