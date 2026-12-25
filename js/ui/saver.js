// 악어 화면: 앱을 처음 열 때(태블릿·핸드폰은 누를 때까지), 태블릿·핸드폰을 한동안 안 만지면 다시 나온다
import { load, render, wiped } from './walk.js';

export const START_MS = 3000;
export const IDLE_MS = 90 * 1000;

// 태블릿: 손으로 만지는 기기이면서 짧은 쪽이 600 이상(핸드폰과 PC는 제외)
export const isTablet = (coarse, w, h) => !!coarse && Math.min(w, h) >= 600;

// 앱을 열 때: 태블릿과 핸드폰은 누를 때까지 계속, PC는 잠깐만
export const startPlan = (touch) => (touch ? { ms: 0, hint: '화면을 누르면 시작해요' } : { ms: START_MS });

// 안 만진 시간이 찼고, 이름·점수를 넣는 중이 아닐 때만
export const shouldRest = ({ idle, limit = IDLE_MS, sheet, pad, typing, hidden }) => idle >= limit && !sheet && !pad && !typing && !hidden;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let ready = null, stop = null;

// 화면을 덮고 악어를 걷게 한다. 누르면 닫히고, 그 누름은 아래 버튼에 닿지 않는다
export function showSaver(box, { ms = 0, hint = '', onClose } = {}) {
  if (stop) return;
  const cv = box.querySelector('canvas'), g = cv.getContext('2d');
  box.querySelector('p').textContent = hint;
  box.classList.remove('off');
  let raf = 0, timer = 0, from = 0, closed = false;
  const ratio = () => Math.min(2, devicePixelRatio || 1);
  const size = () => { const r = ratio(); cv.width = innerWidth * r; cv.height = innerHeight * r; g.setTransform(r, 0, 0, r, 0, 0); if (from && still()) render(g, 0, innerWidth, innerHeight); };
  const close = () => {
    if (closed) return;
    closed = true; stop = null;
    cancelAnimationFrame(raf); clearTimeout(timer);
    removeEventListener('resize', size); removeEventListener('keydown', close); cv.removeEventListener('contextrestored', again);
    box.removeEventListener('click', close);
    box.classList.add('off');
    onClose?.();
  };
  stop = close;
  box.addEventListener('click', close); addEventListener('keydown', close); addEventListener('resize', size);
  const loop = (t) => {
    // 핸드폰이 그림 기억을 비웠으면 조각 그림과 배율을 다시 준비한다(안 하면 절반 크기로 그려지고 자국이 남는다)
    if (wiped()) { ready = null; prepare(); return; }
    if (Math.abs(g.getTransform().a - ratio()) > 0.01 && !g.isContextLost?.()) size();
    from ||= t; render(g, still() ? 0 : (t - from) / 1000, innerWidth, innerHeight); if (!still()) raf = requestAnimationFrame(loop);
  };
  const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
  const prepare = () => (ready ||= load()).then(() => { if (!closed) { size(); again(); } }).catch((e) => { console.warn('saver', e); ready = null; close(); });
  cv.addEventListener('contextrestored', again);
  if (ms) timer = setTimeout(close, ms);
  prepare();
}

// 태블릿은 앱이 열려 있는 동안 화면이 저절로 꺼지지 않게 한다(안 되는 기기에서는 그냥 넘어간다)
function keepAwake() {
  let lock = null;
  const ask = async () => { if (document.hidden || (lock && !lock.released)) return; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* 배터리 부족 등 */ } };
  ask();
  document.addEventListener('visibilitychange', ask);
  addEventListener('click', ask);
}

export function setupSaver() {
  const box = document.getElementById('saver');
  if (!box) return;
  let last = Date.now();
  const touch = () => { last = Date.now(); };
  const coarse = matchMedia('(pointer: coarse)').matches;
  showSaver(box, { ...startPlan(coarse), onClose: touch });
  if (!coarse) return;
  if (isTablet(coarse, screen.width, screen.height)) keepAwake(); // 핸드폰은 배터리를 아끼려고 저절로 꺼지게 둔다
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll']) addEventListener(ev, touch, { capture: true, passive: true });
  document.addEventListener('visibilitychange', touch);
  setInterval(() => {
    const el = document.activeElement;
    if (!stop && shouldRest({ idle: Date.now() - last, sheet: document.getElementById('overlay-root').childElementCount > 0, pad: !!document.querySelector('.score-pad'), typing: !!el?.matches('input, textarea, select'), hidden: document.hidden }))
      showSaver(box, { hint: '화면을 누르면 돌아가요', onClose: touch });
  }, 1000);
}
