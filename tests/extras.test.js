import { test, eq } from './harness.js';
import { nameParts, isFemale, guestRoster } from '../js/core/roster.js';
import { applyExclusions, carryExclusions, toggleExclusion } from '../js/core/session-ops.js';

test('회원 남자: 꼬리표 없음', () => eq(nameParts('강다은', { guest: false, female: false }), { base: '강다은', tags: [] }));
test('회원 여자: W', () => eq(nameParts('강다은', { guest: false, female: true }), { base: '강다은', tags: ['W'] }));
test('게스트: 끝 G를 떼어 작은 G로', () => eq(nameParts('김민수G', { guest: true, female: false }), { base: '김민수', tags: ['G'] }));
test('여자 게스트: G와 W', () => eq(nameParts('이수진G', { guest: true, female: true }), { base: '이수진', tags: ['G', 'W'] }));
test('isFemale: 회원 성별 F', () => eq([isFemale({ memberId: 'm1' }, { gender: 'F' }), isFemale({ memberId: 'm1' }, { gender: 'M' }), isFemale({ memberId: 'm1' }, {})], [true, false, false]));
test('isFemale: 게스트 guestGender', () => eq([isFemale({ memberId: null, guestGender: 'F' }, null), isFemale({ memberId: null }, null)], [true, false]));
test('게스트 명단에 최근 성별', () => eq(guestRoster([{ date: '2026-12-05', attendees: [{ memberId: null, guestName: '이수진G', guestGrade: 'B', guestGender: 'F' }] }])[0].gender, 'F'));

const P = () => [{ pid: 'p1', avail: [true, true, true] }, { pid: 'p2', avail: [true, false, true] }];
test('자동제외: 그 라운드만 못 나옴', () => eq(applyExclusions(P(), [{ excluded: [] }, { excluded: ['p1'] }, {}]).map((p) => p.avail), [[true, false, true], [true, false, true]]));
test('자동제외: 원본 players는 그대로', () => { const ps = P(); applyExclusions(ps, [{ excluded: ['p1'] }]); eq(ps[0].avail, [true, true, true]); });
test('자동제외 옮기기: 같은 시각끼리', () => eq(carryExclusions([{ time: '13:00', excluded: ['p1'] }, { time: '13:30' }], [{ time: '13:00' }, { time: '13:30' }]).map((r) => r.excluded || []), [['p1'], []]));
test('자동제외 켜고 끄기', () => { const r = { excluded: ['p1'] }; toggleExclusion(r, 'p2'); eq(r.excluded, ['p1', 'p2']); toggleExclusion(r, 'p1'); eq(r.excluded, ['p2']); });
test('자동제외 켜기: excluded 없을 때', () => { const r = {}; toggleExclusion(r, 'p2'); eq(r.excluded, ['p2']); });

import { orientTeams } from '../js/core/session-ops.js';
test('청백 방향: 백이 왼쪽이면 이름과 점수를 함께 바꿈', () => {
  const s = { mode: 'team', attendees: [{ pid: 'a', team: 'white' }, { pid: 'b', team: 'white' }, { pid: 'c', team: 'blue' }, { pid: 'd', team: 'blue' }],
    rounds: [{ matches: [{ a: ['a', 'b'], b: ['c', 'd'], score: { a: 6, b: 2 } }, { a: ['c', 'd'], b: ['a', 'b'], score: null }] }] };
  orientTeams(s);
  eq(s.rounds[0].matches.map((m) => [m.a, m.b, m.score]), [[['c', 'd'], ['a', 'b'], { a: 2, b: 6 }], [['c', 'd'], ['a', 'b'], null]]);
});
test('청백 방향: 일반 방식은 그대로', () => { const s = { mode: 'rotation', attendees: [{ pid: 'a', team: 'white' }, { pid: 'c', team: 'blue' }], rounds: [{ matches: [{ a: ['a', null], b: ['c', null], score: null }] }] }; orientTeams(s); eq(s.rounds[0].matches[0].a, ['a', null]); });
test('청백 방향: 빈자리 있어도 한쪽 사람으로 판단', () => { const s = { mode: 'team', attendees: [{ pid: 'a', team: 'white' }, { pid: 'c', team: 'blue' }], rounds: [{ matches: [{ a: [null, 'a'], b: ['c', null], score: null }] }] }; orientTeams(s); eq(s.rounds[0].matches[0].a, ['c', null]); });
