// 탭 3 · 대진표
import { h, uid, dateLabel, makeNameOf, makeNameView, guestDisplayName } from './util.js';
import { pickName, pickOption, confirmDialog, promptText, toast } from './picker.js';
import { roundTimes, availableRounds, nextSaturday, currentRoundIndex, todayISO } from '../core/time.js';
import { generateSchedule, regenerate, checkRound, splitTeams, teamScore } from '../core/schedule.js';
import { validateScore } from '../core/score.js';
import { cumulativeStats } from '../core/stats.js';
import { rankMembers, gradesFromRanking, basisFor } from '../core/ranking.js';
import { guestRoster, memberStatus, isFemale } from '../core/roster.js';
import { dayRecord, autoMoves, finalMoves, memberLevels, hasGroups, levelOrder, splitAB, canMove, byBest, byWorst } from '../core/levels.js';
import { DEFAULT_CELLS, newSession, pickCurrentSession, applySlotPick, remapRounds, setAttendeeTime, applyExclusions, carryExclusions, toggleExclusion, orientTeams, cancelMatch, restoreMatch, setCourtOff, setManual, startManual, seatManual } from '../core/session-ops.js';

// ── 모임(세션) ─────────────────────────────────────
const currentSession = (state) => pickCurrentSession(state, nextSaturday(new Date()));

const timesOf = (s) => roundTimes(s.start, s.end, s.slotMin);
const hasScore = (r) => r.matches.some((m) => m.score);
const isKept = (r) => r.locked || hasScore(r) || r.matches.some((m) => m.started);

// 등급과 순위는 이 모임 이전 기록으로 정한다(그날 대진 안에서는 바뀌지 않음)
// 일반·청백전은 수기순위 먼저, 레벨전은 경기 기록만 본다
function gradeContext(session, state) {
  const before = state.sessions.filter((x) => x.date < session.date && x.id !== session.id);
  const ranked = rankMembers(state.members, cumulativeStats(before, {}), basisFor(session.mode));
  return { grades: gradesFromRanking(ranked, state.members), order: ranked.map((r) => r.memberId) };
}

// 레벨전 회원 레벨: 처음엔 첫 레벨전 시점의 등급(또는 회원명단에서 정한 기본 레벨),
// 그 뒤로는 앞선 레벨별 모임의 승급·강등을 차례로 반영
export function levelsFor(session, state) {
  const first = [...state.sessions.filter((x) => hasGroups(x.mode)).map((x) => x.date), session.date].sort()[0];
  const fallback = gradeContext({ id: null, date: first, mode: 'level' }, state).grades;
  return memberLevels(state.members, state.sessions.filter((x) => x.id !== session.id), session.date, fallback);
}

// AB전 조: 참가자(불참 빼고)를 레벨전 순위로 줄 세워 반씩. 대진이 있으면 정해 둔 조를 지키고,
// 다시 짤 때(resplit)는 점수·손본 라운드가 없을 때만 새로 나눈다
function abGroups(session, state, resplit) {
  const levels = levelsFor(session, state);
  const before = state.sessions.filter((x) => x.date < session.date && x.id !== session.id);
  const auto = new Map(rankMembers(state.members, cumulativeStats(before, {}), 'auto').map((r) => [r.memberId, r.autoRank]));
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const order = levelOrder(session.attendees.filter((a) => !a.absent).map((a) => {
    const m = a.memberId ? byId.get(a.memberId) : null;
    return m ? { id: a.pid, level: levels[m.id], manualRank: m.manualRank, autoRank: auto.get(m.id), name: m.name } : { id: a.pid, level: a.guestGrade || 'B', name: a.guestName };
  }));
  const fresh = !session.rounds.length || (resplit && !session.rounds.some(isKept));
  return splitAB(order, fresh ? {} : session.grades);
}

function playersFor(session, state, { resplit = false } = {}) {
  const times = timesOf(session);
  const { grades, order } = gradeContext(session, state);
  const levels = session.mode === 'level' ? levelsFor(session, state) : null;
  const groups = session.mode === 'ab' ? abGroups(session, state, resplit) : null;
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const players = session.attendees.map((a) => {
    const m = a.memberId ? byId.get(a.memberId) : null;
    const grade = groups ? groups[a.pid] || 'B' : levels && m ? levels[m.id] : session.grades[a.pid] || (m ? grades[m.id] || 'B' : a.guestGrade || 'B');
    return { pid: a.pid, grade, gender: isFemale(a, m) ? 'F' : 'M', side: a.team, avail: a.absent ? times.map(() => false) : availableRounds(a, times) };
  });
  const rankOrder = [...order.filter((id) => session.attendees.some((a) => a.pid === id)), ...session.attendees.filter((a) => !a.memberId).map((a) => a.pid)];
  return { players, rankOrder };
}

function snapshotGrades(session, players) {
  for (const p of players) if (session.mode === 'ab' || !session.grades[p.pid]) session.grades[p.pid] = p.grade;
}

function recomputeRest(session) {
  const all = session.attendees.filter((a) => !a.absent).map((a) => a.pid);
  for (const r of session.rounds) {
    const playing = new Set(r.matches.flatMap((m) => [...m.a, ...m.b]).filter(Boolean));
    r.rest = all.filter((p) => !playing.has(p));
  }
}

async function save(session, app) {
  orientTeams(session);
  if (app.state.draft && app.state.draft.id === session.id) app.state.draft = null;
  app.keepScroll = true;
  await app.saveSession(session);
  await app.rerender();
}

