import { test, eq } from './harness.js';
import { guestRoster, memberStatus, STATUS_LABEL } from '../js/core/roster.js';

const g = (pid, name, grade = 'B') => ({ pid, memberId: null, guestName: name, guestGrade: grade, arrive: null, leave: null });
const S = (date, attendees) => ({ id: 's_' + date, date, attendees, rounds: [] });
const sessions = [
  S('2026-12-05', [g('g1', '김민수G', 'C'), { pid: 'm1', memberId: 'm1' }]),
  S('2026-12-12', [g('g2', '김민수G', 'A'), g('g3', '박지훈G')]),
  S('2026-12-19', [g('g4', '김민수G', 'B')]),
];

test('게스트 방문 횟수는 이름별 모임 수', () => eq(guestRoster(sessions).map((x) => [x.name, x.visits]), [['김민수G', 3], ['박지훈G', 1]]));
test('게스트 마지막 방문일과 최근 실력', () => { const k = guestRoster(sessions)[0]; eq([k.lastDate, k.grade], ['2026-12-19', 'B']); });
test('세션 순서가 섞여 있어도 최근 실력', () => eq(guestRoster([sessions[2], sessions[0]])[0].grade, 'B'));
test('게스트 없으면 빈 목록', () => eq(guestRoster([S('2026-12-05', [{ pid: 'm1', memberId: 'm1' }])]), []));
test('방문 수 같으면 이름순', () => eq(guestRoster([S('2026-12-05', [g('a', '하나G'), g('b', '가나G')])]).map((x) => x.name), ['가나G', '하나G']));

test('상태: 기본은 정회원', () => eq(memberStatus({ id: 'm1', active: true }), 'regular'));
test('상태: 휴회', () => eq(memberStatus({ id: 'm1', active: true, status: 'paused' }), 'paused'));
test('상태: 예전 탈퇴(active=false)는 탈퇴', () => eq(memberStatus({ id: 'm1', active: false }), 'left'));
test('상태 이름', () => eq([STATUS_LABEL.regular, STATUS_LABEL.paused, STATUS_LABEL.left], ['정회원', '휴회회원', '탈퇴']));
test('불참한 게스트는 방문으로 안 셈', () => eq(guestRoster([S('2026-12-05', [{ ...g('g1', '김민수G'), absent: true }])]), []));
