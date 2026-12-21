import { test, eq } from './harness.js';
import { rowsToMembers, parseDelimited, normalizePhone, normalizeYear, readXlsx, mergeMembers } from '../js/core/import.js';
import { rankMembers } from '../js/core/ranking.js';

test('불러오기: 제목 줄이 있는 표', () => eq(rowsToMembers([['이름', '출생연도', '휴대폰'], ['김민수', '1975', '010-1234-5678']]),
  [{ name: '김민수', phone: '010-1234-5678', birthYear: 1975 }]));
test('불러오기: 제목 없으면 내용 모양으로 열을 찾음', () => eq(rowsToMembers([['01011112222', '이지은', '88'], ['010-3333-4444', '박서준', '1990']]),
  [{ name: '이지은', phone: '010-1111-2222', birthYear: 1988 }, { name: '박서준', phone: '010-3333-4444', birthYear: 1990 }]));
test('불러오기: 이름만 한 줄씩', () => eq(rowsToMembers(parseDelimited('김민수\n이지은\n\n')).map((x) => x.name), ['김민수', '이지은']));
test('불러오기: 구글 시트에서 복사한 표(탭)', () => eq(rowsToMembers(parseDelimited('이름\t연락처\n김민수\t010-1234-5678\n')), [{ name: '김민수', phone: '010-1234-5678', birthYear: null }]));
test('불러오기: CSV 따옴표', () => eq(parseDelimited('이름,메모\n"김, 민수","a""b"'), [['이름', '메모'], ['김, 민수', 'a"b']]));
test('불러오기: 같은 이름 두 번이면 한 번만', () => eq(rowsToMembers([['이름'], ['김민수'], ['김민수']]).length, 1));
test('전화번호: 엑셀이 앞 0을 뺀 숫자', () => eq(normalizePhone('1012345678'), '010-1234-5678'));
test('출생연도: 여러 모양', () => eq(['1975', '75', '1975-03-02', '750302', '05', '없음'].map((v) => normalizeYear(v, 2026)), [1975, 1975, 1975, 1975, 2005, null]));
test('엑셀 .xlsx 파일 읽기', async () => {
  const buf = await (await fetch('./fixtures/members.xlsx')).arrayBuffer();
  eq(rowsToMembers(await readXlsx(buf)), [
    { name: '김민수', phone: '010-1234-5678', birthYear: 1975 },
    { name: '이지은', phone: '010-2222-3333', birthYear: 1988 },
    { name: '박서준', phone: '', birthYear: 1990 }]);
});
test('합치기: 새 이름은 추가, 있는 이름은 연락처·출생연도만', () => {
  let n = 0;
  const { added, updated } = mergeMembers([{ id: 'm1', name: '김민수', phone: '', manualRank: 2 }, { id: 'm2', name: '이지은', phone: '010-1', birthYear: 1988 }],
    [{ name: '김민수', phone: '010-1234-5678', birthYear: 1975 }, { name: '이지은', phone: '', birthYear: 1988 }, { name: '박서준', phone: '', birthYear: null }], () => 'n' + ++n);
  eq([added.map((x) => [x.id, x.name]), updated.map((x) => [x.id, x.phone, x.birthYear, x.manualRank])], [[['n1', '박서준']], [['m1', '010-1234-5678', 1975, 2]]]);
});

test('순위: 수기순위가 자동순위보다 우선', () => {
  const row = (id, w, l) => ({ memberId: id, games: w + l, wins: w, losses: l, winRate: w / (w + l), gamesFor: w * 6, gamesAgainst: l * 6 });
  const r = rankMembers([{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다', manualRank: 1 }], [row('a', 5, 0), row('b', 3, 2), row('c', 0, 5)]);
  eq(r.map((x) => [x.memberId, x.finalRank]), [['c', 1], ['a', 2], ['b', 3]]);
});

import { logoZoneAt, isValidLogoPin, hashLogoPin, hashPin, LOGO_ZONES } from '../js/core/pin.js';
const at = (x, y) => logoZoneAt(x / 492, y / 610);
test('로고 암호: 부위 찾기', () => eq([at(110, 285), at(235, 262), at(380, 325), at(190, 420), at(255, 560), at(400, 515), at(100, 120), at(230, 195), at(20, 20), at(290, 400)], ['face', 'face', 'scarf', 'racket', 'rightLeg', 'tail', 'tenia', 'club', null, null]));
test('로고 암호: 부위 id는 서로 다름', () => eq(new Set(LOGO_ZONES.map((z) => z.id)).size, LOGO_ZONES.length));
test('로고 암호: 4곳이어야 함', () => eq([isValidLogoPin(['face', 'racket', 'tail', 'tenia']), isValidLogoPin(['face', 'racket']), isValidLogoPin(['x', 'face', 'tail', 'tenia'])], [true, false, false]));
test('로고 암호: 순서가 다르면 다른 암호, 숫자 암호와도 다름', async () => {
  const a = await hashLogoPin(['face', 'racket', 'tail', 'tenia']), b = await hashLogoPin(['racket', 'face', 'tail', 'tenia']);
  eq([a === b, a === (await hashPin('1234')), a === (await hashLogoPin(['face', 'racket', 'tail', 'tenia']))], [false, false, true]);
});
test('구분 칸(제목 없음)·YY.MM.DD 생년월일 읽기', () => {
  const rows = [['인원', '', '성명', '생년월일', '연락처'], ['1', '회장', '가나다', '77.06.24 양력', '010-1111-2222'], ['2', '정회원', '라마바', '02.03.30 양력', '010.3333-4444'], ['1', '휴회', '사아자', '72.12.17 양력', '010-5555-6666']];
  const l = rowsToMembers(rows);
  eq(l.map((x) => x.birthYear).join(), '1977,2002,1972');
  eq(l.map((x) => x.status).join(), 'regular,regular,paused');
  eq(l[1].phone, '010-3333-4444');
  const { added } = mergeMembers([], l, () => 'id');
  eq(added[2].status, 'paused'); eq(added[2].active, true);
});
