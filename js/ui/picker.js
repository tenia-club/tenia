// 키보드 없이 고르는 팝업들
import { h } from './util.js';

function overlay(content, onCancel) {
  const root = document.getElementById('overlay-root');
  const back = h('div', { class: 'overlay', onclick: (e) => { if (e.target === back) onCancel(); } }, content);
  root.append(back);
  return () => back.remove();
}

// 이름 버튼 목록. 반환: 고른 pid, extra 버튼의 value, 또는 null(취소)
export function pickName({ title, groups, extra = [] }) {
  return new Promise((resolve) => {
    let close;
    const finish = (v) => { close(); resolve(v); };
    const box = h('div', { class: 'sheet' },
      h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { class: 'ghost', onclick: () => finish(null) }, '닫기')),
      h('div', { class: 'sheet-body' },
        groups.filter((g) => g.items.length).map((g) => h('section', { class: 'pick-group' },
          h('h4', {}, g.label),
          h('div', { class: 'name-grid' }, g.items.map((it) =>
            h('button', { class: 'name-btn' + (it.disabled ? ' disabled' : ''), disabled: !!it.disabled, onclick: () => finish(it.pid) },
              h('span', {}, it.name), it.note ? h('small', {}, it.note) : null,
              it.balls != null ? h('span', { class: 'balls', title: `${it.balls}경기`, 'aria-label': `${it.balls}경기` }, it.balls ? Array.from({ length: it.balls }, () => h('i', { class: 'ball' })) : h('small', {}, '0경기')) : null))))),
        groups.every((g) => !g.items.length) ? h('p', { class: 'muted' }, '고를 수 있는 사람이 없어요') : null,
        extra.length ? h('div', { class: 'sheet-extra' }, extra.map((x) => h('button', { class: 'secondary', onclick: () => finish(x.value) }, x.label))) : null));
    close = overlay(box, () => finish(null));
  });
}

// 버튼 중 하나 고르기 (숫자, 시각, 등급 등)
export function pickOption({ title, options, columns = 4, message }) {
  return new Promise((resolve) => {
    let close;
    const finish = (v) => { close(); resolve(v); };
    const box = h('div', { class: 'sheet small' },
      h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { class: 'ghost', onclick: () => finish(null) }, '닫기')),
      message ? h('p', { class: 'muted' }, message) : null,
      h('div', { class: 'opt-grid', style: { gridTemplateColumns: `repeat(${columns}, 1fr)` } },
        options.map((o) => h('button', { class: 'opt-btn' + (o.primary ? ' primary' : ''), disabled: !!o.disabled, onclick: () => finish(o.value) }, o.label))));
    close = overlay(box, () => finish(null));
  });
}

export function confirmDialog(message, okLabel = '확인', cancelLabel = '취소') {
  return new Promise((resolve) => {
    let close;
    const finish = (v) => { close(); resolve(v); };
    const box = h('div', { class: 'sheet small' },
      h('p', { class: 'confirm-msg' }, message),
      h('div', { class: 'row end' },
        h('button', { class: 'secondary', onclick: () => finish(false) }, cancelLabel),
        h('button', { class: 'primary', onclick: () => finish(true) }, okLabel)));
    close = overlay(box, () => finish(false));
  });
}

// 키보드 입력이 꼭 필요한 곳(회원 등록, 게스트 이름)에만 쓴다
export function promptText({ title, value = '', placeholder = '', inputmode = 'text', multiline = false }) {
  return new Promise((resolve) => {
    let close;
    const input = multiline ? h('textarea', { placeholder, rows: 6, class: 'text-in' }) : h('input', { type: 'text', value, placeholder, inputmode, class: 'text-in' });
    if (multiline) input.value = value;
    const finish = (v) => { close(); resolve(v); };
    const box = h('div', { class: 'sheet small' },
      h('h3', {}, title), input,
      h('div', { class: 'row end' },
        h('button', { class: 'secondary', onclick: () => finish(null) }, '취소'),
        h('button', { class: 'primary', onclick: () => finish(input.value.trim() || null) }, '확인')));
    if (!multiline) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(input.value.trim() || null); });
    close = overlay(box, () => finish(null));
    setTimeout(() => input.focus(), 50);
  });
}

export function toast(message, ms = 2200) {
  const t = h('div', { class: 'toast' }, message);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}
