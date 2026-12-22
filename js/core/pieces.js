// 회원·모임을 작은 조각(이름 → 글자)으로 나누고 다시 붙인다. 기기끼리는 바뀐 조각만 주고받아,
// 두 기기가 동시에 다른 점수를 넣어도 서로 지우지 않는다
// 모임 조각: f:항목 · p:참가자 · order(참가자 순서) · r:라운드 대진 · s:점수 · g:시작 표시 · grades/feePaid/lateFees:사람별

import { newSession } from './session-ops.js';

const PER_PID = ['grades', 'feePaid', 'lateFees'];

// 항목 순서가 달라도 같은 내용이면 같은 글자가 되게 한다
function text(v) {
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
}
const side = (t) => t.map((p) => p || '-').join('+');
// 점수는 "그 시각, 그 코트, 그 사람들"의 것이다. 대진이 바뀌면 다른 경기로 본다
const matchKey = (rk, m) => `${rk}|${m.court}|${side(m.a)}:${side(m.b)}`;

function roundKeys(rounds) {
  const n = new Map();
  return rounds.map((r) => { const c = (n.get(r.time) || 0) + 1; n.set(r.time, c); return c > 1 ? `${r.time}#${c}` : r.time; });
}

export function splitMember(m) {
  const out = {};
  for (const [k, v] of Object.entries(m)) if (k !== 'id' && v !== undefined) out['f:' + k] = text(v);
  return out;
}
export function joinMember(id, p) {
  const m = { id };
  for (const k of Object.keys(p).sort()) if (k.startsWith('f:')) m[k.slice(2)] = JSON.parse(p[k]);
  return m;
}

export function splitSession(s) {
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'id' || k === 'attendees' || k === 'rounds' || PER_PID.includes(k) || v === undefined) continue;
    out['f:' + k] = text(v);
  }
  for (const f of PER_PID) for (const [pid, v] of Object.entries(s[f] || {})) if (v !== undefined) out[`${f}:${pid}`] = text(v);
  out.order = text(s.attendees.map((a) => a.pid));
  for (const a of s.attendees) out['p:' + a.pid] = text(a);
  const keys = roundKeys(s.rounds);
  s.rounds.forEach((r, i) => {
    const { index, matches, ...rest } = r;
    out['r:' + keys[i]] = text({ ...rest, matches: matches.map(({ score, started, ...m }) => m) });
    for (const m of matches) {
      if (m.score) out['s:' + matchKey(keys[i], m)] = text(m.score);
      if (m.started) out['g:' + matchKey(keys[i], m)] = 'true';
    }
  });
  return out;
}

// 새 모임에서 날짜 말고 아직 손대지 않은 기본값. 두 기기가 같은 날 모임을 따로 만들 때 기본값이 상대가 고친 값을 덮지 않게 한다
export function startOf(date) {
  const p = splitSession(newSession(date, []));
  delete p['f:date'];
  return p;
}

export function joinSession(id, p) {
  // 새 모임의 기본값은 올리지 않으므로(startOf) 없으면 여기서 채운다
  const s = { ...newSession(p['f:date'] ? JSON.parse(p['f:date']) : '', []), id };
  const people = new Map(), rounds = [];
  for (const k of Object.keys(p).sort()) {
    const i = k.indexOf(':'), kind = k.slice(0, i), rest = k.slice(i + 1);
    if (kind === 'f') s[rest] = JSON.parse(p[k]);
    else if (kind === 'p') people.set(rest, JSON.parse(p[k]));
    else if (kind === 'r') rounds.push([rest, JSON.parse(p[k])]);
    else if (PER_PID.includes(kind)) (s[kind] = s[kind] || {})[rest] = JSON.parse(p[k]);
  }
  // 두 기기가 동시에 참가자를 넣으면 순서표에 없는 사람이 생긴다. 빠뜨리지 않고 뒤에 붙인다
  for (const pid of new Set([...(p.order ? JSON.parse(p.order) : []), ...people.keys()])) if (people.has(pid)) s.attendees.push(people.get(pid));
  const seat = (pid) => (pid && people.has(pid) ? pid : null); // 한쪽에서 뺀 사람은 빈자리로
  s.rounds = rounds.map(([rk, r], index) => ({
    ...r, index, ...(r.rest ? { rest: r.rest.filter((x) => people.has(x)) } : {}),
    matches: r.matches.map((m) => {
      const mk = matchKey(rk, m), next = { ...m, a: m.a.map(seat), b: m.b.map(seat), score: p['s:' + mk] ? JSON.parse(p['s:' + mk]) : null };
      if (p['g:' + mk]) next.started = true;
      return next;
    }),
  }));
  return s;
}

// from → to로 가려면 바꿀 조각. 없어진 조각은 null
export function diff(from, to) {
  const d = {};
  for (const k of Object.keys(to)) if (from[k] !== to[k]) d[k] = to[k];
  for (const k of Object.keys(from)) if (!(k in to)) d[k] = null;
  return d;
}
export function apply(p, d) {
  const out = { ...p };
  for (const [k, v] of Object.entries(d)) if (v === null) delete out[k]; else out[k] = v;
  return out;
}
export const isEmpty = (d) => !Object.keys(d).length;
