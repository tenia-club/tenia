const tests = [];
export function test(name, fn) { tests.push({ name, fn }); }
export function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error((msg ? msg + ': ' : '') + `expected ${e}, got ${a}`);
}
export function ok(cond, msg) { if (!cond) throw new Error(msg || 'expected truthy'); }
export async function run() {
  const out = document.getElementById('results');
  let pass = 0, fail = 0; const lines = [];
  for (const t of tests) {
    try { await t.fn(); pass++; lines.push(`<li class="p">✔ ${t.name}</li>`); }
    catch (e) { fail++; lines.push(`<li class="f">✘ ${t.name} — ${String(e && e.message || e)}</li>`); }
  }
  document.getElementById('summary').textContent = `통과 ${pass} · 실패 ${fail}`;
  out.innerHTML = lines.join('');
  document.body.dataset.done = '1';
}
