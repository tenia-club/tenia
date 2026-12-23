// 대진표 이미지(캔버스) 만들기와 공유
import { hasGroups } from '../core/levels.js';
import { dateLabel } from './util.js';

const FONT = "'Jua', -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
const C = { bg: '#f0fbfb', card: '#ffffff', court: '#f7fcfd', green: '#2b8ea6', ink: '#1f4a5a', muted: '#5f7d88', line: '#cdeaf0', ball: '#9be6b9' };

function restText(s, r, nameOf) {
  return r.rest.filter((p) => s.attendees.some((a) => a.pid === p)).map((pid) => {
    const a = s.attendees.find((x) => x.pid === pid);
    if (a?.arrive && r.time < a.arrive) return nameOf(pid) + '(늦참)';
    if (a?.leave && r.time >= a.leave) return nameOf(pid) + '(조퇴)';
    return nameOf(pid);
  }).join(', ');
}

// 긴 휴식 명단을 폭에 맞게 줄바꿈
function wrap(ctx, text, maxW) {
  const parts = text.split(', ');
  const lines = []; let cur = '';
  for (const p of parts) {
    const next = cur ? cur + ', ' + p : p;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur + ','); cur = p; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

export async function renderBracketImage(session, nameOf) {
  const W = 1800, PAD = 40, GAP = 20, COLS = 3;
  const courtW = (W - PAD * 2 - 28 * 2 - GAP * (COLS - 1)) / COLS;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `500 22px ${FONT}`;
  const rows = session.rounds.map((r) => {
    const courtRows = Math.max(1, Math.ceil(r.matches.length / COLS));
    const rest = restText(session, r, nameOf);
    const restLines = rest ? wrap(measure, '휴식: ' + rest, W - PAD * 2 - 56) : [];
    return { r, courtRows, restLines, h: 70 + courtRows * (230 + GAP) + restLines.length * 32 + 16 };
  });
  const H = 150 + rows.reduce((n, x) => n + x.h + 24, 0) + 40;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // 머리글
  ctx.fillStyle = C.green; ctx.fillRect(0, 0, W, 120);
  ctx.fillStyle = C.ball; ctx.beginPath(); ctx.arc(PAD + 30, 60, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `800 46px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.fillText(`테니아클럽 · ${dateLabel(session.date)}`, PAD + 76, 62);
  ctx.font = `500 26px ${FONT}`; ctx.textAlign = 'right';
  ctx.fillText(`${session.start}–${session.end} · 코트 ${session.courts}면`, W - PAD, 62);
  ctx.textAlign = 'left';

  let y = 150;
  for (const { r, courtRows, restLines, h } of rows) {
    roundRect(ctx, PAD, y, W - PAD * 2, h, 22, C.card, C.line);
    ctx.fillStyle = C.ink; ctx.font = `800 32px ${FONT}`; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${r.index + 1}라운드`, PAD + 28, y + 50);
    const labelW = ctx.measureText(`${r.index + 1}라운드`).width;
    ctx.fillStyle = C.muted; ctx.font = `600 26px ${FONT}`;
    ctx.fillText(r.time, PAD + 28 + labelW + 16, y + 50);
    r.matches.forEach((m, i) => {
      const col = i % COLS, row = Math.floor(i / COLS);
      const x = PAD + 28 + col * (courtW + GAP), cy = y + 70 + row * (230 + GAP);
      roundRect(ctx, x, cy, courtW, 230, 16, C.court, C.line);
      ctx.fillStyle = C.green; ctx.font = `800 24px ${FONT}`; ctx.textAlign = 'left';
      ctx.fillText(`${m.court}코트` + (m.group && hasGroups(session.mode) ? ` · ${m.group}조` : ''), x + 20, cy + 38);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.ink; ctx.font = `800 34px ${FONT}`;
      const sideOf = (t) => { const sd = session.mode === 'team' ? session.attendees.find((x) => x.pid === t[0])?.team : null; return sd ? (sd === 'blue' ? '[청] ' : '[백] ') : ''; };
      const team = (t) => fitText(ctx, sideOf(t) + t.map((p) => nameOf(p) || '—').join(' · '), courtW - 40);
      ctx.fillText(team(m.a), x + courtW / 2, cy + 92);
      ctx.fillStyle = C.muted; ctx.font = `700 22px ${FONT}`;
      ctx.fillText('VS', x + courtW / 2, cy + 128);
      ctx.fillStyle = C.ink; ctx.font = `800 34px ${FONT}`;
      ctx.fillText(team(m.b), x + courtW / 2, cy + 172);
      if (m.score) { ctx.fillStyle = C.green; ctx.font = `800 30px ${FONT}`; ctx.fillText(`${m.score.a} : ${m.score.b}`, x + courtW / 2, cy + 214); }
      ctx.textAlign = 'left';
    });
    if (!r.matches.length) { ctx.fillStyle = C.muted; ctx.font = `500 24px ${FONT}`; ctx.fillText('인원이 모자라 경기가 없어요', PAD + 28, y + 110); }
    ctx.fillStyle = C.muted; ctx.font = `500 22px ${FONT}`;
    restLines.forEach((line, i) => ctx.fillText(line, PAD + 28, y + 70 + courtRows * (230 + GAP) + 18 + i * 32));
    y += h + 24;
  }
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('이미지 변환 실패'))), 'image/png'));
}

function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

export async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
