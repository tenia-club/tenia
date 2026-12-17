// 4자리 암호: 원문 대신 SHA-256 해시만 저장한다
export const isValidPin = (pin) => /^\d{4}$/.test(String(pin));
export async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tenia:' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// 로고 암호: 로고(icons/logo.jpg, 492×610)의 부위 4곳을 순서대로 누른다
// 좌표는 그림 크기 기준 px [왼쪽, 위, 오른쪽, 아래]. 겹치면 앞에 적힌 부위가 먼저(작은 부위를 앞에)
export const LOGO_SIZE = { w: 492, h: 610 };
export const LOGO_ZONES = [
  { id: 'club', label: '클럽', box: [160, 164, 308, 222] },
  { id: 'face', label: '얼굴', box: [78, 230, 272, 338] },
  { id: 'scarf', label: '배경쪽 목도리', box: [300, 286, 418, 364] },
  { id: 'racket', label: '라켓헤드', box: [118, 360, 272, 488] },
  { id: 'rightLeg', label: '오른쪽다리', box: [204, 488, 306, 594] },
  { id: 'tail', label: '꼬리', box: [318, 476, 488, 552] },
  { id: 'tenia', label: '테니아', box: [54, 48, 446, 196] },
];

// 그림 위 비율 위치(0~1) → 부위 id, 부위 밖이면 null
export function logoZoneAt(fx, fy) {
  const x = fx * LOGO_SIZE.w, y = fy * LOGO_SIZE.h;
  return LOGO_ZONES.find(({ box: [l, t, r, b] }) => x >= l && x <= r && y >= t && y <= b)?.id ?? null;
}

export const LOGO_PIN_LENGTH = 4;
export const isValidLogoPin = (seq) => Array.isArray(seq) && seq.length === LOGO_PIN_LENGTH && seq.every((z) => LOGO_ZONES.some((x) => x.id === z));
// 숫자 암호와 섞이지 않도록 앞에 logo: 를 붙여 해시
export const hashLogoPin = (seq) => hashPin('logo:' + seq.join('-'));
