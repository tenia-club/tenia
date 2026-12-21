// 자동순위(누적 승률) + 수기순위 → 최종 순위, 최종 순위 → 등급
export const MIN_GAMES_FOR_RANK = 3;

const cmpAuto = (x, y) =>
  y.winRate - x.winRate ||
  (y.gamesFor - y.gamesAgainst) / y.games - (x.gamesFor - x.gamesAgainst) / x.games ||
  y.gamesFor - x.gamesFor;

export function rankMembers(members, rows) {
  const byId = new Map(rows.map((r) => [r.memberId, r]));
  const list = members.filter((m) => m.active !== false).map((m) => {
    const row = byId.get(m.id) || { memberId: m.id, games: 0, wins: 0, losses: 0, winRate: 0, gamesFor: 0, gamesAgainst: 0 };
    return { memberId: m.id, name: m.name, autoRank: null, manualRank: m.manualRank ?? null, finalRank: null, insufficient: row.games < MIN_GAMES_FOR_RANK, row };
  });

  const ranked = list.filter((x) => !x.insufficient).sort((a, b) => cmpAuto(a.row, b.row));
  ranked.forEach((x, i) => {
    x.autoRank = i > 0 && cmpAuto(ranked[i - 1].row, x.row) === 0 ? ranked[i - 1].autoRank : i + 1;
  });

  const key = (x) => x.manualRank ?? x.autoRank;
  const withKey = list.filter((x) => key(x) != null).sort((a, b) =>
    key(a) - key(b) || (b.manualRank != null) - (a.manualRank != null) || (a.autoRank ?? 1e9) - (b.autoRank ?? 1e9));
  withKey.forEach((x, i) => { x.finalRank = i + 1; });
  const rest = list.filter((x) => key(x) == null).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
  return [...withKey, ...rest].map(({ name, ...x }) => x);
}

// 등급: 기본은 자동(순위 위에서부터 1/3씩 A·B·C), 회원에 수기 등급(manualGrade)이 있으면 그것을 우선
export function gradesFromRanking(ranked, members = []) {
  const grades = {};
  const withRank = ranked.filter((x) => x.finalRank != null);
  const third = Math.ceil(withRank.length / 3);
  withRank.forEach((x, i) => { grades[x.memberId] = i < third ? 'A' : i < third * 2 ? 'B' : 'C'; });
  ranked.filter((x) => x.finalRank == null).forEach((x) => { grades[x.memberId] = 'B'; });
  for (const m of members) if (m.manualGrade && grades[m.id]) grades[m.id] = m.manualGrade;
  return grades;
}
