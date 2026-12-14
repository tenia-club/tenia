// 시각 계산: 'HH:MM' 문자열 기준
export const MAX_ROUNDS = 24;
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function roundTimes(start, end, slotMin) {
  const out = [];
  for (let m = toMin(start); m + slotMin <= toMin(end) && out.length < MAX_ROUNDS; m += slotMin) out.push(toHHMM(m));
  return out;
}

export function availableRounds(att, times) {
  return times.map((t) => (!att.arrive || toMin(att.arrive) <= toMin(t)) && (!att.leave || toMin(att.leave) > toMin(t)));
}

const pad = (n) => String(n).padStart(2, '0');
export function nextSaturday(today) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function currentRoundIndex(times, now, slotMin) {
  if (!times.length) return -1;
  const n = now.getHours() * 60 + now.getMinutes();
  if (n < toMin(times[0])) return -1;
  for (let i = 0; i < times.length; i++) if (n < toMin(times[i]) + slotMin) return i;
  return times.length;
}

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
