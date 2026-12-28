// The inspection tools of the workspace: Check (what goes wrong, as a list),
// the section view with its slider, the measuring tape, the views from each
// side, and the parametric enclosures of the project. They are the interface of
// what js/agent.js does for window.ink.
//
// ctx: see the call in js/main.js.
import * as THREE from 'three';
import { checks as wiringChecks } from './wiring.js';
import { tr, trn, mark } from './i18n.js';

export function inspectionTools(ctx) {
  const { $, scene, camera, esc } = ctx;
  const ink = () => window.ink;
  const lit = (act, on) => { const b = document.querySelector(`#toolbar [data-act="${act}"], #transport [data-act="${act}"]`); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };

  // ---------------------------------------------------------------- check
  // everything that would go wrong for real: [{ level: 'bad'|'warn', group, text,
  // ids?, where?: {min, max}, go?: 'blueprint'|'board' }]
  const problems = (o) => ctx.realPose(() => findProblems(o)).filter((p) => p.level !== 'note' || o?.notes);
  function findProblems({ show = false } = {}) {
    const out = [];
    const inks = ink();
    for (const c of inks.collisions({ show })) {
      out.push({ level: 'bad', group: mark('Collisions'), text: tr('{names} goes {depth} mm into {names2}', { names: c.names[0], depth: c.depth, names2: c.names[1] }), ids: [c.a, c.b], where: c.where });
    }
    const shell = inks.enclosure();
    if (shell) for (const f of inks.fits(shell)) if (!f.fits) {
      // a switch, a button, a USB port: made to go through the wall, as long as the rest is inside
      const through = ctx.through(f.id);
      if (through && f.outside !== '100% of its corners') { out.push({ level: 'note', group: mark('Openings to make'), text: tr('{name}: {through} goes through the wall of {name2}', { name: f.name, through, name2: ctx.nameOf(shell) }), ids: [f.id], where: f.where }); continue; }
      out.push({ level: 'bad', group: mark('Enclosure'), text: tr('{name} sticks out of {name2}, or into its wall', { name: f.name, name2: ctx.nameOf(shell) }), ids: [f.id], where: f.where });
    }
    for (const t of ctx.boardWarnings()) out.push({ level: 'bad', group: mark('Perfboard'), text: t, go: 'board' });
    for (const c of inks.cables()) for (const p of c.problems || []) out.push({ level: 'warn', group: mark('Cables'), text: tr('{a}: {b}', { a: c.cable, b: p }), cable: c.cable });
    for (const c of wiringChecks(ctx.netlist())) if (!c.ok) out.push({ level: 'warn', group: mark('Connections'), text: c.text, go: 'blueprint' });
    return out;
  }
  let list = null; // on screen
  function openCheck() {
    ctx.toBench();
    ctx.openThing(null);
    ctx.select(null);
    ctx.showProperties('check');
    lit('check', true);
    list = problems({ show: true, notes: true });
    const n = list.filter((p) => p.level !== 'note').length;
    const groups = [...new Set(list.map((p) => p.group))];
    const shell = ink().enclosure();
    $('info-body').innerHTML = `
      <header class="insp-head"><span class="sec-ico check"><svg class="ico"><use href="#i-check"/></svg></span>
        <div><h2>${n ? trn(n, '{n} thing to look at', '{n} things to look at') : tr('Nothing goes wrong')}</h2>
        <p class="sub">${shell ? tr('Checked with {name} as the enclosure', { name: esc(ctx.nameOf(shell)) }) : tr('No enclosure yet: a volume with a wall is checked as one')}</p></div></header>
      ${groups.map((g) => `<h3>${tr(g)}</h3><ul class="problems">${list.map((p, i) => (p.group === g ? `<li><button data-problem="${i}" class="${p.level}"><span>${esc(p.text)}</span></button></li>` : '')).join('')}</ul>`).join('')}
      ${n ? '' : `<ul class="warnings"><li class="ok">${tr('No collision between the parts')}</li><li class="ok">${tr('Everything fits, every part is connected')}</li></ul>`}
      <div class="actions"><button data-tool-act="check"><svg class="ico"><use href="#i-reset"/></svg><span>${tr('Check again')}</span></button>${n ? `<button data-tool-act="ask" data-ask-claude title="${tr('Claude Code looks at them with you')}"><svg class="ico"><use href="#i-spark"/></svg><span>${tr('Ask Claude')}</span></button>` : ''}<button data-tool-act="uncheck"><svg class="ico"><use href="#i-close"/></svg><span>${tr('Close')}</span></button></div>`;
  }
  function closeCheck() {
    if (!list) return;
    list = null;
    lit('check', false);
    ink().clearMarks('collision');
    ink().clearMarks('check');
    ink().clearMarks('cable');
  }
  function showProblem(p) {
    if (p.go === 'blueprint') { ctx.openSheet(); return; }
    if (p.go === 'board') { ctx.openBoard(); return; }
    if (p.cable) { ink().clearMarks('cable'); ink().cables({ show: true }); return; }
    ink().clearMarks('check');
    const box = new THREE.Box3(new THREE.Vector3(...p.where.min), new THREE.Vector3(...p.where.max));
    if (p.group === 'Enclosure') ink().markZone(p.where, tr('sticks out'));
    if (p.level === 'note') ink().markZone(p.where, 'opening');
    const c = box.getCenter(new THREE.Vector3()), d = Math.max(110, box.getSize(new THREE.Vector3()).length() * 3);
    ctx.goView({ target: c, pos: c.clone().addScaledVector(camera.position.clone().sub(ctx.target()).normalize(), d) });
    ctx.lit(p.ids);
  }
  $('info').addEventListener('click', (e) => {
    const i = e.target.closest('[data-problem]')?.dataset.problem;
    if (i !== undefined && list) {
      for (const b of $('info-body').querySelectorAll('[data-problem]')) b.classList.toggle('on', b.dataset.problem === i);
      showProblem(list[i]);
    }
    const act = e.target.closest('[data-tool-act]')?.dataset.toolAct;
    if (act === 'check') openCheck();
    if (act === 'ask') ctx.askClaude();
    if (act === 'uncheck') { closeCheck(); ctx.select(null); }
  });

  // ---------------------------------------------------------------- section
  const cut = { on: false, axis: 'x', keep: '-', at: 0 };
  const plane = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd166 }));
  plane.visible = false;
  scene.add(plane);
  function range() { const b = ctx.boxOfAll(), k = cut.axis; return [Math.floor(b.min[k]) - 1, Math.ceil(b.max[k]) + 1, b]; }
  function applyCut(fromSlider = false) {
    const bar = $('section-bar');
    bar.hidden = !cut.on;
    lit('section', cut.on);
    plane.visible = cut.on;
    if (!cut.on) { ink()?.section(null); return; }
    const [lo, hi, b] = range();
    if (!fromSlider) { cut.at = Math.min(Math.max(cut.at, lo), hi); }
    const s = $('section-at');
    Object.assign(s, { min: lo, max: hi, step: 0.5 });
    s.value = cut.at;
    $('section-mm').textContent = `${Number(cut.at).toFixed(1)} mm`;
    for (const x of bar.querySelectorAll('[data-axis]')) { x.classList.toggle('on', x.dataset.axis === cut.axis); x.setAttribute('aria-pressed', String(x.dataset.axis === cut.axis)); }
    ink().section(cut.axis, cut.at, { keep: cut.keep });
    const [u, v] = ['x', 'y', 'z'].filter((k) => k !== cut.axis), m = 6;
    const pt = (a, c) => { const p = new THREE.Vector3(); p[cut.axis] = cut.at; p[u] = a; p[v] = c; return p; };
    plane.geometry.setFromPoints([pt(b.min[u] - m, b.min[v] - m), pt(b.max[u] + m, b.min[v] - m), pt(b.max[u] + m, b.max[v] + m), pt(b.min[u] - m, b.max[v] + m)]);
  }
  function setSection(on, axis = cut.axis) {
    if (on && ctx.boxOfAll().isEmpty()) { ctx.flash(tr('There is nothing to cut yet: add parts or volumes first.')); return; }
    const fresh = on && (!cut.on || axis !== cut.axis);
    cut.on = on;
    cut.axis = axis;
    if (fresh) { const [lo, hi] = range(); cut.at = (lo + hi) / 2; }
    applyCut();
  }
  $('section-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.axis) setSection(true, b.dataset.axis);
    if (b?.dataset.section === 'side') { cut.keep = cut.keep === '-' ? '+' : '-'; applyCut(); }
    if (b?.dataset.section === 'close') setSection(false);
  });
  $('section-at').addEventListener('input', (e) => { cut.at = Number(e.target.value); applyCut(true); });

  // ---------------------------------------------------------------- measuring tape
  const TAPE = tr('Click two points: the corners of the parts attract the tape. Esc puts it away.');
  let tape = false, first = null;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffc857, depthTest: false, toneMapped: false }));
  dot.renderOrder = 40;
  dot.visible = false;
  const start = dot.clone();
  const live = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc857, depthTest: false }));
  live.renderOrder = 40;
  live.frustumCulled = false;
  live.visible = false;
  scene.add(dot, start, live);
  function setTape(on) {
    tape = on;
    first = null;
    lit('measure', on);
    document.body.classList.toggle('measuring', on);
    dot.visible = start.visible = live.visible = false;
    $('bench-tip').hidden = true;
    if (on) ctx.flash(TAPE, 'ok');
    else { ink()?.clearMarks('tape'); if ($('toast').textContent === TAPE) $('toast').classList.add('hide'); }
  }
  // the point under the pointer; a corner of the mesh when one is close
  function pointAt(e) {
    const h = ctx.hitPoint(e);
    if (!h) return null;
    const pos = h.object?.geometry?.attributes.position;
    let best = h.point.clone(), bd = 0.0016 * camera.position.distanceTo(h.point) * 4;
    if (pos && pos.count < 4000) {
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(h.object.matrixWorld);
        const d = p.distanceTo(h.point);
        if (d < bd) { bd = d; best = p.clone(); }
      }
    }
    return best;
  }
  const by = (a, b) => { const d = b.clone().sub(a); return `${a.distanceTo(b).toFixed(1)} mm`; };
  function tapeMove(e) {
    const p = pointAt(e);
    dot.visible = !!p;
    if (!p) { live.visible = false; $('bench-tip').hidden = true; return; }
    dot.position.copy(p);
    dot.scale.setScalar(Math.max(0.4, camera.position.distanceTo(p) / 320));
    live.visible = !!first;
    if (!first) return;
    live.geometry.setFromPoints([first, p]);
    const d = p.clone().sub(first), tip = $('bench-tip');
    tip.hidden = false;
    tip.innerHTML = `<b>${by(first, p)}</b><span>x ${Math.abs(d.x).toFixed(1)}, y ${Math.abs(d.y).toFixed(1)}, z ${Math.abs(d.z).toFixed(1)}</span>`;
    tip.style.left = `${e.clientX + 16}px`;
    tip.style.top = `${e.clientY + 16}px`;
  }
  function tapeClick(e) {
    const p = pointAt(e);
    if (!p) return;
    if (!first) { first = p; start.position.copy(p); start.scale.copy(dot.scale); start.visible = true; return; }
    ink().measure(first.toArray(), p.toArray(), { kind: 'tape' });
    ctx.log(tr('Measured: {by}.', { by: by(first, p) }), '');
    first = null;
    start.visible = live.visible = false;
    $('bench-tip').hidden = true;
  }

  // ---------------------------------------------------------------- the enclosures of the project
  // A script of enclosures/ says its arguments in its first object: the numbers
  // of `const P = { W: 98, D: 53, …, ...args }`. A comment line `// @arg W Width`
  // gives one a name; the lines of comment at the top say what it makes.
  function readScript(text) {
    const lines = text.split('\n');
    const about = [];
    for (const l of lines) { const m = l.match(/^\/\/\s?(.*)$/); if (!m || /^\s*(Run:|@arg)|^mm;/.test(m[1])) break; about.push(m[1].trim()); }
    const names = Object.fromEntries([...text.matchAll(/^\/\/\s*@arg\s+(\w+)\s+(.+)$/gm)].map((m) => [m[1], m[2].trim()]));
    const body = text.match(/=\s*\{([\s\S]*?)\.\.\.args/)?.[1] || '';
    const args = [];
    let depth = 0;
    const flat = [...body.replace(/\/\/.*$/gm, '')].map((ch) => { if ('{['.includes(ch)) depth++; const out = depth ? ' ' : ch; if ('}]'.includes(ch)) depth--; return out; }).join('');
    for (const m of flat.matchAll(/(?:^|[,\s])([A-Za-z_]\w*)\s*:\s*(-?\d+(?:\.\d+)?)\s*(?=,|$)/g)) args.push({ key: m[1], value: Number(m[2]), name: names[m[1]] || m[1] });
    const named = args.filter((a) => names[a.key]);
    return { about: about.join(' '), args: named.length ? [...named, ...args.filter((a) => !names[a.key]).map((a) => ({ ...a, more: true }))] : args };
  }
  const titleOf = (file) => { const n = file.replace(/\.js$/, '').replace(/[-_]+/g, ' '); return n[0].toUpperCase() + n.slice(1); };
  async function listScripts() {
    let files = [];
    try { files = await ctx.store.listScripts(); } catch { /* an older dryfit.py */ }
    $('encl-box').hidden = !files.length;
    $('encl-list').innerHTML = files.map((f) => `<button data-script="${esc(f)}" title="${tr('Set its sizes and build it')}"><svg class="ico"><use href="#i-ruler"/></svg><span>${esc(titleOf(f))}</span></button>`).join('');
  }
  let script = null;
  const lastArgs = () => { try { return JSON.parse(localStorage.getItem(ctx.argsKey) || '{}'); } catch { return {}; } };
  async function openScript(file) {
    const text = await ctx.store.readText(`enclosures/${file}`);
    if (text === null) { ctx.flash(tr('enclosures/{file} is gone.', { file })); return; }
    const s = readScript(text), was = lastArgs()[file] || {};
    ctx.select(null);
    ctx.showProperties('script');
    script = { file, ...s };
    const field = (a) => `<label class="num"><span>${esc(a.name)}</span><input type="number" step="any" data-arg="${esc(a.key)}" value="${was[a.key] ?? a.value}" title="${tr('{key}, {value} in the script', { key: esc(a.key), value: a.value })}"></label>`;
    const main = s.args.filter((a) => !a.more), more = s.args.filter((a) => a.more);
    $('info-body').innerHTML = `
      <header class="insp-head"><span class="sec-ico volumes"><svg class="ico"><use href="#i-ruler"/></svg></span><div><h2>${esc(titleOf(file))}</h2><p class="sub">${tr('Parametric enclosure')}</p></div></header>
      ${s.about ? `<p class="script-about">${esc(s.about)}</p>` : ''}
      ${main.length ? `<div class="nums">${main.map(field).join('')}</div>` : `<p class="muted small">${tr('This script has no number to set.')}</p>`}
      ${more.length ? `<details class="insp-about"><summary><span>${tr('Other dimensions')}</span><svg class="ico chev"><use href="#i-chev-down"/></svg></summary><div class="nums">${more.map(field).join('')}</div></details>` : ''}
      <button class="wide primary" data-script-act="build"><svg class="ico"><use href="#i-ruler"/></svg><span>${tr('Build it')}</span></button>
      <p class="hint-line"><svg class="ico"><use href="#i-bulb"/></svg><span>${tr('It draws its volumes again and puts the parts in their place, in millimetres. Ctrl+Z goes back.')}</span></p>`;
  }
  async function build() {
    const args = {};
    for (const i of $('info-body').querySelectorAll('[data-arg]')) {
      const v = Number(i.value), a = script.args.find((x) => x.key === i.dataset.arg);
      if (i.value.trim() !== '' && Number.isFinite(v) && v !== a.value) args[a.key] = v;
    }
    const { file } = script, b = $('info-body').querySelector('[data-script-act]');
    b.disabled = true;
    try {
      await ink().run(`enclosures/${file}`, args);
      localStorage.setItem(ctx.argsKey, JSON.stringify({ ...lastArgs(), [file]: args }));
      ctx.record();
      const n = problems().length;
      ctx.flash(n ? trn(n, '{name} built: {n} thing to look at, press Check.', '{name} built: {n} things to look at, press Check.', { name: titleOf(file) }) : tr('{titleOf} built, and nothing goes wrong.', { titleOf: titleOf(file) }), n ? 'warn' : 'ok');
    } catch (err) { console.warn(err); ctx.flash(tr('The script stopped: {error}. Ctrl+Z goes back.', { error: err.message })); }
    await openScript(file);
  }
  $('encl-list').addEventListener('click', (e) => { const f = e.target.closest('[data-script]')?.dataset.script; if (f) { ctx.closeLibrary(); openScript(f); } });
  $('info').addEventListener('click', (e) => { if (e.target.closest('[data-script-act="build"]')) build(); });
  $('info').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.arg !== undefined) build(); });

  return {
    problems, openCheck, closeCheck, listScripts, openScript, setSection, setTape,
    get checking() { return !!list; }, get measuring() { return tape; }, get cutting() { return cut.on; },
    refreshCut() { if (cut.on) { if (ctx.boxOfAll().isEmpty()) setSection(false); else applyCut(); } },
    tapeMove, tapeClick,
    // Esc: true when a tool was put away
    escape() {
      if (tape) { if (first) { first = null; start.visible = live.visible = false; $('bench-tip').hidden = true; } else setTape(false); return true; }
      if (list) { closeCheck(); ctx.select(null); return true; }
      if (cut.on) { setSection(false); return true; }
      return false;
    },
  };
}
