import { test, eq, ok } from './harness.js';
import { openStore, SCHEMA_VERSION, migrate } from '../js/store.js';
import { hashPin, isValidPin } from '../js/core/pin.js';
import { sess, M } from './fixtures.js';

const S1 = sess('2026-12-19', [M(['m1','m2'], ['m3','m4'], 6, 4)]);
const mem = { id: 'm1', name: '김민수', gender: 'M', phone: '', manualRank: null, active: true };
const fresh = () => new Promise((res) => { const r = indexedDB.deleteDatabase('tenia-test'); r.onsuccess = r.onerror = r.onblocked = () => res(); });

test('store persists session across reopen', async () => { await fresh(); let s = await openStore('tenia-test'); await s.putSession(S1); s.close(); s = await openStore('tenia-test'); eq((await s.getSessions())[0], S1); s.close(); });
test('회원 저장·수정', async () => { const s = await openStore('tenia-test'); await s.putMember(mem); await s.putMember({ ...mem, name: '김민수2' }); eq((await s.getMembers()).map(m => m.name), ['김민수2']); s.close(); });
test('설정 저장', async () => { const s = await openStore('tenia-test'); await s.setSetting('pinHash', 'x'); eq(await s.getSetting('pinHash'), 'x'); eq(await s.getSetting('none'), undefined); s.close(); });
test('세션 삭제', async () => { const s = await openStore('tenia-test'); await s.putSession({ ...S1, id: 'tmp' }); await s.deleteSession('tmp'); ok(!(await s.getSessions()).some(x => x.id === 'tmp')); s.close(); });
test('백업 왕복', async () => { const s = await openStore('tenia-test'); const j = await s.exportBackup(); await s.importBackup(j); const strip = (x) => { const o = JSON.parse(x); delete o.exportedAt; return o; }; eq(strip(await s.exportBackup()), strip(j)); s.close(); });
test('백업에 스키마 버전과 데이터 포함', async () => { const s = await openStore('tenia-test'); const b = JSON.parse(await s.exportBackup()); eq(b.schemaVersion, SCHEMA_VERSION); eq(b.members.length, 1); eq(b.sessions.length, 1); s.close(); });
test('잘못된 백업은 거부하고 기존 데이터 유지', async () => { const s = await openStore('tenia-test'); let threw = false; try { await s.importBackup('{"x":1}'); } catch { threw = true; } ok(threw); eq((await s.getSessions()).length, 1); s.close(); });
test('깨진 JSON도 거부', async () => { const s = await openStore('tenia-test'); let threw = false; try { await s.importBackup('{oops'); } catch { threw = true; } ok(threw); s.close(); });
test('불러오기는 전부 덮어씀', async () => { const s = await openStore('tenia-test'); await s.importBackup(JSON.stringify({ schemaVersion: 1, members: [], sessions: [], settings: {} })); eq((await s.getMembers()).length, 0); s.close(); });
test('migrate v1 그대로', () => eq(migrate({ a: 1 }, 1), { a: 1 }));
test('암호 해시는 원문이 아님', async () => { const h = await hashPin('1234'); ok(h !== '1234' && h.length === 64); eq(h, await hashPin('1234')); ok(h !== await hashPin('1235')); });
test('4자리 숫자만 허용', () => { ok(isValidPin('0420')); ok(!isValidPin('123')); ok(!isValidPin('12a4')); ok(!isValidPin('12345')); });
