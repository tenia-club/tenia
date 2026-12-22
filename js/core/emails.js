// 공유 이메일 목록 (기기 설정 shareEmails에 저장)
export const isEmail = (s) => /^[^\s@,?&]+@[^\s@,?&]+\.[^\s@,?&]+$/.test(s || '');

// 저장된 목록. 예전에 한 칸으로 쓰던 주소(shareEmail)가 있으면 이어받는다
export const emailList = (saved, old) => (Array.isArray(saved) ? saved : isEmail(old) ? [old] : []);

// 대소문자만 다른 주소는 같은 주소로 본다
export function addEmail(list, email) {
  const v = email.trim();
  return !isEmail(v) || list.some((x) => x.toLowerCase() === v.toLowerCase()) ? list : [...list, v];
}

export function mailtoUrl(emails, subject, body) {
  const to = emails.map((x) => encodeURIComponent(x).replace('%40', '@')).join(',');
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
