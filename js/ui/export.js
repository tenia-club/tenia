// 맨 위 "내보내기": 항목 → 기간을 고르면 엑셀·구글 스프레드시트에서 여는 파일을 만든다
import { h, dateLabel } from './util.js';
import { toast, pickOption } from './picker.js';
import { EXPORTS, exportPeriods, exportCsv, bracketTable } from '../core/export.js';
import { makeXlsx } from '../core/xlsx.js';

export async function openExport(state) {
  const lists = Object.fromEntries(EXPORTS.map(([k]) => [k, exportPeriods(k, state)]));
  const what = await pickOption({ title: '무엇을 내보낼까요?', columns: 2, message: '엑셀이나 구글 스프레드시트에서 여는 파일로 만들어요',
    options: EXPORTS.map(([value, label]) => ({ value, label, disabled: !lists[value].days.length && !lists[value].months.length })) });
  if (!what) return;
  const label = EXPORTS.find(([k]) => k === what)[1];
  const p = lists[what];
  const period = await pickOption({ title: `${label} · 기간을 골라 주세요`, columns: 2, options: [
    ...(p.all ? [{ value: '', label: '전체' }] : []),
    ...p.years.map((v) => ({ value: v, label: `${v}년` })),
    ...p.months.map((v) => ({ value: v, label: `${v.slice(0, 4)}년 ${Number(v.slice(5))}월` })),
    ...p.days.map((v) => ({ value: v, label: dateLabel(v) }))] });
  if (period == null) return;
  const name = `${period || '전체'}_테니아_${label.replace(' ', '')}`;
  if (what === 'bracket') { // 달마다 선이 들어가야 해서 엑셀 파일로
    const { rows, lines } = bracketTable(period, state);
    await saveFile(new File([makeXlsx(rows, lines, label)], `${name}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } else await saveFile(new File([exportCsv(what, period, state)], `${name}.csv`, { type: 'text/csv' }));
}

// 핸드폰·태블릿은 공유 창(드라이브·카톡 등)으로, PC는 바로 저장한다
async function saveFile(file) {
  const { name } = file;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(`${name} 파일을 저장했어요`, 4000);
}
