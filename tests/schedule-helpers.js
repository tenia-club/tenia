import { generateSchedule, GRADE_POINTS } from '../js/core/schedule.js';
import { roundTimes, availableRounds } from '../js/core/time.js';
export const T6 = roundTimes('13:00', '16:00', 30);
const G = ['A', 'B', 'C'];
export function makePlayers(n, times = T6) {
  return Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, grade: G[i % 3], gender: i % 2 ? 'F' : 'M', avail: times.map(() => true) }));
}
export function mixedPlayers(m, f, times = T6) {
  const out = [];
  for (let i = 0; i < m; i++) out.push({ pid: 'M' + i, grade: G[i % 3], gender: 'M', avail: times.map(() => true) });
  for (let i = 0; i < f; i++) out.push({ pid: 'F' + i, grade: G[(i + 1) % 3], gender: 'F', avail: times.map(() => true) });
  return out;
}
export function withLate(players, k, time, times = T6) {
  return players.map((p, i) => (i < k ? { ...p, avail: availableRounds({ arrive: time, leave: null }, times) } : p));
}
export function gen(players, seed = 1, opts = {}) {
  const times = opts.times || T6;
  const ps = players.map((p) => (p.avail.length === times.length ? p : { ...p, avail: times.map(() => true) }));
  return generateSchedule({ players: ps, times, courts: opts.courts ?? 3, mixed: !!opts.mixed, keepRounds: opts.keepRounds || [], rankOrder: opts.rankOrder || [], seed });
}
export const allMatches = (r) => r.rounds.flatMap((x) => x.matches);
export const allTeams = (r) => allMatches(r).flatMap((m) => [m.a, m.b]);
export function gamesPerPlayer(r, players) {
  const c = new Map(players.map((p) => [p.pid, 0]));
  allMatches(r).forEach((m) => [...m.a, ...m.b].forEach((p) => c.set(p, (c.get(p) || 0) + 1)));
  return [...c.values()];
}
export function gamesOf(r, pid) { return allMatches(r).filter((m) => [...m.a, ...m.b].includes(pid)).length; }
export function noDuplicates(round) { const ps = round.matches.flatMap((m) => [...m.a, ...m.b]).filter(Boolean); return new Set(ps).size === ps.length; }
export function partnerRepeats(r) {
  const seen = new Map(); let rep = 0;
  allTeams(r).forEach((t) => { const k = [...t].sort().join('|'); if (seen.has(k)) rep++; seen.set(k, 1); });
  return rep;
}
export function teamSum(team, players) { return team.reduce((s, pid) => s + GRADE_POINTS[players.find((p) => p.pid === pid).grade], 0); }
