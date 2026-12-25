import { test, eq } from './harness.js';
import { openKakao } from '../js/ui/tab-members.js';

test('명단의 카톡: 이름을 복사한 다음 카톡을 엶', async () => {
  const log = [];
  await openKakao('가온', { copy: async (t) => { log.push(t); }, go: (u) => log.push(u) });
  eq(log, ['가온', 'kakaotalk://launch']);
});
test('명단의 카톡: 복사가 안 돼도 카톡은 엶', async () => {
  const log = [];
  await openKakao('가온', { copy: async () => { throw new Error('막힘'); }, go: (u) => log.push(u) });
  eq(log, ['kakaotalk://launch']);
});
