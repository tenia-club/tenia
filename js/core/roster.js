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
      if (a.memberId || !a.guestName || a.absent || seen.has(a.guestName)) continue;
      seen.add(a.guestName);
      const g = map.get(a.guestName) || { name: a.guestName, visits: 0, lastDate: null, grade: 'B', gender: 'M' };
      g.visits++; g.lastDate = s.date; g.grade = a.guestGrade || g.grade; g.gender = a.guestGender || g.gender;
      map.set(a.guestName, g);
    }
  }
  return [...map.values()].sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'ko'));
}
// 화면용 이름: 게스트 G와 여자 W는 작은 꼬리표로 따로 보여 준다
export function nameParts(name, { guest, female }) {
  const tags = [];
  let base = name;
  if (guest) { if (base.endsWith('G')) base = base.slice(0, -1); tags.push('G'); }
  if (female) tags.push('W');
  return { base, tags };
}

export function isFemale(attendee, member) {
  return attendee?.memberId ? member?.gender === 'F' : attendee?.guestGender === 'F';
}

// 모임에 참가했거나 선납한 적이 있는 회원. 지우면 지난 대진과 파트너 기록이 깨지므로 삭제하지 않는다
export const hasRecord = (m, sessions) => !!m.prepay?.length || sessions.some((s) => s.attendees.some((a) => a.memberId === m.id));
