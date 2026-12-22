import { test, eq } from './harness.js';
import { isEmail, emailList, addEmail, mailtoUrl } from '../js/core/emails.js';
test('공유 이메일: 주소 모양 확인', () => eq(['a@b.com', 'a@b', 'a b@c.com', '', undefined].map(isEmail), [true, false, false, false, false]));
test('공유 이메일: 예전 한 칸 주소를 이어받음', () => eq(emailList(undefined, 'a@b.com'), ['a@b.com']));
test('공유 이메일: 목록을 모두 지웠으면 예전 주소가 되살아나지 않음', () => eq(emailList([], 'a@b.com'), []));
test('공유 이메일: 같은 주소·잘못된 주소는 더하지 않음', () => eq(addEmail(addEmail(addEmail(['a@b.com'], 'A@b.com'), 'x'), ' c@d.com '), ['a@b.com', 'c@d.com']));
test('공유 이메일: 여러 명에게 보내는 메일 주소', () => eq(mailtoUrl(['a@b.com', 'c+1@d.com'], '제목', 'x&y'), 'mailto:a@b.com,c%2B1@d.com?subject=%EC%A0%9C%EB%AA%A9&body=x%26y'));
