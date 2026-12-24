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