// ── 화면 ──────────────────────────────────────────
export async function render(root, state, app) {
  const s = orientTeams(currentSession(state));
  const nameOf = makeNameOf(s, state.members);
  const nameView = makeNameView(s, state.members);
  // 참가자 칸에서 고른 사람은 대진표 전체에서 눈에 띄게 표시
  const hl = state.hlPid?.[s.id];
  nameOf.el = (pid) => { const e = nameView(pid); if (hl && pid === hl) e.classList.add('hl'); return e; };
  root.append(meetingBar(s, state, app), attendeePanel(s, state, app, nameOf), actionBar(s, state, app));
  if (!s.rounds.length) {
    root.append(h('p', { class: 'empty' }, state.viewer ? '아직 대진표가 없어요' : s.attendees.length < 4 ? '오늘 참가자를 4명 이상 넣으면 대진을 만들 수 있어요' : '"자동 대진" 또는 "빈 대진표(수동)"를 눌러 시작하세요'));
    return;
  }
  const times = timesOf(s);
  const nowIdx = s.date === todayISO() ? currentRoundIndex(times, new Date(), s.slotMin) : -1;
  const ctxBase = checkContext(s, state);
  if (s.mode === 'team') root.append(teamBoard(s));
  s.rounds.forEach((r, ri) => root.append(roundView(s, r, ri, ri === nowIdx, ctxBase, state, app, nameOf)));
  const dayPanel = todayPanel(s, nameOf);
  if (hasGroups(s.mode)) root.append(h('div', { class: 'day-row' }, levelPanel(s, state, app, nameOf), dayPanel));
  else if (dayPanel) root.append(dayPanel);
  if (nowIdx >= 0 && nowIdx < s.rounds.length && state.scrolledFor !== s.id) {
    state.scrolledFor = s.id;
    setTimeout(() => root.querySelector('.round.now')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
  }
}

function meetingBar(s, state, app) {
  const times = timesOf(s);
  const changeStructure = async (patch) => {
    const next = { ...s, ...patch };
    const newTimes = timesOf(next);
    if (s.rounds.length) {
      const mapped = remapRounds(s.rounds, newTimes);
      if (mapped.error) { toast(mapped.error); return; }
      if (!(await confirmDialog('모임 설정이 바뀌면 점수가 없고 손보지 않은 라운드를 다시 짜요. 계속할까요?', '다시 짜기'))) return;
      Object.assign(s, patch);
      s.rounds = mapped.rounds;
      runRegenerate(s, state);
    } else Object.assign(s, patch);
    await save(s, app);
  };
  const timeOptions = (from, to) => { const out = []; for (let m = from * 60; m <= to * 60; m += 30) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); return out; };
  return h('div', { class: 'panel' },
    h('div', { class: 'meeting-bar' },
      h('div', { class: 'field' }, h('label', {}, '날짜'),
        h('button', { class: 'chip on', 'data-ok': true, onclick: () => chooseSession(s, state, app) }, dateLabel(s.date) + ' ▾')),
      h('div', { class: 'field' }, h('label', {}, '코트'),
        h('div', { class: 'seg' }, [1, 2, 3, 4, 5, 6].map((n) => h('button', { class: s.courts === n ? 'on' : '', onclick: () => n !== s.courts && changeStructure({ courts: n }) }, n)))),
      h('div', { class: 'field' }, h('label', {}, '시간'),
        h('button', { class: 'chip', onclick: async () => { const v = await pickOption({ title: '시작 시각', columns: 6, options: timeOptions(6, 21).map((t) => ({ value: t, label: t })) }); if (v && v !== s.start) changeStructure({ start: v }); } }, s.start),
        '–',
        h('button', { class: 'chip', onclick: async () => { const v = await pickOption({ title: '끝 시각', columns: 6, options: timeOptions(7, 23).map((t) => ({ value: t, label: t })) }); if (v && v !== s.end) changeStructure({ end: v }); } }, s.end)),
      h('div', { class: 'field' }, h('label', {}, '방식'),
        h('div', { class: 'seg' }, MODES.map(([k, label]) => { const on = k === 'level' ? hasGroups(s.mode) : (s.mode || 'rotation') === k; return h('button', { class: on ? 'on' : '', onclick: () => !on && changeMode(s, k, state, app, changeStructure) }, label); }))),
      hasGroups(s.mode) ? h('div', { class: 'field' }, h('label', {}, '레벨전'),
        h('div', { class: 'seg' }, LEVEL_MODES.map(([k, label]) => h('button', { class: s.mode === k ? 'on' : '', onclick: () => k !== s.mode && changeMode(s, k, state, app, changeStructure) }, label)))) : null,
      (s.mode || 'rotation') === 'rotation' ? h('div', { class: 'field' }, h('label', {}, '혼복'),
        h('button', { class: 'chip' + (s.mixed ? ' on' : ''), onclick: () => changeStructure({ mixed: !s.mixed }) }, s.mixed ? '혼복 켜짐' : '꺼짐')) : null,
      h('span', { class: 'muted' }, times.length ? `${times.length}라운드 · 30분씩` : '시간을 다시 골라 주세요')));
}

const MODES = [['rotation', '일반'], ['team', '청백전'], ['level', '레벨전']];
const LEVEL_MODES = [['level', 'ABC전'], ['ab', 'AB전']];
const SIDE_LABEL = { blue: '청', white: '백' };

async function changeMode(s, mode, state, app, changeStructure) {
  if (mode === 'team') assignMissingSides(s, state);
  await changeStructure({ mode, grades: {} }); // 방식마다 등급 기준이 달라 새로 정한다
}

// 팀이 없는 참가자는 인원이 적은 팀으로
function assignMissingSides(s) {
  for (const a of s.attendees) {
    if (a.team) continue;
    const nb = s.attendees.filter((x) => x.team === 'blue').length, nw = s.attendees.filter((x) => x.team === 'white').length;
    a.team = nb <= nw ? 'blue' : 'white';
  }
}

async function autoSplitTeams(s, state, app) {
  if (s.rounds.length && !(await confirmDialog('실력이 고르게 청팀·백팀을 다시 나누고, 점수가 없고 손보지 않은 라운드를 다시 짤까요?', '나누기'))) return;
  const { players, rankOrder } = playersFor(s, state);
  const sides = splitTeams(players, rankOrder);
  s.attendees.forEach((a) => { a.team = sides[a.pid]; });
  if (s.rounds.length) runRegenerate(s, state);
  await save(s, app);
  toast(`청팀 ${s.attendees.filter((a) => a.team === 'blue').length}명 · 백팀 ${s.attendees.filter((a) => a.team === 'white').length}명으로 나눴어요`);
}

function teamBoard(s) {
  const sides = Object.fromEntries(s.attendees.map((a) => [a.pid, a.team]));
  const t = teamScore(s.rounds, sides);
  const lead = t.blue.wins === t.white.wins ? (t.blue.games === t.white.games ? '' : t.blue.games > t.white.games ? 'blue' : 'white') : t.blue.wins > t.white.wins ? 'blue' : 'white';
  return h('div', { class: 'panel team-board' },
    h('div', { class: 'tb-side blue' + (lead === 'blue' ? ' lead' : '') }, h('span', {}, '청팀'), h('b', {}, `${t.blue.wins}승`), h('small', {}, '승점 ', h('em', {}, ptsText(t.blue.games - t.white.games)))),
    h('div', { class: 'tb-vs' }, ':'),
    h('div', { class: 'tb-side white' + (lead === 'white' ? ' lead' : '') }, h('span', {}, '백팀'), h('b', {}, `${t.white.wins}승`), h('small', {}, '승점 ', h('em', {}, ptsText(t.white.games - t.blue.games)))));
}

async function chooseSession(s, state, app) {
  const sat = nextSaturday(new Date());
  const upcoming = [0, 7, 14, 21].map((d) => { const x = new Date(sat + 'T12:00'); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); });
  const options = [
    ...(state.viewer ? [] : upcoming).filter((d) => !state.sessions.some((x) => x.date === d)).map((d) => ({ value: 'new:' + d, label: '새 모임 ' + dateLabel(d) })),
    ...state.sessions.map((x) => ({ value: 'open:' + x.id, label: dateLabel(x.date) + (x.id === s.id ? ' (지금)' : ''), primary: x.id === s.id })),
  ];
  const v = await pickOption({ title: '모임 고르기', columns: 3, options });
  if (!v) return;
  if (v.startsWith('new:')) { const ns = newSession(v.slice(4), state.sessions); state.draft = ns; state.sessionId = ns.id; }
  else state.sessionId = v.slice(5);
  state.scrolledFor = null;
  app.rerender();
}

