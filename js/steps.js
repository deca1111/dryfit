// The way a build goes, from the parts to the first run: the lines of the
// overview (right panel), each with its state and what a click does. The same
// places are at the top (Blueprint, Bench, Build). Under them, the next step as
// the main button of the panel; once nothing is wrong, it says Build it.
//
//   renderSteps(element, state, button)
//   ready(state)   connected and checked: it can be built
//   state: { parts, connections: [{ok, text}], links, board: null | {warnings, items},
//            shell: name | null, problems: number, running, sim, guide: null | {done, total} }
import { esc } from './library-ui.js';
import { tr, trn } from './i18n.js';

export function stepsOf(s) {
  const bad = (n) => trn(n, '{n} thing to look at', '{n} things to look at');
  const loose = s.connections.filter((c) => !c.ok);
  const out = [
    { id: 'parts', title: tr('Gather the parts'), led: s.parts ? 'ok' : 'next', text: s.parts ? tr('{parts} on the desk', { parts: s.parts }) : tr('Pick what you have from the library') },
    { id: 'blueprint', title: tr('Connect them'), led: !s.links ? '' : loose.length ? 'warn' : 'ok',
      text: !s.links ? tr('Pin to pin, on the blueprint') : loose.length ? loose.length > 1 ? tr('{text}, and {n} more', { text: loose[0].text, n: loose.length - 1 }) : loose[0].text : trn(s.links, '{n} connection, nothing left out', '{n} connections, nothing left out') },
    { id: 'board', title: tr('Lay out the perfboard'), led: !s.board ? '' : s.board.warnings.length ? 'warn' : 'ok', optional: !s.board,
      text: !s.board ? tr('If you solder modules and components on one') : s.board.warnings[0] || (s.board.items ? tr('Everything has its holes') : tr('Empty: put modules and components on it')) },
    { id: 'enclosure', title: tr('Draw the enclosure'), led: s.shell ? 'ok' : '', optional: !s.shell, text: s.shell ? tr('{shell}, and its volumes', { shell: s.shell }) : tr('A box around everything, or a parametric one') },
    { id: 'check', title: tr('Check that it fits'), led: !s.parts ? '' : s.problems ? 'warn' : 'ok', text: !s.parts ? tr('Collisions, cables, what sticks out') : s.problems ? bad(s.problems) : tr('No collision, every cable reaches') },
  ];
  if (s.sim) out.push({ id: 'run', title: tr('Run it'), led: s.running ? 'ok' : '', text: s.running ? tr('The bench is powered') : tr('Power the bench and try it'), optional: true });
  if (s.parts) out.push({ id: 'guide', title: tr('Build it for real'), led: !s.guide ? '' : s.guide.done >= s.guide.total ? 'ok' : 'next', text: s.guide ? tr('The guide: {done} of {total} done', { done: s.guide.done, total: s.guide.total }) : tr('Gather, solder, wire and test') });
  // the first thing still to do is lit as the next step
  if (!out.some((x) => x.led === 'next')) { const n = out.find((x) => !x.led && !x.optional); if (n) n.led = 'next'; }
  return out;
}
export const ready = (s) => !!s.parts && !!s.links && !s.problems;
// what the main button says: one thing, the first that stands in the way
export function nextStep(s) {
  if (s.running) return null;
  if (!s.parts) return { id: 'blueprint', label: tr('Start on the blueprint') };
  if (!s.links) return { id: 'blueprint', label: tr('Connect them on the blueprint') };
  if (s.guide) return s.guide.done >= s.guide.total ? null : { id: 'guide', label: tr('Go on building ({done} of {total})', { done: s.guide.done, total: s.guide.total }) };
  if (s.connections.some((c) => !c.ok)) return { id: 'blueprint', label: tr('Finish the connections') };
  if (s.problems) return { id: 'check', label: tr('See what Check found') };
  return { id: 'guide', label: tr('Build it') };
}
export function renderSteps(el, state, button) {
  const next = nextStep(state);
  button.hidden = !next;
  if (next) { button.dataset.step = next.id; if (button.textContent !== next.label) button.textContent = next.label; }
  const html = stepsOf(state).map((x) => `<li><button data-step="${x.id}"><i class="led-dot ${x.led}" aria-hidden="true"></i><span><b>${esc(x.title)}</b><small>${esc(x.text)}</small></span><svg class="ico chev"><use href="#i-chev-down"/></svg></button></li>`).join('');
  if (el.innerHTML !== html && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}
