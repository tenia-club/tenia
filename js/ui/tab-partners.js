// 탭 4 · 파트너 궁합
import { h, pct, rangeFor, rangeButtons } from './util.js';
import { pickName } from './picker.js';
import { partnerStats, pairStats } from '../core/partners.js';
import { partnerScene, faceSvg } from './characters.js';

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
    h('span', { class: 'pos' }, `${i + 1}위`), ring(p.winRate, 'sm'), h('span', { class: 'nm' }, name(p.partnerId)),
    h('span', { class: 'val' }, `${pct(p.winRate)} (${p.wins}승${p.losses}패)`, h('small', {}, `${p.games}경기`)));
  const card = (cls, title, list) => h('div', { class: 'rank-card ' + cls }, h('h3', {}, title),
    list.length ? list.map(line) : h('p', { class: 'muted' }, '함께 2경기 이상 뛴 파트너가 아직 없어요'));

  root.append(
    h('h2', { style: { margin: '4px 0 12px' } }, `${member.name}의 파트너 궁합`),
    chemistry(member, state, byId),
    h('div', { class: 'pt-scenes' },
      sceneBox('best', member, r.best, byId) || card('best', '최고 승률', r.best),
      sceneBox('worst', member, r.worst, byId) || card('worst', '최저 승률', r.worst)),
    h('div', { class: 'row', style: { margin: '16px 0 10px' } },
      h('button', { class: 'secondary', onclick: () => { state.ptAll = !state.ptAll; app.rerender(); } }, state.ptAll ? '전체 파트너 접기 ▴' : `전체 파트너 보기 (${r.all.length}명) ▾`),
      h('span', { class: 'muted' }, '함께 2경기 미만인 파트너는 순위에서 빠져요. 게스트와 짝이었던 경기는 제외해요.')),
    ...(!state.ptAll ? [] : [h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['파트너', '함께 경기', '승', '패', '승률'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
      h('tbody', {}, r.all.map((p) => h('tr', { class: p.games < 2 ? 'dim' : '' },
        h('td', {}, h('b', {}, name(p.partnerId))), h('td', { class: 'num' }, p.games), h('td', { class: 'num' }, p.wins),
        h('td', { class: 'num' }, p.losses), h('td', { class: 'num' }, pct(p.winRate))))))]));
}

// 승률 고리

function ring(rate, size) {
  const p = Math.round(rate * 100);
  return h('span', { class: `ring ${size}`, style: `--p:${p}`, role: 'img', 'aria-label': `승률 ${p}%` }, size === 'lg' ? h('b', {}, `${p}%`, h('small', {}, '이긴 비율')) : null);
}

// 찰떡·분발 파트너 장면 (나 + 1위 + 2위 캐릭터)
function sceneBox(kind, member, list, byId) {
  if (!list.length) return null;
  const partners = list.slice(0, 2).map((p) => ({
    member: byId.get(p.partnerId) || { id: p.partnerId, name: '(탈퇴)' },
    stat: `${pct(p.winRate)} (${p.wins}승${p.losses}패) ${p.games}경기`,
  }));
  const box = h('div', { class: 'pt-scene ' + kind });
  box.innerHTML = partnerScene(kind, member, partners);
  return box;
}

// 궁합 순위표: 왼쪽은 고른 회원의 파트너 3명씩, 오른쪽은 클럽 전체 파트너 3쌍씩
function chemistry(member, state, byId) {
  const range = rangeFor(state.ptRange);
  const mine = partnerStats(member.id, state.sessions, range, 2, 3);
  const club = pairStats(state.sessions, range, 2, 3);
  const m = (id) => byId.get(id) || { id, name: '(탈퇴)' };
  const face = (mem, mood) => { const s = h('span', { class: 'face-wrap' }); s.innerHTML = faceSvg(mem, mood); return s; };
  const rec = (p) => h('span', { class: 'ch-rec' }, h('b', {}, `${p.wins}승 ${p.losses}패`), h('small', {}, pct(p.winRate)));
  const row = (i, faces, label, p, good) => h('li', { class: 'ch-row ' + (good ? 'good' : 'bad') },
    h('span', { class: 'ch-rank' }, i + 1), h('span', { class: 'ch-faces' }, faces), h('span', { class: 'ch-name' }, label), rec(p));
  const list = (title, items, good, empty) => h('div', { class: 'ch-list ' + (good ? 'good' : 'bad') },
    h('h4', {}, title), items.length ? h('ol', {}, items) : h('p', { class: 'muted' }, empty));
  const myBest = mine.best.map((p, i) => row(i, [face(m(p.partnerId), 'grin')], m(p.partnerId).name, p, true));
  const myWorst = mine.worst.map((p, i) => row(i, [face(m(p.partnerId), 'sad')], m(p.partnerId).name, p, false));
  const pair = (p, mood) => [face(m(p.a), mood), face(m(p.b), mood)];
  const clubBest = club.best.map((p, i) => row(i, pair(p, 'grin'), `${m(p.a).name} + ${m(p.b).name}`, p, true));
  const clubWorst = club.worst.map((p, i) => row(i, pair(p, 'sad'), `${m(p.a).name} + ${m(p.b).name}`, p, false));
  const none = '함께 2경기 이상 친 짝이 아직 없어요';
  return h('div', { class: 'panel ch-panel' },
    h('section', { class: 'ch-side' },
      h('h3', {}, `${member.name} 님의 파트너 궁합`), h('p', { class: 'muted' }, '같은 팀으로 함께 친 경기 결과 (2경기 이상)'),
      h('div', { class: 'ch-cols' }, list('잘 맞는 파트너', myBest, true, none), list('분발이 필요한 파트너', myWorst, false, none))),
    h('section', { class: 'ch-side' },
      h('h3', {}, '클럽 전체 파트너 궁합'), h('p', { class: 'muted' }, '모든 회원 중 같은 팀일 때 결과 (2경기 이상)'),
      h('div', { class: 'ch-cols' }, list('베스트 파트너', clubBest, true, none), list('워스트 파트너', clubWorst, false, none))));
}
