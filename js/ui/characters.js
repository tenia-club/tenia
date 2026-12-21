// 회원 캐릭터(만화풍 전신)와 파트너 궁합 장면 SVG
// 회원 id로 머리 모양·색·옷 색이 늘 같게 정해져요. 이름은 화면에만 쓰고 밖으로 보내지 않아요.

const OL = '#2e2229';
const o = (w = 3) => `stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const sh = (c, a) => { const n = parseInt(c.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, v + a)); return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0'); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let UID = 0;

function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const HAIR = ['#2a2233', '#1d1d2b', '#4a2c1e', '#6b3a22', '#a8702c', '#d39a45', '#5a3424', '#3b2a4a'];
const SKIN = ['#ffd2b8', '#ffe0cc', '#f6cfae', '#e6b28c', '#ffe8d8', '#f2c3a0'];
const EYE = ['#3a6ea5', '#7a4a2a', '#2f8a5c', '#4a3426', '#6a55c8', '#2b8ea6'];
const SHIRT = ['#2b8ea6', '#ffd84a', '#ff5a4f', '#9fd6e2', '#ffffff', '#7fd8a6', '#b9a7ff', '#ff8fab', '#ffb35a'];
const BOTTOM = ['#ffffff', '#2c3e66', '#2a2a33', '#2f5f6f', '#3b6fd8', '#1f4a5a'];
const BAND = ['#ffffff', '#e5484d', '#ffd84a', '#3b6fd8', '#7b61ff', '#2fbf8a', '#ff6b9a'];

export function charFor(member) {
  const h = hash(member?.id ?? member?.name ?? '?');
  const pick = (arr, k) => arr[Math.floor(h / k) % arr.length];
  const g = member?.gender === 'F' ? 'f' : 'm';
  const style = g === 'f' ? pick(['pony', 'braid', 'bob'], 1) : pick(['short', 'spiky', 'curly', 'short'], 1);
  const shirt = pick(SHIRT, 7);
  const band = pick(BAND, 53);
  const hw = Math.floor(h / 389) % 3; // 0: 머리띠, 1: 모자/바이저, 2: 머리띠
  return {
    name: member?.name ?? '', g, style, shirt, band,
    hair: pick(HAIR, 3), skin: pick(SKIN, 11), eye: pick(EYE, 17),
    bottom: g === 'f' && shirt === '#ffffff' ? '#3b6fd8' : pick(BOTTOM, 29),
    cap: g === 'm' && hw === 1 && style !== 'curly',
    visor: g === 'f' && hw === 1 ? (band === '#ffffff' ? '#ffd84a' : band) : null,
  };
}

const limb = (a, b, c, w, col) => { const d = `M${a[0]} ${a[1]}Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`; return `<path d="${d}" stroke="${OL}" stroke-width="${w + 6}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`; };
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function racket(x, y, rot, col) {
  const id = 'rk' + UID++;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
  <defs><clipPath id="${id}"><ellipse cx="0" cy="-80" rx="27" ry="36"/></clipPath></defs>
  <rect x="-6" y="-12" width="12" height="44" rx="5" fill="#2b2233" ${o(2)}/>
  <path d="M-5 -10L-13 -44M5 -10L13 -44" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M-5 -10L-13 -44M5 -10L13 -44" stroke="${col}" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="0" cy="-80" rx="32" ry="41" fill="none" stroke="${OL}" stroke-width="11"/>
  <ellipse cx="0" cy="-80" rx="32" ry="41" fill="none" stroke="${col}" stroke-width="6.5"/>
  <ellipse cx="0" cy="-80" rx="27" ry="36" fill="rgba(255,255,255,.3)"/>
  <g clip-path="url(#${id})" stroke="#e8e2d8" stroke-width="1.4">${[-24, -16, -8, 0, 8, 16, 24].map((v) => `<path d="M${v} -120v84"/>`).join('')}${[-110, -101, -92, -83, -74, -65, -56, -47].map((v) => `<path d="M-32 ${v}h64"/>`).join('')}</g>
 </g>`;
}
const ball = (x, y, r = 12) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#dfee3c" ${o(2.4)}/><path d="M${-r * 0.75} ${-r * 0.6}q${r * 0.8} ${r * 0.55} 0 ${r * 1.25}M${r * 0.75} ${-r * 0.65}q${-r * 0.8} ${r * 0.6} 0 ${r * 1.3}" stroke="#fff" stroke-width="2.4" fill="none"/><circle cx="${-r * 0.35}" cy="${-r * 0.38}" r="${r * 0.22}" fill="#fff" opacity=".75"/></g>`;

function head(p, expr, back) {
  const H = p.hair, HD = sh(H, -30), HL = sh(H, 70), S = p.skin, SD = sh(S, -30), id = 'hd' + UID++;
  const CURL = [[-56, -24], [-46, -54], [-22, -72], [6, -80], [34, -72], [56, -52], [64, -22], [-66, 8], [68, 8], [-60, 32], [62, 32]];
  const hairBack = {
    short: `<path d="M-60 0C-62 -50 -30 -72 4 -72 40 -72 66 -48 62 0L56 14-56 14Z" fill="${H}" ${o()}/>`,
    pony: `<path d="M-62 4C-64 -48 -32 -72 2 -72 38 -72 66 -48 62 4L56 16-56 16Z" fill="${H}" ${o()}/><path d="M48 -40C96 -46 112 0 100 44 94 64 80 76 66 82 76 54 78 24 68 2 62 -14 54 -24 42 -30Z" fill="${H}" ${o()}/><path d="M74 -24C92 -10 96 20 86 46" stroke="${HL}" stroke-width="4" fill="none" opacity=".6"/>`,
    curly: CURL.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="25" fill="${H}" ${o()}/>`).join('') + CURL.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="23.4" fill="${H}"/>`).join('') + [[-40, -60], [-8, -78], [24, -74], [50, -56], [-62, 10], [64, 12]].map(([x, y]) => `<path d="M${x - 9} ${y - 3}q9-9 18 0" stroke="${HL}" stroke-width="3" fill="none" opacity=".5"/>`).join(''),
    spiky: `<path d="M-60 6L-84 -22-60 -26-78 -58-46 -50-52 -86-20 -66-6 -100 12 -70 36 -94 42 -62 72 -70 60 -36 86 -30 62 6Z" fill="${H}" ${o()}/>`,
    braid: `<path d="M-62 4C-64 -48 -32 -72 2 -72 38 -72 66 -48 62 4L56 16-56 16Z" fill="${H}" ${o()}/>${[0, 1, 2, 3].map((i) => `<ellipse cx="${74 + i * 10}" cy="${-6 + i * 18}" rx="13" ry="11" fill="${H}" ${o(2.4)}/>`).join('')}<circle cx="110" cy="66" r="6" fill="${p.band}" ${o(2)}/>`,
    bob: `<path d="M-64 0C-68 -50 -34 -74 2 -74 40 -74 70 -50 66 0L70 44C58 52 46 50 40 42L42 0H-38L-36 42C-42 50 -56 52 -68 44Z" fill="${H}" ${o()}/>`,
  }[p.style];
  const fringe = {
    short: `<path d="M-58 -2C-60 -44 -28 -62 4 -62 36 -62 62 -44 58 -6L48 -26 44 -6 32 -34 22 -8 8 -38-4 -10-16 -36-26 -8-36 -30-44 -8-50 -22Z" fill="${H}" ${o()}/>`,
    pony: `<path d="M-58 2C-60 -44 -28 -64 4 -64 36 -64 62 -46 58 -2 48 -18 34 -30 20 -34L10 -14 0 -34-14 -12-22 -32C-38 -28 -50 -16 -58 2Z" fill="${H}" ${o()}/>`,
    curly: `<path d="M-56 -4C-50 -40 -24 -54 4 -54 32 -54 56 -40 58 -4 48 -18 40 -16 34 -6 30 -22 16 -24 8 -10 0 -26-14 -24-20 -8-28 -20-42 -20-46 -4Z" fill="${H}" ${o()}/>`,
    spiky: `<path d="M-58 2L-52 -30-40 -18-36 -48-20 -26-10 -58 2 -28 16 -56 22 -26 38 -48 40 -20 54 -32 58 2 44 -14 34 0 22 -16 10 2-2 -18-14 2-26 -16-36 0-46 -14Z" fill="${H}" ${o()}/>`,
    braid: `<path d="M-58 2C-60 -44 -28 -64 4 -64 36 -64 62 -46 58 -2 46 -22 30 -32 14 -34 2 -26-16 -24-30 -30L-46 -20-58 2Z" fill="${H}" ${o()}/>`,
    bob: `<path d="M-60 6C-62 -42 -30 -62 4 -62 38 -62 64 -42 62 6 52 -8 42 -22 30 -28L24 -8 14 -30 2 -8-10 -30-18 -8-26 -28C-40 -22 -52 -8 -60 6Z" fill="${H}" ${o()}/>`,
  }[p.style];
  const shine = `<path d="M-34 -42C-16 -54 14 -56 34 -46" stroke="${HL}" stroke-width="4.5" fill="none" opacity=".55" stroke-linecap="round"/>`;
  const headwear = p.cap
    ? `<path d="M-60 -10C-60 -52 -30 -72 4 -72 38 -72 62 -52 62 -10Z" fill="#ffffff" ${o()}/><path d="M-20 -66C-10 -40 -8 -20 -10 -10M24 -66C20 -40 22 -20 26 -10" stroke="#d8dde2" stroke-width="2" fill="none"/>${back ? '' : `<path d="M-66 -12C-84 -8 -96 0 -98 10 -80 8 -66 2 -54 -4Z" fill="#ffffff" ${o(2.6)}/>`}<circle cx="4" cy="-70" r="4" fill="#fff" ${o(2)}/>`
    : p.visor
      ? `<g transform="translate(0 -14)"><path d="M-62 -16C-30 -30 30 -30 62 -16L62 -4C30 -18 -30 -18 -62 -4Z" fill="${p.visor}" ${o(2.4)}/>${back ? '' : `<path d="M-60 -8C-40 -4 40 -4 60 -8 66 0 40 6 0 6 -40 6 -66 0 -60 -8Z" fill="${p.visor}" ${o(2.6)}/>`}</g>`
      : `<path d="M-62 -14C-30 -30 30 -30 62 -14L62 0C30 -16 -30 -16 -62 0Z" fill="${p.band}" ${o(2.4)}/><path d="M-62 -10C-80 -12 -94 -2 -100 12 -88 8 -76 6 -64 4Z" fill="${p.band}" ${o(2)}/><path d="M-62 -6C-74 2 -80 18 -78 32 -72 22 -66 12 -60 4Z" fill="${sh(p.band, -20)}" ${o(2)}/>`;
  if (back) {
    return `${hairBack}
   <ellipse cx="-57" cy="12" rx="9" ry="12" fill="${S}" ${o(2.4)}/><ellipse cx="57" cy="12" rx="9" ry="12" fill="${S}" ${o(2.4)}/>
   <path d="M-58 0C-58 -40 -30 -62 2 -62 34 -62 58 -40 58 0 58 30 36 50 2 52 -32 50 -58 30 -58 0Z" fill="${H}" ${o()}/>
   <path d="M-30 -40C-10 -50 16 -50 32 -40M-40 -10C-20 -18 20 -18 40 -10M-30 20C-10 14 14 14 30 20" stroke="${HD}" stroke-width="3" fill="none" opacity=".6"/>
   ${shine}${headwear}`;
  }
  const eyeOpen = (x, f, look = 0, size = 1) => `<g transform="translate(${x} 10) scale(${size})"><ellipse cx="0" cy="2" rx="13" ry="15" fill="#fff" ${o(2.2)}/><ellipse cx="${(f ? -1 : 1) + look}" cy="${4 + Math.abs(look)}" rx="10" ry="12.5" fill="url(#ir${id})"/><ellipse cx="${(f ? -1 : 1) + look}" cy="${6 + Math.abs(look)}" rx="5.2" ry="7" fill="#1b1622"/><circle cx="${(f ? 2 : 4) + look}" cy="-2" r="4.4" fill="#fff"/><circle cx="${(f ? -5 : -3) + look}" cy="12" r="2" fill="#fff"/><path d="M-15 -7C-8 -16 8 -16 15 -7" stroke="#1b1622" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>`;
  const eyeClosed = (x) => `<path d="M${x - 14} 12Q${x} -4 ${x + 14} 12" stroke="#1b1622" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M${x - 14} 12l-5 3M${x + 14} 12l5 3" stroke="#1b1622" stroke-width="3" stroke-linecap="round"/>`;
  const eyeHalf = (x) => `<g transform="translate(${x} 12)"><path d="M-13 0C-13 10 13 10 13 0Z" fill="#fff" ${o(2)}/><path d="M-8 0C-8 8 8 8 8 0Z" fill="url(#ir${id})"/><path d="M-15 0H15" stroke="#1b1622" stroke-width="4.5" stroke-linecap="round"/></g>`;
  const E = {
    laugh: { eyes: eyeClosed(-22) + eyeClosed(22), brows: `<path d="M-38 -22q12-10 24-4M14 -26q12-6 24 4" stroke="${HD}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
      mouth: `<path d="M-24 28C-22 52 22 52 24 28Z" fill="#8f2440" ${o(2.6)}/><path d="M-22 29H22L20 36H-20Z" fill="#fff"/><path d="M-12 46q12-10 24 0q-12 6-24 0Z" fill="#ff7f99"/>` },
    grin: { eyes: eyeOpen(-22, false, 3) + eyeOpen(22, true, 3), brows: `<path d="M-40 -22L-12 -14M12 -14L40 -22" stroke="${HD}" stroke-width="5.5" stroke-linecap="round"/>`,
      mouth: `<path d="M-22 30C-14 40 14 42 24 26" fill="none" ${o(3)}/><path d="M-18 31C-10 38 12 39 20 29L19 33C10 41 -10 40 -17 34Z" fill="#fff" ${o(2)}/>` },
    sad: { eyes: eyeOpen(-22, false, -2, 0.85) + eyeOpen(22, true, -2, 0.85), brows: `<path d="M-40 -14L-12 -24M12 -24L40 -14" stroke="${HD}" stroke-width="4.5" stroke-linecap="round"/>`,
      mouth: `<path d="M-16 40C-10 30 10 30 16 40" fill="none" ${o(3.4)}/><path d="M38 -30q8 14 0 20q-8-6 0-20Z" fill="#9fe0ec" ${o(2)}/><path d="M-30 -44v10M-20 -46v12M-10 -46v10" stroke="#6b7fd1" stroke-width="3" opacity=".7" stroke-linecap="round"/>` },
    meh: { eyes: eyeHalf(-22) + eyeHalf(22), brows: `<path d="M-38 -14q12-4 24 0M14 -14q12-4 24 0" stroke="${HD}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      mouth: `<path d="M-12 36q6 -4 12 0t12 0" fill="none" ${o(3)}/><path d="M40 -26q8 14 0 20q-8-6 0-20Z" fill="#9fe0ec" ${o(2)}/>` },
  }[expr];
  return `<defs><radialGradient id="ir${id}" cx=".5" cy=".75" r=".8"><stop offset="0" stop-color="${sh(p.eye, 70)}"/><stop offset=".6" stop-color="${p.eye}"/><stop offset="1" stop-color="${sh(p.eye, -50)}"/></radialGradient></defs>
  ${hairBack}
  <ellipse cx="-56" cy="12" rx="9" ry="12" fill="${S}" ${o(2.4)}/><ellipse cx="56" cy="12" rx="9" ry="12" fill="${S}" ${o(2.4)}/>
  <path d="M-55 0C-55 -36 -30 -54 0 -54 30 -54 55 -36 55 0 55 32 34 56 0 58 -34 56 -55 32 -55 0Z" fill="${S}" ${o()}/>
  <path d="M30 -40C44 -30 52 -14 52 6 50 24 42 40 30 50 40 30 42 6 30 -40Z" fill="${SD}" opacity=".35"/>
  ${fringe}${shine}${headwear}
  ${E.brows}${E.eyes}
  <path d="M-2 20q4 6 8 2" stroke="${SD}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  ${E.mouth}
  <ellipse cx="-38" cy="28" rx="10" ry="5.5" fill="#ff8fab" opacity=".5"/><ellipse cx="38" cy="28" rx="10" ry="5.5" fill="#ff8fab" opacity=".5"/>
  ${p.g === 'f' ? `<circle cx="-56" cy="28" r="3" fill="#fff" ${o(1.5)}/>` : ''}`;
}

// 관절 좌표(발 가운데 = 0,0, 위쪽이 음수)
const POSES = {
  power: { hip: -112, sh: -184, head: [2, -238, 0], lean: 4, lA: [[-30, -180], [-62, -160], [-50, -206]], rA: [[30, -180], [66, -206], [74, -250]], rk: [74, -250, -12], lL: [[-16, -112], [-40, -58], [-50, 0]], rL: [[16, -112], [34, -56], [44, 0]], expr: 'laugh' },
  ready: { hip: -98, sh: -170, head: [-4, -222, -6], lean: -6, lA: [[-30, -166], [-50, -132], [-26, -112]], rA: [[30, -166], [58, -138], [34, -114]], rk: [30, -112, 62], lL: [[-16, -98], [-52, -58], [-62, 0]], rL: [[16, -98], [48, -54], [60, 0]], expr: 'grin' },
  cheer: { hip: -112, sh: -184, head: [0, -238, 4], lean: 0, lA: [[-30, -180], [-56, -214], [-64, -250]], rA: [[30, -180], [56, -214], [64, -250]], rk: [64, -250, 18], lL: [[-16, -112], [-22, -56], [-30, 0]], rL: [[16, -112], [30, -60], [18, -28]], expr: 'laugh', jump: -18 },
  back: { hip: -110, sh: -174, head: [10, -214, 14], lean: 6, back: true, lA: [[-30, -172], [-40, -130], [-40, -92]], rA: [[30, -172], [42, -130], [44, -92]], rk: [44, -92, 172], lL: [[-16, -110], [-16, -56], [-22, 0]], rL: [[16, -110], [18, -56], [24, 0]], expr: null },
  sad: { hip: -110, sh: -178, head: [-4, -226, -10], lean: -4, lA: [[-30, -176], [-40, -132], [-36, -94]], rA: [[30, -176], [64, -196], [30, -246]], rk: [-36, -94, 195], lL: [[-16, -110], [-18, -56], [-26, 0]], rL: [[16, -110], [20, -56], [26, 0]], expr: 'sad' },
  shrug: { hip: -112, sh: -178, head: [0, -230, 6], lean: 0, lA: [[-30, -176], [-58, -150], [-78, -176]], rA: [[30, -176], [58, -150], [78, -176]], rk: [78, -176, 40], lL: [[-16, -112], [-20, -56], [-24, 0]], rL: [[16, -112], [20, -56], [24, 0]], expr: 'meh' },
};

function person(p, pose, x, y, s) {
  const P = POSES[pose], S = p.skin, SD = sh(S, -30), SH = p.shirt, SHD = sh(SH, -40), B = p.bottom, BD = sh(B, -40);
  const j = P.jump || 0;
  const T = (pts) => pts.map(([a, b]) => [a, b + j]);
  const lA = T(P.lA), rA = T(P.rA), rL = T(P.rL);
  const lL = P.lL.map(([a, b], i) => [a, b + (i < 2 ? j : 0)]);
  const hip = P.hip + j, shy = P.sh + j;
  const accent = p.band === '#ffffff' ? SH : p.band;
  const leg = (L) => limb(L[0], L[1], L[2], 20, S) +
    `<rect x="${L[2][0] - 11}" y="${L[2][1] - 26}" width="22" height="16" rx="5" fill="#fff" ${o(2.4)}/>` +
    `<path d="M${L[2][0] - 10} ${L[2][1] - 20}h20" stroke="${accent}" stroke-width="3"/>` +
    `<path d="M${L[2][0] - 18} ${L[2][1] - 2}c0-12 6-16 16-16h12c6 0 10 4 10 10v6Z" fill="#fff" ${o(2.8)}/>` +
    `<path d="M${L[2][0] - 20} ${L[2][1] - 4}h40v5c0 3-2 4-4 4h-32c-3 0-4-2-4-4Z" fill="${SH === '#ffffff' ? accent : SH}" ${o(2.4)}/>` +
    `<path d="M${L[2][0] - 6} ${L[2][1] - 14}l6 4M${L[2][0] - 2} ${L[2][1] - 17}l6 4" stroke="${OL}" stroke-width="1.6"/>`;
  const arm = (A) => { const w = mid(A[1], A[2], 0.78); return limb(A[0], A[1], A[2], 17, S) + limb(A[0], mid(A[0], A[1], 0.45), mid(A[0], A[1], 0.5), 22, SH) +
    `<circle cx="${w[0]}" cy="${w[1]}" r="10" fill="${p.band}" ${o(2.4)}/>` +
    `<circle cx="${A[2][0]}" cy="${A[2][1]}" r="11" fill="${S}" ${o(2.6)}/><path d="M${A[2][0] - 6} ${A[2][1] - 2}h12M${A[2][0] - 6} ${A[2][1] + 3}h12" stroke="${SD}" stroke-width="1.6"/>`; };
  const lean = P.lean;
  const torso = `<path d="M${-32 + lean} ${shy}C${-34 + lean} ${shy - 10} ${34 + lean} ${shy - 10} ${32 + lean} ${shy}L28 ${hip + 4}H-28Z" fill="${SH}" ${o()}/>
   <path d="M${18 + lean} ${shy}C30 ${shy + 20} 30 ${hip - 10} 26 ${hip + 4}H14C18 ${hip - 20} 18 ${shy + 30} ${18 + lean} ${shy}Z" fill="${SHD}" opacity=".45"/>
   ${P.back ? '' : `<path d="M${-12 + lean} ${shy - 6}L${lean} ${shy + 14} ${12 + lean} ${shy - 6}" fill="#fff" ${o(2.4)}/><path d="M${lean} ${shy + 14}v14" ${o(2)}/>${ball(16 + lean, shy + 28, 6)}`}`;
  const bottom = p.g === 'f'
    ? `<path d="M-30 ${hip - 2}H30L42 ${hip + 34}H-42Z" fill="${B}" ${o()}/><path d="M-16 ${hip + 2}l-6 32M0 ${hip + 2}v32M16 ${hip + 2}l6 32" stroke="${B === '#ffffff' ? '#cfd8dc' : BD}" stroke-width="2.2" opacity=".6"/>`
    : `<path d="M-30 ${hip - 2}H30L36 ${hip + 34}H6L0 ${hip + 18}-6 ${hip + 34}H-36Z" fill="${B}" ${o()}/><path d="M24 ${hip + 4}l6 28" stroke="${BD}" stroke-width="6" opacity=".3"/>`;
  const [hx, hy, ht] = P.head;
  const rkCol = p.band === '#ffffff' ? '#e5484d' : (p.visor || p.band);
  const rk = racket(P.rk[0], P.rk[1] + j, P.rk[2], rkCol);
  return `<g transform="translate(${x} ${y}) scale(${s})">
  <ellipse cx="0" cy="4" rx="70" ry="10" fill="#1e5a2a" opacity=".25"/>
  ${P.back ? arm(rA) + arm(lA) + rk : ''}
  ${leg(lL)}${leg(rL)}${bottom}${torso}
  <rect x="-10" y="${shy - 22}" width="20" height="22" fill="${SD}" ${o(2)}/>
  ${P.back ? '' : arm(lA) + rk + arm(rA)}
  <g transform="translate(${hx} ${hy + j}) rotate(${ht}) scale(.86)">${head(p, P.expr, P.back)}</g>
 </g>`;
}

function court(best) {
  const t = best ? 'b' : 'w';
  return `<defs>
  <linearGradient id="sky${t}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${best ? '#7fd0f0' : '#9aa9bd'}"/><stop offset="1" stop-color="${best ? '#d8f3fb' : '#d5dbe4'}"/></linearGradient>
  <linearGradient id="gr${t}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${best ? '#7cc45a' : '#8fae7f'}"/><stop offset="1" stop-color="${best ? '#4f9a3a' : '#6c8a62'}"/></linearGradient>
  <filter id="bl${t}"><feGaussianBlur stdDeviation="2.2"/></filter>
  <pattern id="net${t}" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 0h9v9" fill="none" stroke="#2a2a2a" stroke-width="1"/></pattern></defs>
  <rect width="960" height="480" fill="url(#sky${t})"/>
  ${best ? `<circle cx="840" cy="70" r="46" fill="#fff6c2"/><circle cx="840" cy="70" r="70" fill="#fff6c2" opacity=".35"/>`
    : `<g fill="#7d8798">${[[250, 70], [290, 58], [330, 72], [300, 84]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26"/>`).join('')}</g><g stroke="#6b9be0" stroke-width="3" stroke-linecap="round">${[262, 286, 310, 334].map((x, i) => `<path d="M${x} ${104 + (i % 2) * 6}l-6 16"/>`).join('')}</g>`}
  <g filter="url(#bl${t})">${Array.from({ length: 150 }, (_, i) => { const x = (i * 37) % 980, y = 150 + Math.floor(i / 50) * 26 + ((i * 13) % 10); const c = ['#f28b82', '#fbbc04', '#ffffff', '#8ab4f8', '#81c995', '#c58af9'][i % 6]; return `<circle cx="${x}" cy="${y}" r="${8 + (i % 3)}" fill="${c}" opacity="${best ? 0.75 : 0.45}"/>`; }).join('')}</g>
  <rect y="226" width="960" height="18" fill="${best ? '#2c6b3f' : '#4b5f50'}"/>
  <rect y="244" width="960" height="236" fill="url(#gr${t})"/>
  <path d="M0 300H960M120 480L230 244M840 480L730 244" stroke="#fff" stroke-width="5" opacity=".85"/>
  <rect x="0" y="292" width="960" height="44" fill="url(#net${t})" opacity=".9"/>
  <rect x="0" y="286" width="960" height="8" fill="#fff" ${o(1.5)}/>`;
}

const tag = (x, y, name, stat, rank, good) => `<g transform="translate(${x} ${y})">
  <rect x="-84" y="-20" width="168" height="${stat ? 52 : 32}" rx="16" fill="#fff" ${o(2.4)}/>
  ${rank ? `<g transform="translate(-84 -20)"><circle r="16" fill="${good ? '#6fd39a' : '#f5a3b5'}" ${o(2.4)}/><text y="6" text-anchor="middle" font-family="Jua, sans-serif" font-size="16" fill="#fff">${rank}</text></g>` : ''}
  <text y="2" text-anchor="middle" font-family="Jua, sans-serif" font-size="20" fill="#1f4a5a">${esc(name)}</text>
  ${stat ? `<text y="24" text-anchor="middle" font-weight="700" font-size="14" fill="${good ? '#23794a' : '#c4415e'}">${esc(stat)}</text>` : ''}</g>`;
const banner = (t, good) => `<g transform="translate(30 24)"><rect width="210" height="50" rx="25" fill="${good ? '#6fd39a' : '#f5a3b5'}" ${o(3)}/><text x="105" y="34" text-anchor="middle" font-family="Jua, sans-serif" font-size="26" fill="#1f4a5a">${t}</text></g>`;

// kind: 'best' | 'worst'. me: 회원, partners: [{ member, stat }] (최대 2명)
export function partnerScene(kind, me, partners) {
  const best = kind === 'best';
  const m = charFor(me);
  const [a, b] = partners;
  const pa = a && charFor(a.member), pb = b && charFor(b.member);
  const body = best
    ? `${banner('찰떡 파트너 ♥', true)}
   <path d="M150 170q-30-30-10-60M120 190q-40-20-40-60" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>
   ${ball(560, 110, 16)}<path d="M540 120q-30 10-50 0M545 104q-24-4-40-16" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>
   ${person(m, 'power', 230, 420, 1)}
   ${pa ? person(pa, 'ready', 470, 420, 1) : ''}
   ${pb ? person(pb, 'cheer', 720, 420, 0.74) : ''}
   ${pa ? `<text x="610" y="190" font-family="Jua, sans-serif" font-size="34" fill="#ff7f99">♥</text>` : ''}`
    : `${banner('분발 파트너 …', false)}
   ${person(m, 'back', 230, 420, 1)}
   <text x="160" y="150" font-family="Jua, sans-serif" font-size="30" fill="#4a5a75">휴…</text>
   ${pa ? person(pa, 'sad', 470, 420, 1) : ''}
   ${pb ? person(pb, 'shrug', 720, 420, 0.74) : ''}`;
  return `<svg viewBox="0 0 960 480" role="img" aria-label="${best ? '찰떡 파트너' : '분발 파트너'} 장면">${court(best)}${body}
   ${tag(230, 448, '나 · ' + m.name, '', null, best)}
   ${a ? tag(470, 440, pa.name, a.stat, 1, best) : ''}
   ${b ? tag(720, 440, pb.name, b.stat, 2, best) : ''}</svg>`;
}

// 작은 얼굴 아이콘 (순위표용)
export function faceSvg(member, mood = 'grin') {
  const p = charFor(member);
  return `<svg viewBox="-80 -92 160 160" class="face" aria-hidden="true"><circle cx="0" cy="-12" r="78" fill="${mood === 'sad' ? '#ffe3ea' : '#dff6ec'}"/>${head(p, mood, false)}</svg>`;
}
