// 파트너 궁합: 회원이 누구와 짝일 때 승률이 어땠는지
import { playerResults, inRange } from './stats.js';

export function partnerStats(memberId, sessions, range = {}, minGames = 2, n = 2) {
  const map = new Map();
  for (const r of playerResults(sessions.filter((s) => inRange(s.date, range)))) {
    if (r.memberId !== memberId || !r.partnerMemberId) continue;
    const p = map.get(r.partnerMemberId) || { partnerId: r.partnerMemberId, games: 0, wins: 0, losses: 0, winRate: 0 };
    p.games++; r.won ? p.wins++ : p.losses++;
    map.set(r.partnerMemberId, p);
  }
  const all = [...map.values()];
  all.forEach((p) => { p.winRate = p.wins / p.games; });
  all.sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  const eligible = all.filter((p) => p.games >= minGames);
  const best = eligible.slice(0, n);
  const worst = eligible
    .filter((p) => !best.includes(p))
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games)
    .slice(0, n);
  return { best, worst, all };
}

// 클럽 전체 콤비(두 회원이 한 팀일 때) 기록: 베스트·워스트 n쌍
export function pairStats(sessions, range = {}, minGames = 2, n = 3) {
  const map = new Map();
  for (const r of playerResults(sessions.filter((s) => inRange(s.date, range)))) {
    if (!r.memberId || !r.partnerMemberId || r.memberId > r.partnerMemberId) continue; // 한 경기를 한 번만
    const key = r.memberId + '|' + r.partnerMemberId;
    const p = map.get(key) || { a: r.memberId, b: r.partnerMemberId, games: 0, wins: 0, losses: 0, winRate: 0 };
    p.games++; r.won ? p.wins++ : p.losses++;
    map.set(key, p);
  }
  const all = [...map.values()].filter((p) => p.games >= minGames);
  all.forEach((p) => { p.winRate = p.wins / p.games; });
  const best = [...all].sort((x, y) => y.winRate - x.winRate || y.games - x.games).slice(0, n);
  const worst = all.filter((p) => !best.includes(p)).sort((x, y) => x.winRate - y.winRate || y.games - x.games).slice(0, n);
  return { best, worst };
}
