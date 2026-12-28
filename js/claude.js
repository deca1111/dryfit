// Ask Claude: the panel at the top right. dryfit does not talk to Claude by
// itself: it writes the request, with what an agent needs to find this project
// and drive this page (docs/agent.md), and opens Claude Code on it, or copies
// it for any other agent. Claude starts with `python dryfit.py --welcome`, works
// through `python dryfit.py --ink` (or a browser of its own), and the page shows
// it live (js/live.js).
//
//   const claude = claudePanel(ctx)   ctx: see the call in js/main.js
//   claude.ask('propose' | 'model' | 'replace' | 'fix' | …, detail)   opens it with that request
//   claude.busy(true | false)         a command of an agent is running in the page
import { esc } from './library-ui.js';
import { tr } from './i18n.js';

const MAX = 5000; // characters a claude-cli:// link may carry

export function claudePanel(ctx) {
  const { $ } = ctx, box = $('claude-menu'), text = $('claude-text');
  let place = 'project', timer = 0; // where Claude starts: the project, or dryfit itself to add a part to its library

  const ASKS = {
    propose: { label: tr('Propose parts and wiring'), when: (s) => !s.links,
      text: () => tr('Propose the parts and the wiring for this project: {description}\nTell me what you would use and why, ask what you need to know, then put it on the blueprint.', { description: ctx.project().description || tr('(what I am building: …)') }) },
    fix: { label: tr('Fix what Check finds'), when: (s) => s.problems > 0, text: () => tr('Look at what Check finds in this project and fix it. Tell me before you change a part or a connection.') },
    arrange: { label: tr('Arrange it smaller'), when: (s) => s.parts > 1, text: () => tr('Arrange the parts so that the whole build is as small as it can be, with every cable reaching. Show me two or three layouts and save each as a variant.') },
    case: { label: tr('Draw a case around it'), when: (s) => s.parts > 1 && !s.shell, text: () => tr('Draw a case around the build, to be 3D printed: walls, the openings for what goes through, and what holds the board. Ask me how it is used first.') },
    explain: { label: tr('Explain the circuit'), when: (s) => s.links > 0, text: () => tr('Explain this circuit to me: what each connection does, and anything that looks wrong or fragile.') },
    model: { label: tr('Model a part I have'), dryfit: true, when: () => true,
      text: (d) => tr('Add a part to the dryfit library: {d}.\nFollow CONTRIBUTING.md: model it from its datasheet or from photos with a ruler, never from memory, and ask me for what is missing. Then add it to my project.', { d: d || tr('(which one: name, link to its page or datasheet)') }) },
    replace: { dryfit: true, text: (d) => tr('My project uses a stand-in for “{d}”, a plain block. Add the real part to the dryfit library (CONTRIBUTING.md: from its datasheet or from photos with a ruler, never from memory, ask me for what is missing), then put it in place of the stand-in with ink.swap, so that its connections stay.', { d }) },
  };

  const cwd = () => (place === 'dryfit' ? ctx.root() : ctx.folder());
  const page = () => `${location.origin}${location.pathname}?project=${encodeURIComponent(ctx.folder())}`;
  function request() {
    const root = ctx.root(), sep = root.includes('\\') ? '\\' : '/', port = location.port && location.port !== '8123' ? ` --port ${location.port}` : '';
    return `${text.value.trim()}

---
This is about my dryfit project "${ctx.project().name}", in ${ctx.folder()}. It is open in my browser (${page()}) and I watch what you do there.
dryfit is in ${root}. Run this first: it says what dryfit can do, how this project stands and how to change it in my page (no browser tool needed, no need to read the docs or the source):
python "${root}${sep}dryfit.py"${port} --welcome --project "${ctx.folder()}"`;
  }

  function ask(kind = null, detail = '') {
    const a = ASKS[kind];
    if (a) { text.value = a.text(detail); place = a.dryfit ? 'dryfit' : 'project'; }
    toggle(true);
    text.focus();
    const gap = text.value.indexOf('('); // what is left to fill in
    if (a && gap >= 0 && text.value.indexOf('…)', gap) > 0) text.setSelectionRange(gap, text.value.indexOf(')', gap) + 1);
    else text.setSelectionRange(text.value.length, text.value.length);
    ready();
  }
  const say = (html, kind = '') => { $('claude-said').innerHTML = html; $('claude-said').className = kind; $('claude-said').hidden = !html; };
  function ready() { const empty = !text.value.trim(); $('claude-open').disabled = $('claude-copy').disabled = empty || !ctx.server(); }
  function suggestions() {
    const s = ctx.state();
    $('claude-asks').innerHTML = Object.entries(ASKS).filter(([, a]) => a.when?.(s)).slice(0, 5).map(([k, a]) => `<button data-ask="${k}">${esc(a.label)}</button>`).join('');
  }
  function toggle(on = box.hidden) {
    if (on === !box.hidden) return;
    box.hidden = !on;
    $('claude-btn').setAttribute('aria-expanded', String(on));
    if (!on) return;
    say(ctx.server() ? '' : tr('Start dryfit with <b>python dryfit.py</b>: Claude needs it to change the project.'));
    suggestions();
    ready();
  }

  $('claude-btn').addEventListener('click', (e) => { e.stopPropagation(); toggle(); if (!box.hidden) text.focus(); });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#claude-menu, #claude-btn, .part-sheet, dialog, [data-ask-claude]')) toggle(false); });
  text.addEventListener('input', ready);
  $('claude-asks').addEventListener('click', (e) => { const k = e.target.closest('[data-ask]')?.dataset.ask; if (k) ask(k); });
  $('claude-open').addEventListener('click', () => {
    const q = request();
    if (q.length > MAX) { say(tr('The request is too long for a link ({n} characters, {MAX} at most): copy it instead.', { n: q.length, MAX }), 'warn'); return; }
    // a link the system hands to Claude Code: a terminal, with the request typed but not sent
    const a = document.createElement('a');
    a.href = `claude-cli://open?cwd=${encodeURIComponent(cwd())}&q=${encodeURIComponent(q)}`;
    a.click();
    say(`${tr('A terminal opens with the request typed in: press <b>Enter</b> there. What Claude does shows up here.')}<br><span class="muted">${tr('Nothing opened? {install} and use it once, or copy the request.', { install: `<a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noopener">${tr('Install Claude Code')}</a>` })}</span>`, 'ok');
  });
  $('claude-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(request()); say(place === 'dryfit' ? tr('Copied. Paste it to an agent that can run commands on this computer, started in the folder of dryfit.') : tr('Copied. Paste it to an agent that can run commands on this computer.'), 'ok'); }
    catch { say(tr('The browser refused to copy.'), 'warn'); }
  });

  return {
    ask, toggle, request, get open() { return !box.hidden; },
    busy(on) { clearTimeout(timer); if (on) $('claude-btn').classList.add('busy'); else timer = setTimeout(() => $('claude-btn').classList.remove('busy'), 1200); },
  };
}

// a command from an agent (python dryfit.py --ink): run in this page, its result
// is what the last line gives, or what it returns
export async function runInk(ink, code) {
  const Async = Object.getPrototypeOf(async () => {}).constructor;
  let fn;
  try { fn = new Async('ink', `return (${code.trim().replace(/;$/, '')}\n)`); } catch { fn = new Async('ink', code); }
  const r = await fn(ink);
  return r === undefined ? null : JSON.parse(JSON.stringify(r));
}
