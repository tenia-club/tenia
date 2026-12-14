// 테스트용 세션 생성 도우미
export function sess(date, matches, attendees) {
  const pids = new Set(); matches.forEach(m => [...m.a, ...m.b].forEach(p => pids.add(p)));
  return {
    id: 's_' + date + '_' + Math.random().toString(36).slice(2, 6), date, courts: 3, start: '13:00', end: '16:00', slotMin: 30, mixed: false,
    attendees: attendees || [...pids].map(p => p.startsWith('g')
      ? { pid: p, memberId: null, guestName: '게스트', guestGrade: 'B', guestGender: 'M', arrive: null, leave: null }
      : { pid: p, memberId: p, arrive: null, leave: null }),
    grades: {},
    rounds: matches.map((m, i) => ({ index: i, time: '13:00', locked: false, matches: [{ court: 1, a: m.a, b: m.b, score: m.score ?? null }], rest: [] })),
  };
}
export const M = (a, b, sa, sb) => ({ a, b, score: sa == null ? null : { a: sa, b: sb } });
