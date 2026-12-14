// 회원 상태와 게스트 명단
export const STATUS_LABEL = { regular: '정회원', paused: '휴회회원', left: '탈퇴' };

// active=false(예전 탈퇴 처리)는 탈퇴로 본다
export function memberStatus(m) {
  if (m.active === false) return 'left';
  return m.status === 'paused' ? 'paused' : 'regular';
}

// 모임 참가자에 들어간 게스트를 이름별로 모아 방문 횟수를 센다
export function guestRoster(sessions) {
  const map = new Map();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const seen = new Set();
    for (const a of s.attendees || []) {
      if (a.memberId || !a.guestName || seen.has(a.guestName)) continue;
      seen.add(a.guestName);
      const g = map.get(a.guestName) || { name: a.guestName, visits: 0, lastDate: null, grade: 'B' };
      g.visits++; g.lastDate = s.date; g.grade = a.guestGrade || g.grade;
      map.set(a.guestName, g);
    }
  }
  return [...map.values()].sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'ko'));
}
