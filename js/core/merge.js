// 다른 기기의 백업을 이 기기 자료에 합치기. 여기서는 계산만 하고 저장은 하지 않는다
// ask.lineup({ date, mine, theirs }) · ask.score({ date, time, court, a, b, mine, theirs }) → 'mine' | 'theirs' | null(그만두기)

const clone = (x) => JSON.parse(JSON.stringify(x));

// 자료 속 회원 번호를 모두 바꾼다(값과 이름표 둘 다: 참가자·대진·게임비·승급 등)
export function remapIds(x, map) {
  if (typeof x === 'string') return map.get(x) ?? x;
  if (Array.isArray(x)) return x.map((v) => remapIds(v, map));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [map.get(k) ?? k, remapIds(v, map)]));
  return x;
}

// 저쪽 회원 → 이쪽 회원. 번호가 같으면 같은 사람, 아니면 이름(동명이인은 연락처까지 같아야)
export function matchMembers(mine, theirs) {
  const map = new Map(), used = new Set();
  const link = (t, m) => { map.set(t.id, m.id); used.add(m.id); };
  for (const t of theirs) { const m = mine.find((x) => x.id === t.id); if (m) link(t, m); }
  const rest = theirs.filter((t) => !map.has(t.id));
  for (const t of rest) {
    const m = t.phone && mine.find((x) => !used.has(x.id) && x.name === t.name && x.phone === t.phone);
    if (m) link(t, m);
  }
  for (const t of rest.filter((x) => !map.has(x.id))) {
    const cands = mine.filter((x) => x.name === t.name);
    const sameThere = theirs.filter((x) => x.name === t.name);
    if (cands.length === 1 && sameThere.length === 1 && !used.has(cands[0].id)) link(t, cands[0]);
  }
  return map;
}

// 선납 기록: 같은 날 같은 금액은 같은 기록으로 보고, 많은 쪽 개수만큼 남긴다
function mergePrepay(a = [], b = []) {
  const key = (d) => `${d.date}|${d.amount}`;
  const left = new Map();
  a.forEach((d) => left.set(key(d), (left.get(key(d)) || 0) + 1));
  const extra = b.filter((d) => { const n = left.get(key(d)) || 0; if (n) left.set(key(d), n - 1); return !n; });
  return extra.length ? [...a, ...extra].sort((x, y) => x.date.localeCompare(y.date)) : a;
}

const players = (m) => [...m.a, ...m.b].filter(Boolean);
const side = (t) => t.filter(Boolean).slice().sort().join('+');
const matchKey = (m) => [side(m.a), side(m.b)].sort().join(' : ');
const played = (s) => s.rounds.flatMap((r) => r.matches).filter((m) => m.score).length;
const hasLineup = (s) => s.rounds.some((r) => r.matches.some((m) => players(m).length));
const lineup = (s) => JSON.stringify(s.rounds.map((r) => [r.time, r.matches.filter((m) => players(m).length).map(matchKey).sort()]).filter(([, ms]) => ms.length));
// 같은 라운드(시각)에서 같은 사람끼리 붙는 경기
function findMatch(s, r, ri, m) {
  const o = s.rounds[ri]?.time === r.time ? s.rounds[ri] : s.rounds.find((x) => x.time === r.time);
  return players(m).length ? o?.matches.find((x) => matchKey(x) === matchKey(m)) : null;
}
const scoreLike = (m, o) => (o.score && side(m.a) !== side(o.a) ? { a: o.score.b, b: o.score.a } : o.score);
// base를 골랐을 때 옮겨 갈 자리가 없는 other의 점수 수
const lostScores = (base, other) => other.rounds.reduce((n, r, ri) => n + r.matches.filter((m) => m.score && !findMatch(base, r, ri, m)).length, 0);

