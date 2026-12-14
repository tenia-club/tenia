// 4자리 암호: 원문 대신 SHA-256 해시만 저장한다
export const isValidPin = (pin) => /^\d{4}$/.test(String(pin));
export async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tenia:' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
