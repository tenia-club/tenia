// 6게임 선취 단세트: 한 팀 6, 다른 팀 0–5
export const SCORE_RULE_MESSAGE = '6게임 선취 규칙에 맞지 않음';
export function validateScore(a, b) {
  const valid = (x) => Number.isInteger(x) && x >= 0 && x <= 6;
  if (valid(a) && valid(b) && (a === 6) !== (b === 6)) return { ok: true };
  return { ok: false, message: SCORE_RULE_MESSAGE };
}
