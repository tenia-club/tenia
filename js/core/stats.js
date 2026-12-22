// 경기 결과 추출과 주별·누적 통계
const inRange = (date, range = {}) => (!range.from || date >= range.from) && (!range.to || date <= range.to);

function memberIdOf(session, pid) {
  const a = session.attendees.find((x) => x.pid === pid);
  return a ? a.memberId ?? null : (pid.startsWith('g') ? null : pid);
}

export function playerResults(sessions) {
  const out = [];
  for (const s of sessions) {
    for (const r of s.rounds) {
      for (const m of r.matches) {
        if (!m.score || m.a.length !== 2 || m.b.length !== 2 || m.a.concat(m.b).some((p) => !p)) continue;
        const sides = [[m.a, m.b, m.score.a, m.score.b], [m.b, m.a, m.score.b, m.score.a]];
        for (const [team, opp, gf, ga] of sides) {
          team.forEach((pid, i) => {
            const partnerPid = team[1 - i];
            out.push({
              sessionId: s.id, date: s.date, pid, memberId: memberIdOf(s, pid),
              partnerPid, partnerMemberId: memberIdOf(s, partnerPid),
              opponents: [...opp], won: gf > ga, gamesFor: gf, gamesAgainst: ga,
            });
          });
        }
      }
    }
  }
  return out;
}

function aggregate(results) {
  const map = new Map();
  for (const r of results) {
    if (!r.memberId) continue;
    const row = map.get(r.memberId) || { memberId: r.memberId, games: 0, wins: 0, losses: 0, winRate: 0, gamesFor: 0, gamesAgainst: 0 };
    row.games++; r.won ? row.wins++ : row.losses++;
    row.gamesFor += r.gamesFor; row.gamesAgainst += r.gamesAgainst;
    map.set(r.memberId, row);
  }
  for (const row of map.values()) row.winRate = row.games ? row.wins / row.games : 0;
  return [...map.values()];
}

export function weeklyStats(session) { return aggregate(playerResults([session])); }
export function cumulativeStats(sessions, range = {}) {
  return aggregate(playerResults(sessions.filter((s) => inRange(s.date, range))));
}
export { inRange };

// 승률 → 경기 수 → 이름 순서로 놓고 순위를 붙인다(승률과 경기 수가 같으면 같은 순위)
export function rankStats(rows, nameOf) {
  const sorted = [...rows].sort((a, b) => b.winRate - a.winRate || b.games - a.games || nameOf(a.memberId).localeCompare(nameOf(b.memberId), 'ko'));
  let rank = 1;
  return sorted.map((r, i) => {
    if (i && (sorted[i - 1].winRate !== r.winRate || sorted[i - 1].games !== r.games)) rank = i + 1;
    return { ...r, rank };
  });
}
