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
  { id: 'eye', label: '눈', box: [208, 238, 262, 288] },
  { id: 'nose', label: '코', box: [82, 262, 138, 316] },
  { id: 'hand', label: '손', box: [268, 432, 318, 482] },
  { id: 'handle', label: '라켓 손잡이', box: [318, 436, 398, 478] },
  { id: 'teeth', label: '이빨', box: [135, 288, 215, 334] },
  { id: 'spikes', label: '등 가시', box: [270, 262, 318, 345] },
  { id: 'scarf', label: '목도리', box: [300, 292, 412, 362] },
  { id: 'racket', label: '라켓', box: [122, 362, 268, 484] },
  { id: 'belly', label: '배', box: [226, 340, 304, 432] },
  { id: 'foot1', label: '앞발', box: [92, 468, 182, 528] },
  { id: 'foot2', label: '뒷발', box: [212, 522, 298, 590] },
  { id: 'tail', label: '꼬리', box: [318, 478, 482, 548] },
  { id: 'T', label: 'T', box: [58, 72, 140, 178] },
  { id: 'E', label: 'E', box: [140, 58, 210, 162] },
  { id: 'N', label: 'N', box: [210, 52, 292, 152] },
  { id: 'I', label: 'I', box: [292, 62, 336, 162] },
  { id: 'A', label: 'A', box: [336, 72, 444, 194] },
  { id: 'club', label: 'CLUB', box: [162, 166, 306, 218] },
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