// ── 오늘 참가자 칸 ─────────────────────────────────
function attendeePanel(s, state, app, nameOf) {
  const open = state.attOpen?.[s.id] ?? !s.rounds.length;
  const toggle = () => { state.attOpen = { ...(state.attOpen || {}), [s.id]: !open }; app.rerender(); };
  const cells = Math.max(s.cellCount || DEFAULT_CELLS, s.attendees.length);
  const lateCount = s.attendees.filter((a) => a.arrive || a.leave).length;
  const head = h('div', { class: 'panel-head' },
    h('h2', {}, `오늘 참가자 (${s.attendees.filter((a) => !a.absent).length}명)`),
    s.attendees.some((a) => a.absent) ? h('span', { class: 'tag bad' }, `불참 ${s.attendees.filter((a) => a.absent).length}명`) : null,
    lateCount ? h('span', { class: 'tag warn' }, `늦참·조퇴 ${lateCount}명`) : null,
    s.mode === 'team' ? h('span', { class: 'tag side-blue' }, `청 ${s.attendees.filter((a) => a.team === 'blue').length}`) : null,
    s.mode === 'team' ? h('span', { class: 'tag side-white' }, `백 ${s.attendees.filter((a) => a.team === 'white').length}`) : null,
    s.mode === 'ab' ? abTags(s, state) : null,
    state.hlPid?.[s.id] ? h('button', { class: 'tag hl-off', 'data-ok': true, onclick: () => highlight(s, null, state, app) }, `${nameOf(state.hlPid[s.id])} 표시 끄기 ✕`) : null,
    h('div', { class: 'spacer' }),
    s.mode === 'team' && s.attendees.length ? h('button', { class: 'secondary', onclick: () => autoSplitTeams(s, state, app) }, '팀 자동 나누기') : null,
    open ? h('button', { class: 'ghost', onclick: () => { s.cellCount = cells + 5; save(s, app); } }, '+5칸') : null,
    h('button', { class: 'secondary', 'data-ok': true, onclick: toggle }, open ? '접기 ▴' : '펼치기 ▾'));
  if (!open) return h('div', { class: 'panel' }, head);
  let grid = h('div', { class: 'attendee-grid' });
  const rec = dayRecord(s);
  const recLine = (pid) => { const r = rec.get(pid); return r && r.wins + r.losses ? h('span', { class: 'day-rec' }, h('b', {}, `${r.wins}승 ${r.losses}패`), h('span', { class: 'pts' + (r.diff < 0 ? ' minus' : '') }, ptsText(r.diff))) : null; };
  for (let i = 0; i < cells; i++) {
    const a = s.attendees[i];
    if (a) {
      const note = a.arrive ? `늦참 ${a.arrive}~` : a.leave ? `~${a.leave} 조퇴` : '';
      const note2 = a.arrive && a.leave ? ` · ~${a.leave} 조퇴` : '';
      grid.append(h('button', { class: 'att-cell filled' + (a.absent ? ' absent' : ''), 'data-ok': true, onclick: () => (state.viewer ? highlight(s, state.hlPid?.[s.id] === a.pid ? null : a.pid, state, app, nameOf) : state.hlPid?.[s.id] === a.pid ? attendeeMenu(s, a, state, app, nameOf) : highlight(s, a.pid, state, app, nameOf)) },
        h('span', { class: 'att-lines' },
          h('span', { class: 'ln' }, a.absent ? h('span', { class: 'late-mark' }, '불참') : null, lateMark(s, a.pid), s.mode === 'team' && a.team ? h('span', { class: 'side side-' + a.team }, SIDE_LABEL[a.team]) : null, nameOf.el(a.pid)),
          note ? h('span', { class: 'note ln' }, note + note2) : null, recLine(a.pid)),
        h('span', { class: 'clock', onclick: (e) => { e.stopPropagation(); timeMenu(s, a, state, app, nameOf); } }, '⏰')));
    } else grid.append(h('button', { class: 'att-cell empty-cell', onclick: () => addAttendees(s, state, app) }, '+ 이름'));
  }
  if (s.mode === 'team') grid = teamColumns(s, grid);
  return h('div', { class: 'panel' }, head, grid);
}

function abTags(s, state) {
  const g = Object.values(abGroups(s, state, false));
  return ['A', 'B'].map((L) => h('span', { class: 'tag group' }, `${L}조 ${g.filter((x) => x === L).length}명`));
}

// 이름을 누르면 대진표에서 그 사람을 표시한다. 표시된 이름을 한 번 더 누르면 메뉴가 뜬다
function highlight(s, pid, state, app, nameOf) {
  if (state.viewer) { if (!s.rounds.length) return; }
  else if (pid && !s.rounds.length) return attendeeMenu(s, s.attendees.find((a) => a.pid === pid), state, app, nameOf);
  state.hlPid = { ...(state.hlPid || {}), [s.id]: pid };
  if (pid) toast(state.viewer ? `${nameOf(pid)} 표시 · 한 번 더 누르면 꺼져요` : `${nameOf(pid)} 표시 · 한 번 더 누르면 메뉴`);
  app.keepScroll = true;
  app.rerender();
}

