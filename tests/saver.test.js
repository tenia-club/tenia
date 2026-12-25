import { test, eq, ok } from './harness.js';
import { isTablet, shouldRest, showSaver, startPlan, IDLE_MS } from '../js/ui/saver.js';

test('화면 안 꺼지게 하기: 태블릿만(핸드폰·PC 제외, 눕혀도 같음)', () => {
  ok(isTablet(true, 1280, 800)); ok(isTablet(true, 800, 1280)); ok(isTablet(true, 962, 601)); ok(!isTablet(true, 384, 854)); ok(!isTablet(true, 915, 412)); ok(!isTablet(false, 1920, 1080));
});
test('악어 화면: 1분 30초 동안 안 만졌고 넣는 중이 아닐 때만', () => {
  eq(IDLE_MS, 90000); ok(shouldRest({ idle: IDLE_MS })); ok(!shouldRest({ idle: IDLE_MS - 1 }));
  for (const k of ['sheet', 'pad', 'typing', 'hidden']) ok(!shouldRest({ idle: IDLE_MS * 2, [k]: true }), k);
});
test('악어 화면: 누르면 닫히고 아래 버튼은 눌리지 않으며 다시 열 수 있음', () => {
  const box = document.createElement('div'); box.className = 'off'; box.innerHTML = '<canvas></canvas><p></p>'; let below = 0, closed = 0;
  const wrap = document.createElement('div'); const btn = document.createElement('button'); btn.onclick = () => below++; wrap.append(btn, box); document.body.append(wrap);
  for (let i = 1; i <= 2; i++) { showSaver(box, { hint: '화면을 누르면 돌아가요', onClose: () => closed++ }); ok(!box.classList.contains('off')); box.click(); ok(box.classList.contains('off')); eq(closed, i); }
  box.click(); eq(closed, 2); eq(below, 0); wrap.remove();
});
test('악어 화면: 앱을 열 때 태블릿·핸드폰은 누를 때까지, PC는 3초', () => { eq(startPlan(true).ms, 0); ok(startPlan(true).hint); eq(startPlan(false).ms, 3000); });
test('악어 화면: 기기가 그림 기억을 비워도 다시 준비해 제 크기로 그림', async () => {
  const box = document.createElement('div'); box.innerHTML = '<canvas></canvas><p></p>'; document.body.append(box);
  const all = new Set(), proto = HTMLCanvasElement.prototype, orig = proto.getContext, dpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  proto.getContext = function (...a) { const g = orig.apply(this, a); all.add(g); return g; };
  Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), cv = box.querySelector('canvas');
  // 오른쪽 아래 끝까지 칠해졌는지, 위쪽에 글자(검은 점)가 있는지
  const look = () => { const g = orig.call(cv, '2d'), w = cv.width, h = cv.height, p = g.getImageData(0, 0, w, h >> 2).data; let ink = 0; for (let k = 0; k < p.length; k += 4) if (p[k + 3] > 200 && p[k] + p[k + 1] + p[k + 2] < 60) ink++; return { full: g.getImageData(w - 2, h - 2, 1, 1).data[3] === 255, ink: ink > 500 }; };
  try {
    showSaver(box); await wait(800); eq(look(), { full: true, ink: true }, '처음');
    all.forEach((g) => g.reset()); await wait(800); eq(look(), { full: true, ink: true }, '비운 뒤');
    box.click(); all.forEach((g) => g.reset()); showSaver(box); await wait(800); eq(look(), { full: true, ink: true }, '닫힌 동안 비운 뒤');
  } finally { box.click(); proto.getContext = orig; if (dpr) Object.defineProperty(window, 'devicePixelRatio', dpr); else delete window.devicePixelRatio; box.remove(); }
});
