// 탭 4 · 파트너 궁합
import { h, pct, rangeFor, rangeButtons } from './util.js';
import { pickName } from './picker.js';
import { partnerStats } from '../core/partners.js';

export function render(root, state, app) {
  state.ptRange = state.ptRange || 'all';
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const member = byId.get(state.ptMember);
  const choose = async () => {
    const list = state.members.filter((m) => m.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const v = await pickName({ title: '회원 고르기', groups: [{ label: '회원', items: list.map((m) => ({ pid: m.id, name: m.name })) }] });
    if (v) { state.ptMember = v; state.ptAll = false; app.rerender(); }
  };
  root.append(h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('button', { class: 'primary', onclick: choose }, member ? `${member.name} ▾` : '회원 고르기'),
    h('div', { class: 'spacer' }),
    rangeButtons(state.ptRange, (k) => { state.ptRange = k; app.rerender(); })));
  if (!member) { root.append(h('p', { class: 'empty' }, '회원을 고르면 누구와 짝일 때 승률이 좋았는지 보여 줘요')); return; }

  const r = partnerStats(member.id, state.sessions, rangeFor(state.ptRange));
  const name = (id) => byId.get(id)?.name ?? '(탈퇴)';
  const line = (p, i) => h('div', { class: 'rank-line' },
    h('span', { class: 'pos' }, `${i + 1}위`), h('span', { class: 'nm' }, name(p.partnerId)),
    h('span', { class: 'val' }, `${pct(p.winRate)} (${p.wins}-${p.losses})`, h('small', {}, `${p.games}경기`)));
  const card = (cls, title, list) => h('div', { class: 'rank-card ' + cls }, h('h3', {}, title),
    list.length ? list.map(line) : h('p', { class: 'muted' }, '함께 2경기 이상 뛴 파트너가 아직 없어요'));

  root.append(
    h('h2', { style: { margin: '4px 0 12px' } }, `${member.name}의 파트너 궁합`),
    h('div', { class: 'duo' }, card('best', '최고 승률', r.best), card('worst', '최저 승률', r.worst)),
    h('div', { class: 'row', style: { margin: '16px 0 10px' } },
      h('button', { class: 'secondary', onclick: () => { state.ptAll = !state.ptAll; app.rerender(); } }, state.ptAll ? '전체 파트너 접기 ▴' : `전체 파트너 보기 (${r.all.length}명) ▾`),
      h('span', { class: 'muted' }, '함께 2경기 미만인 파트너는 순위에서 빠져요. 게스트와 짝이었던 경기는 제외해요.')),
    ...(!state.ptAll ? [] : [h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['파트너', '함께 경기', '승', '패', '승률'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
      h('tbody', {}, r.all.map((p) => h('tr', { class: p.games < 2 ? 'dim' : '' },
        h('td', {}, h('b', {}, name(p.partnerId))), h('td', { class: 'num' }, p.games), h('td', { class: 'num' }, p.wins),
        h('td', { class: 'num' }, p.losses), h('td', { class: 'num' }, pct(p.winRate))))))]));
}
