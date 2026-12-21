// 연습용 가짜 데이터: 회원 20명 + 지난 토요일 모임 8번(자동 대진·점수까지, 날짜는 오늘 기준) + 다가오는 토요일 모임(자동 대진, 점수 없음)
// 쓰는 법(PC 크롬 개발자 도구 콘솔): (await import('/tests/seed-demo.js')).seedDemo()
// 주의: 이 브라우저에 있던 회원·기록이 모두 지워지고 연습 데이터로 바뀐다
import { openStore, SCHEMA_VERSION } from '../js/store.js';
import { makeRng } from '../js/core/rng.js';
import { roundTimes, availableRounds, nextSaturday } from '../js/core/time.js';
import { generateSchedule, splitTeams, GRADE_POINTS } from '../js/core/schedule.js';
import { cumulativeStats } from '../js/core/stats.js';
import { rankMembers, gradesFromRanking } from '../js/core/ranking.js';
import { memberLevels } from '../js/core/levels.js';
import { newSession, orientTeams } from '../js/core/session-ops.js';

const NAMES = ['김민수', '이지은', '박서준', '최유진', '정우성', '강하늘', '조민호', '윤서연', '장동건', '임수정',
  '한지민', '오세훈', '서강준', '신민아', '권상우', '황정민', '송강호', '배수지', '전도연', '유재석'];
const FEMALE = new Set(['이지은', '최유진', '윤서연', '임수정', '한지민', '신민아', '배수지', '전도연']);
const GUESTS = ['홍길동G', '김철수G', '이영희G'];
// 대진 방식 순서(지난 모임 8번): 일반(rotation) · 청백전(team) · 레벨전(level)
const MODES = ['rotation', 'rotation', 'rotation', 'team', 'level', 'rotation', 'level', 'team'];
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function buildDemo(seed = 20261217) {
  // 날짜는 오늘 기준: 다가오는 토요일 앞의 토요일 8번 + 다가오는 토요일(점수 없음)
  const upcoming = nextSaturday(new Date());
  const plan = [...MODES.map((mode, i) => [addDays(upcoming, -7 * (MODES.length - i)), mode]), [upcoming, 'rotation', { noScore: true }]];
  const rnd = makeRng(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  // 회원마다 숨은 실력(점수 만들 때만 씀)
  const skill = {};
  const members = NAMES.map((name, i) => {
    const id = 'm_demo' + String(i + 1).padStart(2, '0');
    skill[id] = 1 + rnd() * 2;
    return { id, name, phone: `010-0000-${String(1001 + i)}`, manualRank: null, active: true,
      status: i === 19 ? 'paused' : 'regular', gender: FEMALE.has(name) ? 'F' : 'M', birthYear: 1962 + Math.floor(rnd() * 34) };
  });
  const sessions = [];
  plan.forEach(([date, mode, opt], si) => {
    const before = sessions.filter((x) => x.date < date);
    const ranked = rankMembers(members, cumulativeStats(before, {}));
    const grades = gradesFromRanking(ranked);
    const order = ranked.map((r) => r.memberId);
    const s = { ...newSession(date, sessions), mode };
    // 참가자 16~19명(휴회회원 제외) + 가끔 게스트
    const pool = members.filter((m) => m.status === 'regular').sort(() => rnd() - 0.5);
    const count = 16 + Math.floor(rnd() * 4);
    s.attendees = pool.slice(0, count).map((m) => ({ pid: m.id, memberId: m.id, arrive: null, leave: null }));
    if (si % 3 === 1) {
      const g = GUESTS[si % GUESTS.length];
      const pid = 'g_demo' + si;
      skill[pid] = 1.5 + rnd();
      s.attendees.push({ pid, memberId: null, guestName: g, guestGrade: 'B', guestGender: 'M', arrive: null, leave: null });
    }
    // 늦참 1명, 조퇴 1명
    s.attendees[2].arrive = '14:00';
    s.attendees[5].leave = '15:00';
    // 지각비·불참 몇 명
    s.lateFees = { [s.attendees[7].pid]: { comment: true }, [s.attendees[9].pid]: { meeting: true } };
    if (si % 2 === 0) s.attendees[s.attendees.length - 1].absent = true;

    const times = roundTimes(s.start, s.end, s.slotMin);
    let levelOf = null;
    if (mode === 'level') {
      const firstLevel = plan.find(([, md]) => md === 'level')[0];
      const fb = gradesFromRanking(rankMembers(members, cumulativeStats(sessions.filter((x) => x.date < firstLevel), {})));
      levelOf = memberLevels(members, sessions, date, fb);
    }
    const byId = new Map(members.map((m) => [m.id, m]));
    const players = s.attendees.map((a) => {
      const m = a.memberId ? byId.get(a.memberId) : null;
      const grade = levelOf && m ? levelOf[m.id] : (m ? grades[m.id] || 'B' : a.guestGrade);
      return { pid: a.pid, grade, gender: m?.gender === 'F' ? 'F' : 'M', avail: a.absent ? times.map(() => false) : availableRounds(a, times) };
    });
    players.forEach((p) => { s.grades[p.pid] = p.grade; });
    const rankOrder = [...order.filter((id) => s.attendees.some((a) => a.pid === id)), ...s.attendees.filter((a) => !a.memberId).map((a) => a.pid)];
    if (mode === 'team') {
      const sides = splitTeams(players, rankOrder);
      s.attendees.forEach((a) => { a.team = sides[a.pid]; });
      players.forEach((p) => { p.side = sides[p.pid]; });
    }
    const out = generateSchedule({ players, times, courts: s.courts, mixed: false, mode, keepRounds: [], rankOrder, seed: seed + si });
    s.rounds = out.rounds; s.warnings = out.warnings;
    // 점수: 실력 합이 높은 팀이 이길 가능성이 크게
    const power = (team) => team.reduce((t, p) => t + (skill[p] || 2) + (GRADE_POINTS[s.grades[p]] || 2) * 0.3, 0);
    if (!opt?.noScore) for (const r of s.rounds) for (const m of r.matches) {
      if (m.a.some((p) => !p) || m.b.some((p) => !p)) continue;
      const pa = power(m.a), pb = power(m.b);
      const aWins = rnd() < pa / (pa + pb);
      const lose = rnd() < 0.08 ? 0 : pick([1, 2, 2, 3, 3, 4, 4, 5]);
      m.score = aWins ? { a: 6, b: lose } : { a: lose, b: 6 };
    }
    orientTeams(s);
    sessions.push(s);
  });
  return { app: 'tenia', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), members, sessions, settings: {} };
}

export async function seedDemo() {
  const store = await openStore();
  const data = buildDemo();
  // 암호는 그대로 둔다
  for (const k of ['pinHash', 'pinKind']) { const v = await store.getSetting(k); if (v) data.settings[k] = v; }
  await store.importBackup(JSON.stringify(data));
  store.close();
  location.reload();
  return `회원 ${data.members.length}명, 모임 ${data.sessions.length}번을 넣었어요`;
}