async function mergeSession(mine, theirs, ask, sum) {
  const same = lineup(mine) === lineup(theirs);
  let base = mine, other = theirs, baseIs = 'mine';
  const pick = () => { base = theirs; other = mine; baseIs = 'theirs'; };
  if (!same && !hasLineup(mine)) pick();
  else if (!same && hasLineup(theirs)) {
    const v = await ask.lineup({ date: mine.date, mine: { scores: played(mine), lost: lostScores(mine, theirs) }, theirs: { scores: played(theirs), lost: lostScores(theirs, mine) } });
    if (!v) return null;
    if (v === 'theirs') pick();
  }
  const out = clone(base);
  out.id = mine.id;
  for (const [ri, r] of out.rounds.entries()) for (const m of r.matches) {
    const o = findMatch(other, r, ri, m);
    if (!o) continue;
    if (o.started) m.started = true;
    if (!o.score) continue;
    const os = scoreLike(m, o);
    if (!m.score) { m.score = { ...os }; continue; }
    if (m.score.a === os.a && m.score.b === os.b) continue;
    const [ms, ts] = baseIs === 'mine' ? [m.score, os] : [os, m.score];
    const v = await ask.score({ session: out, date: out.date, time: r.time, court: m.court, a: m.a, b: m.b, mine: ms, theirs: ts });
    if (!v) return null;
    m.score = { ...(v === 'mine' ? ms : ts) };
  }
  // 대진이 같거나 아직 없으면 참가자도 합친다. 대진이 다르면 고른 쪽 참가자를 그대로 쓴다
  if (same || !hasLineup(mine) || !hasLineup(theirs)) {
    const byPid = new Map(out.attendees.map((a) => [a.pid, a]));
    for (const a of other.attendees) {
      const x = byPid.get(a.pid);
      if (!x) { out.attendees.push(clone(a)); continue; }
      if (a.absent) x.absent = true;
      x.arrive = x.arrive ?? a.arrive; x.leave = x.leave ?? a.leave;
    }
  }
  // 게임비 낸 표시·지각 표시: 어느 쪽에서든 표시했으면 남긴다
  const here = new Set(out.attendees.map((a) => a.pid));
  for (const [pid, v] of Object.entries(other.feePaid || {})) if (v && here.has(pid)) out.feePaid = { ...(out.feePaid || {}), [pid]: true };
  for (const [pid, v] of Object.entries(other.lateFees || {})) if (here.has(pid)) {
    const cur = out.lateFees?.[pid] || {};
    const next = { ...cur };
    for (const [k, on] of Object.entries(v || {})) if (on || (k === 'guest' && cur.guest === undefined)) next[k] = on; // 게스트비는 뺀 표시(false)도 남긴다
    if (JSON.stringify(next) !== JSON.stringify(cur)) out.lateFees = { ...(out.lateFees || {}), [pid]: next };
  }
  if (JSON.stringify(out) === JSON.stringify(mine)) return mine;
  sum.sessionsChanged++;
  sum.scoresAdded += Math.max(0, played(out) - played(mine));
  return out;
}

export async function mergeBackup(mine, theirs, ask) {
  const sum = { membersAdded: 0, membersFilled: 0, membersDiffer: [], sessionsAdded: 0, sessionsChanged: 0, scoresAdded: 0 };
  const map = matchMembers(mine.members, theirs.members);
  const members = [], sessions = [];
  for (const t of theirs.members) {
    const m = mine.members.find((x) => x.id === map.get(t.id));
    if (!m) { members.push(clone(t)); sum.membersAdded++; continue; }
    const next = { ...m };
    for (const k of Object.keys(t)) if (k !== 'id' && k !== 'prepay' && (next[k] == null || next[k] === '') && t[k] != null && t[k] !== '') next[k] = t[k];
    if (t.prepay?.length) next.prepay = mergePrepay(m.prepay, t.prepay);
    if (JSON.stringify(next) !== JSON.stringify(m)) { members.push(next); sum.membersFilled++; }
    if (['name', 'phone', 'birthYear', 'gender', 'status', 'active', 'manualRank', 'manualGrade'].some((k) => t[k] != null && t[k] !== '' && next[k] !== t[k])) sum.membersDiffer.push(m.name);
  }
  for (const raw of theirs.sessions) {
    const m = mine.sessions.find((x) => x.id === raw.id);
    let t = remapIds(raw, map);
    if (!m) { sessions.push(t); sum.sessionsAdded++; continue; }
    // 게스트는 그날 이름으로 맞춘다
    const guests = new Map();
    for (const a of t.attendees) {
      if (a.memberId || !a.guestName || m.attendees.some((x) => x.pid === a.pid)) continue;
      const g = m.attendees.find((x) => !x.memberId && x.guestName === a.guestName);
      if (g) guests.set(a.pid, g.pid);
    }
    if (guests.size) t = remapIds(t, guests);
    const out = await mergeSession(m, t, ask, sum);
    if (!out) return null;
    if (out !== m) sessions.push(out);
  }
  return { members, sessions, summary: sum };
}