async function addAttendees(s, state, app) {
  // 빈칸을 누르면 명단이 뜨고, 고를 때마다 다음 칸으로 이어진다
  let added = 0;
  const before = JSON.stringify(s.attendees);
  for (;;) {
    const taken = new Set(s.attendees.map((a) => a.memberId).filter(Boolean));
    const members = state.members.filter((m) => m.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const item = (m) => ({ pid: m.id, name: m.name, disabled: taken.has(m.id), note: taken.has(m.id) ? '이미 있음' : '' });
    const regular = members.filter((m) => memberStatus(m) === 'regular'), paused = members.filter((m) => memberStatus(m) === 'paused');
    const guestsToday = new Set(s.attendees.filter((a) => !a.memberId).map((a) => a.guestName));
    const pastGuests = guestRoster(state.sessions.filter((x) => x.id !== s.id));
    const v = await pickName({
      title: `오늘 참가자 고르기 (${s.attendees.length}명)` + (added ? ` · 방금 ${added}명 추가` : ''),
      groups: [
        { label: '정회원', items: regular.map(item) },
        ...(paused.length ? [{ label: '휴회회원', items: paused.map(item) }] : []),
        ...(pastGuests.length ? [{ label: '전에 온 게스트', items: pastGuests.map((g) => ({ pid: 'guest:' + g.name, name: g.name, disabled: guestsToday.has(g.name), note: guestsToday.has(g.name) ? '이미 있음' : `${g.visits}번 방문` })) }] : []),
      ],
      extra: [{ label: '+ 새 게스트', value: '__guest' }, { label: '다 골랐어요', value: '__done' }],
    });
    if (!v || v === '__done') break;
    if (v === '__guest') { const g = await askGuest(s, state); if (g) { s.attendees.push(g); added++; } continue; }
    if (v.startsWith('guest:')) {
      const g = pastGuests.find((x) => x.name === v.slice(6));
      s.attendees.push({ pid: uid('g'), memberId: null, guestName: g.name, guestGrade: g.grade, guestGender: g.gender, arrive: null, leave: null });
      added++; continue;
    }
    s.attendees.push({ pid: v, memberId: v, arrive: null, leave: null });
    added++;
  }
  if (!added) return;
  if (s.mode === 'team') assignMissingSides(s);
  await attendeesChanged(s, state, app, before);
}

async function askGuest(s, state) {
  const raw = await promptText({ title: '게스트 이름 (끝에 G가 자동으로 붙어요)', placeholder: '예: 김민수' });
  if (!raw) return null;
  const name = guestDisplayName(raw);
  if (s.attendees.some((a) => !a.memberId && a.guestName === name)) { toast(`${name}은 이미 있어요`); return null; }
  // 전에 온 게스트면 지난번 실력을 그대로 쓴다
  const past = guestRoster(state.sessions).find((g) => g.name === name);
  const grade = past ? past.grade : await pickOption({ title: `${name} · 실력`, columns: 3, options: [{ value: 'A', label: '상' }, { value: 'B', label: '중' }, { value: 'C', label: '하' }] });
  if (!grade) return null;
  return { pid: uid('g'), memberId: null, guestName: name, guestGrade: grade, guestGender: past?.gender || 'M', arrive: null, leave: null };
}

// 청백전: 청팀은 왼쪽, 백팀은 오른쪽 칸에 나눠 보여 준다
function teamColumns(s, grid) {
  const cells = [...grid.children];
  const col = (side, label) => h('div', { class: 'team-col team-col-' + side }, h('div', { class: 'team-col-head' }, `${label} ${s.attendees.filter((a) => a.team === side).length}명`), h('div', { class: 'attendee-grid' }));
  const blue = col('blue', '청팀'), white = col('white', '백팀');
  const rest = h('div', { class: 'attendee-grid' });
  cells.forEach((c, i) => {
    const a = s.attendees[i];
    if (a?.team === 'blue') blue.lastChild.append(c);
    else if (a?.team === 'white') white.lastChild.append(c);
    else rest.append(c);
  });
  return h('div', {}, h('div', { class: 'team-cols' }, blue, white), rest.children.length ? rest : null);
}

// 승점(딴 게임 − 잃은 게임)을 "+7점"처럼
const ptsText = (d) => `${d > 0 ? '+' : ''}${d}점`;

function lateMark(s, pid) {
  const f = s.lateFees?.[pid];
  const t = [f?.comment ? '댓' : '', f?.meeting ? '정' : ''].filter(Boolean);
  return t.length ? h('span', { class: 'late-mark', title: '지각비' }, t.join('·')) : null;
}

async function attendeeMenu(s, a, state, app, nameOf) {
  const member = a.memberId ? state.members.find((m) => m.id === a.memberId) : null;
  const female = isFemale(a, member);
  const teamOpt = s.mode === 'team' ? [{ value: 'side', label: a.team === 'blue' ? '백팀으로 옮기기' : '청팀으로 옮기기' }] : [];
  const late = s.lateFees?.[a.pid] || {};
  const v = await pickOption({ title: nameOf(a.pid), columns: 3, options: [
    { value: 'time', label: '늦참·조퇴' }, { value: 'w', label: female ? '여자 W 빼기' : '여자 W 붙이기' }, ...teamOpt,
    { value: 'comment', label: late.comment ? '댓글지각 취소' : '댓글지각 (3,000원)' },
    { value: 'meeting', label: late.meeting ? '정모지각 취소' : '정모지각 (3,000원)' },
    { value: 'absent', label: a.absent ? '불참 취소' : '불참 처리 (3,000원)' },
    { value: 'remove', label: '참가자에서 빼기' }] });
  if (v === 'time') return timeMenu(s, a, state, app, nameOf);
  if (v === 'comment' || v === 'meeting') {
    s.lateFees = { ...(s.lateFees || {}), [a.pid]: { ...late, [v]: !late[v] } };
    toast(`${nameOf(a.pid)} · ${v === 'comment' ? '댓글지각' : '정모지각'} ${late[v] ? '취소했어요' : '넣었어요 (게임비 탭에 반영)'}`);
    return save(s, app);
  }
  if (v === 'side') {
    const before = JSON.stringify(s.attendees);
    a.team = a.team === 'blue' ? 'white' : 'blue';
    return attendeesChanged(s, state, app, before);
  }
  if (v === 'w') {
    // 회원은 다음 모임에도 기억하도록 회원 정보에, 게스트는 오늘 참가 정보에 저장
    if (member) await app.saveMember({ ...member, gender: female ? 'M' : 'F' });
    else a.guestGender = female ? 'M' : 'F';
    if (s.mixed && s.rounds.length) return attendeesChanged(s, state, app, JSON.stringify(s.attendees));
    return save(s, app);
  }
  if (v === 'absent') {
    const before = JSON.stringify(s.attendees);
    a.absent = !a.absent;
    toast(a.absent ? `${nameOf(a.pid)} 불참 처리했어요 · 벌금 3,000원, 대진에서 빠져요` : `${nameOf(a.pid)} 불참을 취소했어요`);
    return attendeesChanged(s, state, app, before);
  }
  if (v === 'remove') {
    const before = JSON.stringify(s.attendees);
    s.attendees = s.attendees.filter((x) => x.pid !== a.pid);
    await attendeesChanged(s, state, app, before);
  }
}

async function timeMenu(s, a, state, app, nameOf) {
  const times = timesOf(s);
  const kind = await pickOption({ title: `${nameOf(a.pid)} · 늦참·조퇴`, columns: 3, options: [
    { value: 'arrive', label: '늦참' }, { value: 'leave', label: '조퇴' }, { value: 'clear', label: '시각 지우기', disabled: !a.arrive && !a.leave }] });
  if (!kind) return;
  const before = JSON.stringify(s.attendees);
  if (kind === 'clear') { a.arrive = null; a.leave = null; }
  else {
    const t = await pickOption({
      title: kind === 'arrive' ? '몇 시부터 칠 수 있나요?' : '몇 시에 떠나나요? (그 라운드부터 빠져요)', columns: 6,
      options: times.slice(1).map((x) => ({ value: x, label: x })) });
    if (!t) return;
    const r = setAttendeeTime(a, kind, t);
    if (r.error) { toast(r.error); return; }
  }
  await attendeesChanged(s, state, app, before);
}

async function attendeesChanged(s, state, app, before) {
  if (s.rounds.length) {
    const ok = await confirmDialog('참가자가 바뀌었어요. 점수가 없고 손보지 않은 남은 라운드를 다시 짤까요?', '다시 짜기', '바꾸지 않기');
    if (!ok) { s.attendees = JSON.parse(before); app.rerender(); return; }
    runRegenerate(s, state);
  }
  await save(s, app);
}

// ── 대진 만들기 ────────────────────────────────────
function actionBar(s, state, app) {
  const enough = s.attendees.length >= 4;
  const scored = s.rounds.some(hasScore);
  return h('div', { class: 'panel' },
    h('div', { class: 'row' },
      !s.rounds.length ? h('button', { class: 'primary', disabled: !enough, onclick: () => autoGenerate(s, state, app) }, '자동 대진') :
        h('button', { class: 'primary', onclick: () => reshuffle(s, state, app) }, '다시 섞기'),
      !s.rounds.length ? h('button', { class: 'secondary', disabled: !enough, onclick: () => blankBracket(s, state, app) }, '빈 대진표(수동)') : null,
      s.rounds.length ? h('button', { class: 'secondary', 'data-ok': true, onclick: () => shareImage(s, state) }, '이미지 공유') : null,
      h('div', { class: 'spacer' }),
      s.rounds.length && !scored ? h('button', { class: 'ghost danger', onclick: async () => { if (await confirmDialog('대진을 모두 지울까요?', '지우기')) { s.rounds = []; s.warnings = []; await save(s, app); } } }, '대진 지우기') : null),
    s.rounds.length ? h('p', { class: 'muted edit-hint', style: { margin: '10px 0 0' } }, '이름을 누르면 바꾸거나 맞바꿀 수 있어요. 손보거나 점수가 들어간 라운드는 "다시 섞기"를 해도 그대로예요.') : null,
    s.warnings?.length ? h('ul', { class: 'warnings' }, s.warnings.map((w) => h('li', {}, w.message))) : null);
}

// from: 이 라운드부터는 지금 시각이 지났어도 다시 짠다(코트취소)
function runRegenerate(s, state, from = Infinity) {
  const { players, rankOrder } = playersFor(s, state, { resplit: true });
  snapshotGrades(s, players);
  const times = timesOf(s);
  // 새 라운드 틀(시각 기준)에 맞춰 정리한 뒤 다시 짠다. 오늘 모임이면 이미 치렀거나 치르는 중인 라운드는 그대로
  const mapped = remapRounds(s.rounds, times);
  if (!mapped.error) s.rounds = mapped.rounds;
  const keepThrough = Math.min(from - 1, s.date === todayISO() ? currentRoundIndex(times, new Date(), s.slotMin) : -1);
  const before = s.rounds;
  const out = regenerate(s, applyExclusions(players, s.rounds), rankOrder, Date.now() & 0x7fffffff, { keepThrough });
  s.rounds = carryExclusions(before, out.rounds); s.warnings = out.warnings;
  recomputeRest(s);
}

async function autoGenerate(s, state, app) {
  if (s.mode === 'team') assignMissingSides(s);
  const { players, rankOrder } = playersFor(s, state);
  snapshotGrades(s, players);
  const out = generateSchedule({ players, times: timesOf(s), courts: s.courts, mixed: s.mixed, mode: s.mode || 'rotation', keepRounds: [], rankOrder, seed: Date.now() & 0x7fffffff });
  s.rounds = out.rounds; s.warnings = out.warnings;
  state.attOpen = { ...(state.attOpen || {}), [s.id]: false };
  await save(s, app);
}

async function reshuffle(s, state, app) {
  const kept = s.rounds.filter(isKept).length;
  if (kept === s.rounds.length) { toast('모든 라운드가 손보았거나 점수가 있어서 다시 섞을 라운드가 없어요'); return; }
  runRegenerate(s, state);
  await save(s, app);
  toast(kept ? `고정된 ${kept}개 라운드는 그대로 두고 다시 섞었어요` : '다시 섞었어요');
}

async function blankBracket(s, state, app) {
  const all = s.attendees.map((a) => a.pid);
  const { players } = playersFor(s, state);
  snapshotGrades(s, players);
  s.rounds = timesOf(s).map((t, i) => ({ index: i, time: t, locked: false, matches: Array.from({ length: s.courts }, (_, c) => ({ court: c + 1, a: [null, null], b: [null, null], score: null })), rest: [...all] }));
  s.warnings = [];
  state.attOpen = { ...(state.attOpen || {}), [s.id]: false };
  await save(s, app);
  toast('자리를 눌러 이름을 넣으세요. 비워 둔 라운드는 "다시 섞기"로 자동으로 채울 수 있어요');
}

async function shareImage(s, state) {
  try {
    const mod = await import('./share-image.js');
    const blob = await mod.renderBracketImage(s, makeNameOf(s, state.members));
    await mod.shareOrDownload(blob, `${s.date}_테니아대진표.png`);
  } catch (e) { toast('이미지를 만들지 못했어요: ' + e.message); }
}

// ── 라운드 · 코트 ──────────────────────────────────
function checkContext(s, state) {
  const { players } = playersFor(s, state);
  return {
    grades: Object.fromEntries(players.map((p) => [p.pid, p.grade])),
    genders: Object.fromEntries(players.map((p) => [p.pid, p.gender])),
    avail: Object.fromEntries(players.map((p) => [p.pid, p.avail])),
    mixed: s.mixed,
    mode: s.mode || 'rotation',
    sides: Object.fromEntries(s.attendees.map((a) => [a.pid, a.team])),
  };
}

function restLabel(s, pid, ri, nameOf) {
  const a = s.attendees.find((x) => x.pid === pid);
  const t = s.rounds[ri].time;
  if (a?.arrive && t < a.arrive) return nameOf(pid) + '(늦참)';
  if (a?.leave && t >= a.leave) return nameOf(pid) + '(조퇴)';
  if ((s.rounds[ri].excluded || []).includes(pid)) return nameOf(pid) + '(쉼)';
  return nameOf(pid);
}

function roundView(s, r, ri, isNow, ctxBase, state, app, nameOf) {
  const issues = checkRound(r, { ...ctxBase, earlierRounds: s.rounds.filter((_, i) => i !== ri) });
  const tags = [];
  if (hasScore(r)) tags.push(h('span', { class: 'tag' }, '점수 고정'));
  else if (r.locked) tags.push(h('button', { class: 'tag', onclick: async () => { if (await confirmDialog(`${ri + 1}라운드를 다시 "다시 섞기" 대상으로 돌릴까요?`, '돌리기')) { r.locked = false; await save(s, app); } } }, '손봄 ✕'));
  if (isNow) tags.push(h('span', { class: 'tag warn' }, '지금'));
  const restPids = r.rest.filter((p) => s.attendees.some((a) => a.pid === p));
  return h('section', { class: 'round tone-' + (ri % 4) + (isNow ? ' now' : '') + (r.matches.some((m) => m.score || m.started) ? ' going' : '') },
    h('div', { class: 'round-head' }, h('h3', {}, `${ri + 1}라운드`), h('span', { class: 'time' }, r.time), tags),
    r.matches.length || gaps(s, r).length ? h('div', { class: 'courts' }, [
      ...r.matches.map((m) => [m.court, courtView(s, r, ri, m, issues.filter((i) => i.court === m.court), state, app, nameOf)]),
      ...gaps(s, r).map((g) => [g.court, gapView(s, r, ri, g, state, app, nameOf)])].sort((x, y) => x[0] - y[0]).map((x) => x[1])) :
      h('p', { class: 'muted' }, '이 라운드는 인원이 모자라 경기가 없어요'),
    h('div', { class: 'rest-row' },
      restPids.length ? h('div', { class: 'rest' }, '휴식: ', h('b', {}, restPids.map((p, i) => [i ? ', ' : '', h('span', { class: p === state.hlPid?.[s.id] ? 'hl' : '' }, restLabel(s, p, ri, nameOf))]))) : h('div'),
      h('button', { class: 'ghost small', onclick: () => editExclusions(s, r, ri, state, app, nameOf) },
        (r.excluded || []).length ? `쉴 사람 ${(r.excluded || []).length}명 ✎` : '쉴 사람 +')));
}

// 취소했거나 자동으로 채우지 못해 비어 있는 코트들
function gaps(s, r) {
  const has = (c) => r.matches.some((m) => m.court === c);
  const off = (r.off || []).filter((c) => c <= s.courts && !has(c)).map((court) => ({ court, off: true }));
  const gone = [...off, ...(r.cancelled || []).filter((m) => !has(m.court) && !(r.off || []).includes(m.court)).map((m) => ({ court: m.court, m }))];
  const empty = Array.from({ length: s.courts }, (_, i) => i + 1).filter((c) => !has(c) && !gone.some((g) => g.court === c)).map((court) => ({ court, empty: true }));
  return [...gone, ...empty];
}

function gapView(s, r, ri, g, state, app, nameOf) {
  if (g.empty) {
    return h('div', { class: 'court gone' },
      h('div', { class: 'court-head' }, `${g.court}코트`, h('span', { class: 'tag' }, '빈 코트'), h('div', { class: 'spacer' }),
        h('button', { class: 'ghost small', onclick: () => toManual(s, r, ri, { court: g.court, a: [], b: [] }, app) }, '수기입력'),
        h('button', { class: 'ghost small', onclick: () => courtOff(s, ri, g.court, true, state, app) }, '코트취소')),
      h('p', { class: 'muted' }, '자동으로 채우지 못한 코트예요'));
  }
  const names = g.m ? [...g.m.a, ...g.m.b].filter((p) => p && s.attendees.some((a) => a.pid === p)).map(nameOf).join(' · ') : '';
  const back = async () => {
    if (g.off) return courtOff(s, ri, g.court, false, state, app);
    restoreMatch(r, g.court, activePids(s));
    recomputeRest(s);
    await save(s, app);
  };
  return h('div', { class: 'court gone' },
    h('div', { class: 'court-head' }, `${g.court}코트`, h('span', { class: 'tag' }, g.off ? '코트취소' : '대진취소'), h('div', { class: 'spacer' }), h('button', { class: 'ghost small', onclick: back }, '되살리기')),
    h('p', { class: 'muted' }, g.off ? '이 시간에는 쓰지 않는 코트예요' : names || '빈 경기'));
}

const activePids = (s) => s.attendees.filter((a) => !a.absent).map((a) => a.pid);

async function dropMatch(s, r, ri, m, app, nameOf) {
  const names = [...m.a, ...m.b].filter(Boolean).map(nameOf).join('·');
  if (!(await confirmDialog(`${ri + 1}라운드 ${m.court}코트 대진을 취소할까요?\n${names}\n\n이 경기만 없어지고 다른 경기는 그대로예요.`, '대진취소'))) return;
  cancelMatch(r, m.court);
  recomputeRest(s);
  await save(s, app);
}

// 수기입력: 이 코트만 비우고 직접 넣는다. 자동으로: 다시 자동 대진에 넣는다
async function toManual(s, r, ri, m, app) {
  if ([...m.a, ...m.b].some(Boolean) && !(await confirmDialog(`${ri + 1}라운드 ${m.court}코트를 비우고 직접 넣을까요?\n\n"다시 섞기"를 해도 이 코트는 그대로 있어요.`, '수기입력'))) return;
  startManual(r, m.court);
  recomputeRest(s);
  await save(s, app);
}

async function toAuto(s, r, ri, m, state, app) {
  const redraw = !isKept(r);
  if (redraw && !(await confirmDialog(`${ri + 1}라운드 ${m.court}코트를 자동 대진에 넣을까요?\n\n점수가 없고 손보지 않은 라운드는 다시 짜요.`, '자동으로'))) return;
  setManual(r, m.court, false);
  if (redraw) runRegenerate(s, state, ri);
  await save(s, app);
}

// 코트취소(off) · 되살리기: 코트를 빼거나 돌려놓고, 점수가 없고 손보지 않은 라운드를 다시 짠다
async function courtOff(s, ri, court, off, state, app) {
  if (!(await confirmDialog(`${ri + 1}라운드에서 ${court}코트를 ${off ? '뺄까요' : '다시 쓸까요'}?\n\n점수가 없고 손보지 않은 라운드는 다시 짜요.`, off ? '코트취소' : '되살리기'))) return;
  if (setCourtOff(s.rounds, court, ri, off, activePids(s))) runRegenerate(s, state, ri);
  recomputeRest(s);
  await save(s, app);
}

// 라운드별 자동제외: 고른 사람은 이 라운드 자동 대진에서 빠진다
async function editExclusions(s, r, ri, state, app, nameOf, m = null) {
  const times = timesOf(s);
  const ex = new Set(r.excluded || []);
  const here = s.attendees.filter((a) => !a.absent && availableRounds(a, times)[ri]);
  const onCourt = m ? new Set([...m.a, ...m.b].filter(Boolean)) : new Set();
  const v = await pickName({
    title: `${ri + 1}라운드${m ? ` ${m.court}코트` : ''} 쉴 사람 (누르면 넣고 빼요)`,
    groups: [
      { label: '쉬는 사람 (누르면 다시 넣어요)', items: here.filter((a) => ex.has(a.pid)).map((a) => ({ pid: a.pid, name: nameOf(a.pid), note: '쉼' })) },
      ...(m ? [{ label: `${m.court}코트 사람`, items: here.filter((a) => onCourt.has(a.pid) && !ex.has(a.pid)).map((a) => ({ pid: a.pid, name: nameOf(a.pid) })) }] : []),
      { label: m ? '그 밖에 이 라운드에 나올 수 있는 사람' : '이 라운드에 나올 수 있는 사람', items: here.filter((a) => !ex.has(a.pid) && !onCourt.has(a.pid)).map((a) => ({ pid: a.pid, name: nameOf(a.pid) })) },
    ],
  });
  if (!v) return;
  toggleExclusion(r, v);
  const playing = r.matches.some((m) => [...m.a, ...m.b].includes(v));
  if (r.excluded.includes(v) && playing) {
    if (isKept(r)) toast(`${ri + 1}라운드는 점수가 있거나 손본 라운드라 그대로예요. 자리를 직접 바꿔 주세요`);
    else if (await confirmDialog(`${nameOf(v)} 님이 ${ri + 1}라운드에 들어가 있어요. 점수가 없고 손보지 않은 남은 라운드를 다시 짤까요?`, '다시 짜기', '나중에')) runRegenerate(s, state);
  }
  await save(s, app);
}

function gamesIn(s, pid) { return s.rounds.reduce((n, r) => n + r.matches.filter((m) => [...m.a, ...m.b].includes(pid)).length, 0); }

function courtView(s, r, ri, m, issues, state, app, nameOf) {
  const slot = (team, i) => {
    const pid = m[team][i];
    return h('button', { class: 'slot' + (pid ? '' : ' blank'), onclick: () => editSlot(s, r, ri, m, team, i, state, app, nameOf) }, pid ? nameOf.el(pid) : '+ 이름');
  };
  const key = `${s.id}:${ri}:${m.court}`;
  const open = state.scoreOpen === key;
  const full = [...m.a, ...m.b].every(Boolean);
  const byHand = (r.manual || []).includes(m.court);
  const labels = [...new Set(issues.filter((i) => !i.block && !(byHand && i.code === 'LEVEL_MIX')).map((i) => i.label))];
  const blocks = [...new Set(issues.filter((i) => i.block).map((i) => i.label))];
  const win = m.score ? (m.score.a === 6 ? 'a' : 'b') : null;
  const res = (t) => (win ? (win === t ? ' win' : ' lose') : '');
  const stage = win ? ' done' : m.started ? ' live' : ' ready';
  const askStart = async (e) => {
    if (m.score || m.started || !full || e.target.closest('button')) return;
    if (!(await confirmDialog(`${ri + 1}라운드 ${m.court}코트 게임을 시작할까요?\n${m.a.map(nameOf).join('·')}  VS  ${m.b.map(nameOf).join('·')}`, '게임 시작'))) return;
    m.started = true; await save(s, app);
  };
  return h('div', { class: 'court' + stage, onclick: askStart },
    h('div', { class: 'court-head' }, `${m.court}코트`, win ? h('span', { class: 'tag stage done' }, '끝') : m.started ? h('span', { class: 'tag stage live' }, '진행 중') : null, m.group && hasGroups(s.mode) ? h('span', { class: 'tag group' }, `${m.group}조`) : null,
      byHand ? h('span', { class: 'tag' }, '수기') : null,
      blocks.map((l) => h('span', { class: 'tag bad' }, l)), labels.map((l) => h('span', { class: 'tag warn' }, l)),
      h('div', { class: 'spacer' }),
      h('button', { class: 'ghost small', onclick: () => editExclusions(s, r, ri, state, app, nameOf, m) }, '쉴 사람')),
    // 왼쪽 팀 : 오른쪽 팀 — 점수(왼쪽 : 오른쪽)와 같은 방향
    h('div', { class: 'match-row' },
      h('div', { class: 'team team-a' + sideClass(s, m.a) + res('a') }, win === 'a' ? h('span', { class: 'win-badge' }, '승리') : null, s.mode === 'team' ? h('span', { class: 'team-label' }, '청팀') : null, slot('a', 0), h('span', { class: 'amp' }, '&'), slot('a', 1)),
      h('div', { class: 'vs' }, h('span', {}, 'VS')),
      h('div', { class: 'team team-b' + sideClass(s, m.b) + res('b') }, win === 'b' ? h('span', { class: 'win-badge' }, '승리') : null, s.mode === 'team' ? h('span', { class: 'team-label' }, '백팀') : null, slot('b', 0), h('span', { class: 'amp' }, '&'), slot('b', 1))),
    open ? scorePad(s, m, key, state, app, nameOf) :
      !m.score && !m.started && full ? h('button', { class: 'score-btn none start-btn', onclick: (e) => { e.stopPropagation(); askStart({ target: e.currentTarget.parentNode }); } }, '▶ 게임 시작') :
      h('button', { class: 'score-btn' + (m.score ? '' : ' none'), disabled: !full, onclick: () => { state.scoreOpen = key; state.scoreDraft = m.score ? { ...m.score } : { a: null, b: null }; state.scoreMsg = ''; app.keepScroll = true; app.rerender(); } },
        m.score ? [h('b', { class: win === 'a' ? 'w' : 'l' }, m.score.a), h('i', {}, ':'), h('b', { class: win === 'b' ? 'w' : 'l' }, m.score.b)] : '점수 입력'),
    m.score || open ? null : h('div', { class: 'court-tools' }, m.started
      ? h('button', { class: 'ghost small', onclick: async () => { if (await confirmDialog(`${ri + 1}라운드 ${m.court}코트를 시작 전으로 되돌릴까요? 대진은 그대로 남아요.`, '시작취소')) { m.started = false; await save(s, app); } } }, '시작취소')
      : [h('button', { class: 'ghost small', onclick: () => (byHand ? toAuto(s, r, ri, m, state, app) : toManual(s, r, ri, m, app)) }, byHand ? '자동으로' : '수기입력'),
        h('button', { class: 'ghost small', onclick: () => dropMatch(s, r, ri, m, app, nameOf) }, '대진취소'),
        h('button', { class: 'ghost small', onclick: () => courtOff(s, ri, m.court, true, state, app) }, '코트취소')]));
}

function sideClass(s, team) {
  if (s.mode !== 'team') return '';
  const t = s.attendees.find((a) => a.pid === team[0])?.team;
  return t ? ' on-' + t : '';
}

function scorePad(s, m, key, state, app, nameOf) {
  const d = state.scoreDraft;
  const pick = async (team, n) => {
    d[team] = n;
    state.scoreMsg = '';
    if (d.a != null && d.b != null) {
      const v = validateScore(d.a, d.b);
      if (v.ok) { m.score = { a: d.a, b: d.b }; state.scoreOpen = null; await save(s, app); return; }
      state.scoreMsg = v.message;
    }
    app.keepScroll = true; app.rerender();
  };
  const row = (team) => h('div', { class: 'pad-row' + (d[team] === 6 ? ' win' : d[team] != null ? ' lose' : '') },
    h('div', { class: 'lbl' }, m[team].map(nameOf).join('·'), d[team] === 6 ? h('span', { class: 'win-badge' }, '승리') : null),
    h('div', { class: 'nums' }, [0, 1, 2, 3, 4, 5, 6].map((n) => h('button', { class: d[team] === n ? 'on' : '', onclick: () => pick(team, n) }, n))));
  return h('div', { class: 'score-pad' }, row('a'), row('b'),
    state.scoreMsg ? h('div', { class: 'msg' }, state.scoreMsg) : null,
    h('div', { class: 'row end' },
      m.score ? h('button', { class: 'ghost danger', onclick: async () => { if (await confirmDialog('이 경기 점수를 지울까요?', '지우기')) { m.score = null; state.scoreOpen = null; await save(s, app); } } }, '점수 지우기') : null,
      h('button', { class: 'ghost', onclick: () => { state.scoreOpen = null; app.keepScroll = true; app.rerender(); } }, '닫기')));
}

async function editSlot(s, r, ri, m, team, i, state, app, nameOf) {
  if (m.score && !(await confirmDialog('점수가 있는 경기예요. 이름을 바꿀까요? (점수는 그대로 둬요)', '바꾸기'))) return;
  const current = m[team][i];
  const times = timesOf(s);
  const where = new Map();
  r.matches.forEach((mm) => ['a', 'b'].forEach((t) => mm[t].forEach((p, j) => { if (p) where.set(p, { mm, t, j }); })));
  const free = [], elsewhere = [], away = [];
  for (const a of s.attendees) {
    if (a.pid === current) continue;
    const avail = !a.absent && availableRounds(a, times)[ri];
    const balls = gamesIn(s, a.pid);
    if (!avail) away.push({ pid: a.pid, name: nameOf(a.pid), note: a.absent ? '불참' : a.arrive && times[ri] < a.arrive ? '늦참' : '조퇴', disabled: true });
    else if (where.has(a.pid)) elsewhere.push({ pid: a.pid, name: nameOf(a.pid), note: `${where.get(a.pid).mm.court}코트`, balls });
    else free.push({ pid: a.pid, name: nameOf(a.pid), balls });
  }
  const v = await pickName({
    title: `${ri + 1}라운드 ${m.court}코트 · ${current ? nameOf(current) + ' 자리' : '빈 자리'}`,
    groups: [
      { label: '이 라운드에 비어 있는 사람', items: free },
      { label: (r.manual || []).includes(m.court) && !isKept(r) ? '이미 다른 자리에 있는 사람 (누르면 데려오고 나머지를 다시 짜요)' : '이미 다른 코트에 있는 사람 (누르면 자리를 맞바꿔요)', items: elsewhere },
      { label: '이 시간에 없는 사람', items: away },
    ],
    extra: current ? [{ label: '자리 비우기', value: '__clear' }] : [],
  });
  if (!v) return;
  // 수기 코트: 라운드를 고정하지 않고 이 코트만 정한다. 다른 코트에서 데려왔으면 나머지 코트를 다시 짠다
  if ((r.manual || []).includes(m.court) && !isKept(r)) {
    if (seatManual(r, m.court, team, i, v)) { runRegenerate(s, state, ri); toast(`${nameOf(v)} 님이 있던 코트를 다시 짰어요`); }
    recomputeRest(s);
    return save(s, app);
  }
  const out = applySlotPick(r, m.court, team, i, v);
  if (out.touchedScored && !(await confirmDialog(`${nameOf(v)} 님이 있던 경기에는 점수가 있어요. 맞바꾸면 그 점수가 다른 사람 기록이 돼요. 계속할까요?`, '맞바꾸기'))) return;
  s.rounds[ri] = out.round;
  recomputeRest(s);
  await save(s, app);
}

// ── 레벨별: 코트(조)마다 승급·강등 ──────────────────────
const LV = ['A', 'B', 'C'];
function levelPanel(s, state, app, nameOf) {
  const levelOf = Object.fromEntries(playersFor(s, state).players.map((p) => [p.pid, p.grade]));
  const years = Object.fromEntries(state.members.filter((m) => m.birthYear).map((m) => [m.id, m.birthYear]));
  const auto = autoMoves(s, levelOf, years);
  const fin = finalMoves(s, levelOf, years);
  const ab = s.mode === 'ab';
  const LS = ab ? ['A', 'B'] : LV;
  const rec = dayRecord(s);
  const recText = (pid) => { const r = rec.get(pid); return r ? `${r.wins}승 ${r.losses}패 · ${ptsText(r.diff)}` : ''; };
  const cell = (L, kind) => {
    if (!canMove(s.mode, L, kind)) return h('div', { class: 'lv-cell none ' + kind },
      h('span', { class: 'lv-kind' }, kind === 'up' ? '▲ 승급' : '▼ 강등'), h('span', { class: 'lv-who' }, h('small', {}, kind === 'up' ? '맨 위 조' : '맨 아래 조')));
    const manual = s.levelMoves?.[L]?.[kind] !== undefined;
    const pid = fin[L][kind];
    return h('button', { class: 'lv-cell ' + kind + (manual ? ' manual' : ''), onclick: () => pickMove(s, L, kind, levelOf, auto, recText, nameOf, app) },
      h('span', { class: 'lv-kind' }, kind === 'up' ? '▲ 승급' : '▼ 강등'),
      h('span', { class: 'lv-who' }, h('b', {}, pid ? nameOf(pid) : '없음'), pid ? h('small', {}, recText(pid) || '경기 없음') : null));
  };
  return h('div', { class: 'panel level-moves' },
    h('div', { class: 'panel-head' }, h('h2', {}, '승급 · 강등'), h('span', { class: 'muted edit-hint' }, '다음 레벨전부터 자동으로 반영돼요. 눌러서 직접 바꿀 수 있어요')),
    h('div', { class: 'lv-grid' + (ab ? ' two' : '') }, ...LS.map((L, i) => h('div', { class: 'lv-col' },
      h('div', { class: 'lv-court' }, ab ? null : h('b', {}, `${i + 1}코트`), h('span', { class: 'tag group' }, `${L}조`)), cell(L, 'up'), cell(L, 'down')))),
    h('p', { class: 'muted small' }, (ab ? 'B조 최다승은 A·B·C 레벨이 한 단계 위로, A조 최다패는 한 단계 아래로. ABC전에도 반영되고, 다음 AB전 조는 바뀐 레벨 순위로 다시 반씩 나눠요. ' : '최다승은 한 레벨 위로, 최다패는 한 레벨 아래로. ') + '승패가 먼저이고, 승패가 같으면 승점(딴 게임 − 잃은 게임), 그래도 같으면 승급은 나이 많은 사람·강등은 나이 어린 사람(회원명단의 출생연도). 게스트는 대상이 아니에요.'));
}

async function pickMove(s, L, kind, levelOf, auto, recText, nameOf, app) {
  const rec = dayRecord(s);
  const z = { wins: 0, losses: 0, diff: 0 };
  const r = (pid) => rec.get(pid) || z;
  // 승패가 먼저, 승패가 같으면 승점. 경기 없는 사람은 맨 뒤
  const none = (pid) => (r(pid).wins + r(pid).losses ? 0 : 1);
  const people = s.attendees.filter((a) => a.memberId && !a.absent && levelOf[a.pid] === L)
    .sort((x, y) => none(x.pid) - none(y.pid) || (kind === 'up' ? byBest : byWorst)(r(x.pid), r(y.pid)));
  const a = auto[L][kind];
  const two = (name, sub) => [h('b', { class: 'opt-name' }, name), sub ? h('small', { class: 'opt-sub' }, sub) : null];
  const v = await pickOption({ title: `${L}조 ${kind === 'up' ? '승급' : '강등'}`, columns: 3, options: [
    { value: '__auto', label: two('자동', a ? nameOf(a) : '없음') }, { value: 'none', label: two('없음', '') },
    ...people.map((p) => ({ value: p.pid, label: two(nameOf(p.pid), recText(p.pid) || '경기 없음') }))] });
  if (!v) return;
  const moves = { ...(s.levelMoves || {}) };
  const row = { ...(moves[L] || {}) };
  if (v === '__auto') delete row[kind]; else row[kind] = v;
  moves[L] = row;
  s.levelMoves = moves;
  await save(s, app);
}

// ── 오늘의 기록: 최다승·최다패·0패(6:0) 경기 — 점수에서 자동으로 ──
function todayPanel(s, nameOf) {
  const scored = s.rounds.flatMap((r, ri) => r.matches.filter((m) => m.score).map((m) => ({ m, ri })));
  if (!scored.length && !hasGroups(s.mode)) return null;
  const rec = [...dayRecord(s)].filter(([, r]) => r.wins + r.losses);
  const top = (key) => { const max = Math.max(0, ...rec.map(([, r]) => r[key])); return max ? rec.filter(([, r]) => r[key] === max).sort((a, b) => (key === 'wins' ? byBest : byWorst)(a[1], b[1])) : []; };
  const who = (list, key) => list.length ? list.map(([pid, r]) => h('div', { class: 'td-person' }, h('b', {}, nameOf(pid)), h('small', {}, `${r.wins}승 ${r.losses}패 · ${ptsText(r.diff)}`))) : h('span', { class: 'muted' }, '아직 없어요');
  const bagels = scored.filter(({ m }) => m.score.a === 0 || m.score.b === 0).map(({ m, ri }) => {
    const winA = m.score.a > m.score.b;
    const team = (t) => m[t].filter(Boolean).map(nameOf).join(' · ');
    return h('div', { class: 'td-bagel' }, h('span', { class: 'td-where' }, `${ri + 1}R ${m.court}코트`),
      h('span', { class: 'td-team win' }, h('i', {}, '승'), team(winA ? 'a' : 'b')), h('span', { class: 'td-team lose' }, h('i', {}, '패'), team(winA ? 'b' : 'a')));
  });
  return h('div', { class: 'panel today-rec' },
    h('div', { class: 'panel-head' }, h('h2', {}, '오늘의 기록'), h('span', { class: 'muted' }, '점수를 넣으면 자동으로 채워져요')),
    h('div', { class: 'td-grid' },
      h('div', { class: 'td-box most-win' }, h('h4', {}, '🏆 최다승'), who(top('wins'))),
      h('div', { class: 'td-box most-lose' }, h('h4', {}, '💧 최다패'), who(top('losses')))),
    h('div', { class: 'td-box bagel' }, h('h4', {}, '🥯 0패 경기'),
      bagels.length ? h('div', { class: 'td-bagels' }, bagels) : h('span', { class: 'muted' }, '아직 없어요')));
}
