import { nameParts, isFemale } from '../core/roster.js';
// 화면 공용 도우미
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const pct = (rate) => `${Math.round(rate * 100)}%`;
export const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}(${DAYS[new Date(y, m - 1, d).getDay()]})`;
}

// pid → 화면에 보일 이름 (게스트는 이름 끝에 G가 이미 붙어 있다)
export function makeNameOf(session, members) {
  const byId = new Map(members.map((m) => [m.id, m]));
  return (pid) => {
    if (!pid) return '';
    const a = session?.attendees.find((x) => x.pid === pid);
    if (a && !a.memberId) return a.guestName;
    return byId.get(a?.memberId || pid)?.name ?? '(알 수 없음)';
  };
}

// 이름 + 작은 꼬리표(게스트 G, 여자 W)
export function makeNameView(session, members) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const nameOf = makeNameOf(session, members);
  return (pid) => {
    const a = session?.attendees.find((x) => x.pid === pid);
    const { base, tags } = nameParts(nameOf(pid), { guest: !!a && !a.memberId, female: isFemale(a, byId.get(a?.memberId)) });
    return h('span', { class: 'nm' }, base, tags.map((t) => h('small', { class: 'nm-tag nm-' + t }, t)));
  };
}

export function guestDisplayName(raw) {
  const name = raw.trim();
  return /G$/.test(name) ? name : name + 'G';
}

// 기간 필터: 이번 달 · 올해 · 전체
export function rangeFor(kind, now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0');
  if (kind === 'month') return { from: `${y}-${m}-01`, to: `${y}-${m}-31` };
  if (kind === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  return {};
}

export function rangeButtons(current, onChange) {
  const opts = [['month', '이번 달'], ['year', '올해'], ['all', '전체']];
  return h('div', { class: 'seg' }, opts.map(([k, label]) =>
    h('button', { class: k === current ? 'on' : '', onclick: () => onChange(k) }, label)));
}
