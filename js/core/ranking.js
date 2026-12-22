// 순위와 등급. 기준(basis)은 둘이고 서로 섞이지 않게 고른다
// 'manual' = 수기순위 먼저, 없는 사람은 자동순위 (일반·청백전 대진) / 'auto' = 경기 기록만 (순위 화면·레벨전)
export const MIN_GAMES_FOR_RANK = 3;

const cmpAuto = (x, y) =>
  y.winRate - x.winRate ||
  (y.gamesFor - y.gamesAgainst) / y.games - (x.gamesFor - x.gamesAgainst) / x.games ||
  y.gamesFor - x.gamesFor;

export const basisFor = (mode) => (mode === 'level' ? 'auto' : 'manual');

export function rankMembers(members, rows, basis = 'manual') {
  const byId = new Map(rows.map((r) => [r.memberId, r]));
  const list = members.filter((m) => m.active !== false).map((m) => {
    const row = byId.get(m.id) || { memberId: m.id, games: 0, wins: 0, losses: 0, winRate: 0, gamesFor: 0, gamesAgainst: 0 };
    return { memberId: m.id, name: m.name, autoRank: null, manualRank: m.manualRank ?? null, finalRank: null, insufficient: row.games < MIN_GAMES_FOR_RANK, row };
  });

  const ranked = list.filter((x) => !x.insufficient).sort((a, b) => cmpAuto(a.row, b.row));
  ranked.forEach((x, i) => {
    x.autoRank = i > 0 && cmpAuto(ranked[i - 1].row, x.row) === 0 ? ranked[i - 1].autoRank : i + 1;
  });

  const auto = basis === 'auto';
  const key = (x) => (auto ? x.autoRank : x.manualRank ?? x.autoRank);
  const withKey = list.filter((x) => key(x) != null).sort((a, b) =>
    key(a) - key(b) || (auto ? 0 : (b.manualRank != null) - (a.manualRank != null)) || (a.autoRank ?? 1e9) - (b.autoRank ?? 1e9));
  withKey.forEach((x, i) => { x.finalRank = i + 1; });
  // 기록이 부족한 사람: 수기순위가 있으면 그 순서로, 그다음 이름순(보이는 순서일 뿐 자동순위·등급에는 영향 없음)
  const rest = list.filter((x) => key(x) == null).sort((a, b) => (a.manualRank ?? 1e9) - (b.manualRank ?? 1e9) || String(a.name).localeCompare(String(b.name), 'ko'));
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
