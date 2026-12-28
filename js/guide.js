// The build guide: the design is done, now it is made for real. One step at a
// time, one thing at a time, with a picture and a box to tick, readable from
// where you solder; or the whole of it on paper. What it says comes from
// js/guide-plan.js, its drawings from js/guide-draw.js. The last step shows the
// 3D scene itself, beside its list. ctx: see the call in js/main.js.
//
// What is ticked is kept in the browser, by variant: it is the state of the
// object on the workbench, not a part of the project.
import * as THREE from 'three';
import { guidePlan, leftovers, holeName } from './guide-plan.js';
import { boardSvg, wiresSvg } from './guide-draw.js';
import { thumbnail, renderThumb, renderGroup, THUMB_PX_PER_MM } from './thumbs.js';
import { esc } from './library-ui.js';
import { tr, trn, mark, locale } from './i18n.js';

const PX = 3; // on the mat of the first step: 1 cm = 30 px, as on the home screen
const ico = (id) => `<svg class="ico"><use href="#i-${id}"/></svg>`;

export function buildGuide(ctx) {
  const { $ } = ctx, root = $('guide');
  let plan = null, step = null, cur = null, flip = false, open = false, problems = 0, lock = null, timer = 0;

  // ---------------------------------------------------------------- what is done
  const readAll = () => { try { return JSON.parse(localStorage.getItem(ctx.storeKey) || '{}'); } catch { return {}; } };
  const variant = () => ctx.variant() || 'New layout'; // a key of what is stored: never translated
  const variantName = () => ctx.variant() || tr('New layout');
  const mine = () => ({ done: {}, ...readAll()[variant()] });
  const write = (patch) => localStorage.setItem(ctx.storeKey, JSON.stringify({ ...readAll(), [variant()]: { ...mine(), ...patch } }));
  const isDone = (id) => id in mine().done;
  function tick(ids, on) {
    const done = { ...mine().done }, all = plan.steps.flatMap((s) => s.tasks);
    for (const id of ids) if (on) done[id] = all.find((t) => t.id === id)?.title ?? id; else delete done[id];
    write({ done });
  }
  const at = () => plan.steps.find((s) => s.id === step) || plan.steps[0];
  const left = (s) => s.tasks.filter((t) => !isDone(t.id));
  const undoFirst = (s) => leftovers(plan, mine().done).filter((x) => x.step === s.id);

  function build() {
    plan = guidePlan({ project: ctx.project(), env: ctx.env(), cables: ctx.cables(), openings: ctx.openings(), inside: ctx.inside(), optionsOf: ctx.optionsOf });
    problems = ctx.problems();
  }
  function progress() { // for the overview; without the cables, which take a while to route
    const [done, total] = mine().count || [0, 0];
    return done ? { done, total } : null;
  }

  // ---------------------------------------------------------------- pictures
  const thumbs = new Map();
  const wait = (key, make) => { if (!thumbs.has(key)) thumbs.set(key, Promise.resolve().then(make).catch((err) => { console.warn('guide', key, err); return null; })); return thumbs.get(key); };
  const partPic = (part, options) => {
    const set = Object.fromEntries(Object.entries(options || {}).filter(([, v]) => v && v !== 'none'));
    return Object.keys(set).length ? wait(`${part} ${JSON.stringify(set)}`, () => renderThumb(ctx.lib, part, set)) : wait(part, () => thumbnail(ctx.lib, part));
  };
  function picOf(t) {
    if (t.part) return partPic(t.part, t.options);
    const p = t.pic;
    if (!p) return null;
    return wait(JSON.stringify([p, p.board && plan.board.cols, p.board && plan.board.rows]), () => {
      if (p.board) { const { cols, rows, mm } = plan.board; return renderThumb(ctx.lib, ctx.project().parts[ctx.env().boardId].part, { layout: { cols, rows, ...(mm ? { mm } : {}), items: {} }, items: {}, nets: [] }); }
      if (p.socket) return renderGroup(ctx.femaleHeader(p.socket));
      if (p.header) return renderThumb(ctx.lib, 'components/pin-header', { pins: p.header });
      if (p.component) return renderThumb(ctx.lib, p.component === 'resistor' ? 'components/resistor' : 'components/ceramic-capacitor', p.value ? { value: p.value } : {});
      return renderGroup(wiresGroup(p.wires, p.plugs));
    });
  }
  // a few wires side by side, with their plugs
  function wiresGroup(colors, plugs) {
    const g = new THREE.Group(), gap = plugs ? 2.54 : 3.4, L = 52;
    colors.forEach((c, k) => {
      const z = (k - (colors.length - 1) / 2) * gap, bend = plugs ? 0 : Math.sin(k * 2.1) * 2.4;
      const pts = [[-L / 2, z], [-L / 4, z + bend + 1.2], [0, z - 1.2], [L / 4, z + bend + 1], [L / 2, z]].map(([x, y]) => new THREE.Vector3(x, 1.3, y));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, plugs ? 0.62 : 0.75, 10), new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.55), roughness: 0.7 })));
      for (const s of [-1, 1]) {
        const plug = s === 1 ? plugs > 0 : plugs > 1;
        const m = plug ? new THREE.Mesh(new THREE.BoxGeometry(14, 2.5, 2.44), new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.5 }))
          : new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 5, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd5d9dc, metalness: 0.8, roughness: 0.3 }));
        m.position.set(s * (L / 2 + (plug ? 6 : 2)), 1.3, z);
        g.add(m);
      }
    });
    return g;
  }
  // the pictures arrive after the page: <span data-pic="n"> are filled in place
  function fill(box, tasks, scale) {
    for (const el of box.querySelectorAll('[data-pic]')) {
      const t = tasks[el.dataset.pic];
      Promise.resolve(picOf(t)).then((p) => {
        if (!p) { el.remove(); return; }
        const k = scale / THUMB_PX_PER_MM, unit = scale > 20 ? 'mm' : 'px';
        el.innerHTML = `<img src="${p.url}" alt="" style="width:${unit === 'px' ? Math.round(p.w * k) + 'px' : ''}">`;
      });
    }
  }
  const partFigure = (id) => {
    const p = ctx.project().parts[id], i = extra.push({ part: p.part, options: ctx.optionsOf(id) }) - 1;
    return `<figure class="g-part"><span data-pic="${i}"></span><figcaption>${esc(p.label || ctx.lib.meta(p.part).name)}</figcaption></figure>`;
  };
  let extra = []; // the parts drawn beside the wires of the current task

  // ---------------------------------------------------------------- the page
  function render({ scroll = true } = {}) {
    if (!open) return;
    const s = at(), t = s.tasks.find((x) => x.id === cur) || null, scene = s.id === 'assemble';
    document.body.classList.toggle('guide-scene', scene);
    root.dataset.step = s.id;
    $('guide-steps').innerHTML = plan.steps.map((x, k) => {
      const n = x.tasks.length - left(x).length, all = n === x.tasks.length && n > 0;
      return `<button data-g-step="${x.id}" class="${x === s ? 'on' : ''} ${all ? 'all' : ''}" ${x === s ? 'aria-current="step"' : ''} title="${tr('{title}: {n} of {n2} done', { title: esc(x.title), n, n2: x.tasks.length })}"><i>${all ? ico('check') : k + 1}</i><span>${esc(x.title)}</span></button>`;
    }).join('');
    const stage = $('guide-stage'), side = $('guide-list'), top = side.scrollTop;
    root.classList.toggle('mat-only', s.id === 'gather');
    extra = [];
    if (s.id === 'gather') renderMat(stage, s);
    else {
      side.innerHTML = listHtml(s);
      stage.innerHTML = `${caption(s, t)}${scene ? '' : `<div class="g-picture">${picture(s, t)}</div>`}`;
      fill(stage, extra, 4.5);
      side.scrollTop = top;
      if (scroll) side.querySelector('li.now')?.scrollIntoView({ block: 'nearest' });
    }
    renderBar(s, t);
    if (scene) showScene(s, t);
    count();
  }
  // the box fills up as things are ticked: what is not in place yet does not hide the rest
  function showScene(s, t) {
    ctx.lookAt(t?.look || null, t?.id.startsWith('a:in') ? s.tasks.filter((x) => x.id.startsWith('a:in') && isDone(x.id)).map((x) => x.look) : null);
  }
  function count() {
    const all = plan.steps.flatMap((x) => x.tasks);
    write({ count: [all.filter((x) => isDone(x.id)).length, all.length] });
  }
  function caption(s, t) {
    const old = undoFirst(s);
    const undo = old.length ? `<div class="g-undo"><p>${ico('revert')}<span>${trn(old.length, 'The design changed since you ticked this. Take it off the real one:', 'The design changed since you ticked these. Take them off the real one:')}</span></p>${old.map((x) => `<button class="small" data-g-undo="${esc(x.id)}" title="${tr('It is off: forget it')}">${ico('check')}<span>${esc(x.title)}</span></button>`).join('')}</div>` : '';
    if (!t) {
      const all = s.tasks.length && !left(s).length;
      return `${undo}<div class="g-caption"><h2>${all ? `${tr('{title}: all done', { title: esc(s.title) })}` : s.tasks.length ? esc(s.title) : tr('Nothing to do here')}</h2><i class="g-break"></i><p>${esc(s.lead)}</p></div>`;
    }
    return `${undo}<div class="g-caption">${t.color ? `<i class="g-swatch" style="background:${esc(t.color)}"></i>` : ''}<h2>${esc(t.title)}</h2>${t.expect ? `<b class="g-expect ${t.expect.tone}">${esc(t.expect.text)}</b>` : ''}<i class="g-break"></i><p>${esc(t.note || s.lead)}</p></div>`;
  }
  function picture(s, t) {
    const b = plan.board, parts = [];
    let html = '';
    if (t?.wires?.length) {
      const [w] = t.wires, onBoard = t.wires.some((x) => x.b.hole);
      html += `<div class="g-cable">${partFigure(w.a.part ?? w.b.part)}${wiresSvg(t.wires)}${!onBoard && w.b.part ? partFigure(w.b.part) : ''}</div>`;
      if (!onBoard) return html;
    }
    if (!b) return html || parts.join('');
    const natural = t?.side || s.side || 'top', side = flip ? (natural === 'top' ? 'under' : 'top') : natural;
    const done = new Set(b.wires.filter((x) => s.id !== 'wires' ? true : isDone(x.id)).map((x) => x.id));
    // while the parts are being placed, those that are ticked are there, the others are still to come
    const placed = s.id !== 'place' ? 'all' : new Set(s.tasks.filter((x) => x.focus?.items && isDone(x.id)).map((x) => (x.focus.comp === undefined ? x.focus.items[0] : `${x.focus.items[0]}:${x.focus.comp}`)));
    return `${html}<div class="g-boardbox">${boardSvg(b, { side, focus: t?.focus, done, placed })}
      <button id="guide-flip" class="led ${side === 'under' ? 'on' : ''}" aria-pressed="${side === 'under'}" title="${tr('See the other face (F)')}">${ico('flip')}<span>${tr('Solder side')}</span><kbd>F</kbd></button></div>`;
  }
  function listHtml(s) {
    let group = null;
    const n = s.tasks.length - left(s).length;
    return `<header class="g-list-head"><h2>${esc(s.title)}</h2><span class="count">${tr('{n} of {n2}', { n, n2: s.tasks.length })}</span></header><ol>${s.tasks.map((t) => {
      const head = t.group && t.group !== group ? `<li class="g-group">${esc(group = t.group)}</li>` : '', done = isDone(t.id);
      return `${head}<li class="${t.id === cur ? 'now' : ''} ${done ? 'done' : ''}" data-task="${esc(t.id)}">
        <button class="g-tick" role="checkbox" aria-checked="${done}" aria-label="${esc(t.title)}" title="${done ? tr('Not done after all') : tr('Done')}">${ico('check')}</button>
        <button class="g-row" ${t.id === cur ? 'aria-current="true"' : ''}>${t.color ? `<i class="g-swatch" style="background:${esc(t.color)}"></i>` : ''}<span>${esc(t.title)}</span>${t.net ? `<small>${esc(tr(t.net))}</small>` : ''}${t.cut || t.expect ? `<em>${esc(t.cut ? tr(t.cut) : t.expect.text)}</em>` : ''}</button></li>`;
    }).join('')}</ol>${n ? `<button class="link" data-g="clear">${tr('Untick everything in this step')}</button>` : ''}`;
  }
  // step 1: the parts on the cutting mat, at one scale
  function renderMat(stage, s) {
    const top = stage.scrollTop, groups = [...new Set(s.tasks.map((t) => t.group))];
    stage.innerHTML = `<div class="g-caption"><h2>${s.tasks.length ? tr('Gather everything') : tr('Nothing to build yet')}</h2><i class="g-break"></i><p>${esc(s.lead)}</p></div><div class="g-mat">${groups.map((g) => `<section><h3>${esc(g)}</h3><div class="g-tiles">${s.tasks.map((t, i) => (t.group !== g ? '' : `
      <button class="g-tile ${isDone(t.id) ? 'done' : ''}" role="checkbox" aria-checked="${isDone(t.id)}" data-tile="${esc(t.id)}">
        ${t.part || t.pic ? `<span class="g-pic" data-pic="${i}"></span>` : ''}
        <span class="g-name"><i class="g-box">${ico('check')}</i><b>${t.count > 1 ? `${t.count} × ` : ''}${esc(t.title)}</b></span>${t.note ? `<small>${esc(t.note)}</small>` : ''}</button>`)).join('')}</div></section>`).join('')}</div>`;
    fill(stage, s.tasks, PX);
    stage.scrollTop = top;
  }
  function renderBar(s, t) {
    const k = plan.steps.indexOf(s), next = plan.steps[k + 1], n = left(s).length, main = $('guide-main');
    // one main action: what is on screen is done, then the next step
    const act = t && !isDone(t.id) ? ['done', tr('Done'), 'check'] : n && s.id !== 'gather' ? ['go', isDone(t?.id) ? tr('Go to the next one') : tr('Start'), ''] : next ? ['next', tr('Next step: {title}', { title: next.title }), ''] : ['close', tr('Back to the bench'), ''];
    main.dataset.g = act[0];
    main.classList.toggle('primary', act[0] === 'done' || !n || act[0] === 'go');
    main.innerHTML = `${act[2] ? ico(act[2]) : ''}<span>${esc(act[1])}</span><kbd>Enter</kbd>`;
    $('guide-prev').hidden = $('guide-next').hidden = s.id === 'gather' || s.tasks.length < 2;
    $('guide-left').textContent = !s.tasks.length ? '' : n ? tr('{n} left in this step', { n }) : tr('Nothing left in this step');
  }

  // ---------------------------------------------------------------- moving
  function goStep(id) {
    const s = plan.steps.find((x) => x.id === id) || plan.steps[0], was = document.body.classList.contains('guide-scene');
    step = s.id;
    flip = false;
    cur = s.id === 'gather' ? null : left(s)[0]?.id ?? null;
    write({ step });
    history.replaceState(null, '', `#guide=${step}`);
    $('guide-list').scrollTop = $('guide-stage').scrollTop = 0;
    render();
    if (was !== (step === 'assemble')) { ctx.sceneOn(step === 'assemble'); if (step === 'assemble') showScene(at(), at().tasks.find((t) => t.id === cur)); }
  }
  function pick(id) { cur = id; flip = false; render(); }
  function move(by) {
    const ts = at().tasks, i = ts.findIndex((t) => t.id === cur);
    if (ts.length) pick(ts[i < 0 ? (by > 0 ? 0 : ts.length - 1) : Math.min(Math.max(i + by, 0), ts.length - 1)].id);
  }
  function goLeft() { // the next one to do, after this one, else from the top
    const ts = at().tasks, i = ts.findIndex((t) => t.id === cur);
    pick([...ts.slice(i + 1), ...ts.slice(0, i + 1)].find((t) => !isDone(t.id))?.id ?? null);
  }
  function main() {
    const a = $('guide-main').dataset.g;
    if (a === 'done') { tick([cur], true); goLeft(); }
    if (a === 'go') goLeft();
    if (a === 'next') goStep(plan.steps[plan.steps.indexOf(at()) + 1].id);
    if (a === 'close') setOpen(false);
  }

  async function awake(on) { // the screen stays on while you solder
    try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { /* not allowed: never mind */ }
  }
  document.addEventListener('visibilitychange', () => { if (open && !document.hidden) awake(true); });

  function setOpen(to, o) { // a step, true (where it was left), or false
    if (!to) {
      if (!open) return;
      open = false;
      root.hidden = true;
      document.body.classList.remove('guide-open', 'guide-scene');
      history.replaceState(null, '', location.pathname + location.search);
      awake(false);
      ctx.onClose(o);
      return;
    }
    const first = !open;
    if (first) { ctx.beforeOpen(); open = true; root.hidden = false; document.body.classList.add('guide-open'); awake(true); }
    build();
    goStep(to === true ? mine().step : to);
    if (first) ctx.onOpen();
    if (first) $('guide-stage').focus({ preventScroll: true });
  }
  // the design changed under it (another browser, an agent)
  function schedule() {
    if (!open) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!open) return;
      build();
      if (!plan.steps.some((s) => s.id === step)) goStep(plan.steps[0].id);
      else { if (cur && !at().tasks.some((t) => t.id === cur)) cur = left(at())[0]?.id ?? null; render({ scroll: false }); }
    }, 400);
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) { const w = e.target.closest('[data-wire]')?.dataset.wire; if (w && step === 'wires') pick(w); return; }
    if (e.detail) b.blur(); // after the mouse, Enter means the main key again
    if (b.dataset.gStep) goStep(b.dataset.gStep);
    if (b.dataset.tile) { const id = b.dataset.tile; tick([id], !isDone(id)); render(); root.querySelector(`[data-tile="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); if (e.detail) document.activeElement.blur(); }
    if (b.dataset.gUndo) { tick([b.dataset.gUndo], false); render(); }
    const row = b.closest('[data-task]')?.dataset.task;
    if (row && b.classList.contains('g-tick')) { tick([row], !isDone(row)); render({ scroll: false }); } else if (row) pick(row);
    if (b.id === 'guide-flip') { flip = !flip; render(); }
    if (b.id === 'guide-main') main();
    if (b.id === 'guide-prev') move(-1);
    if (b.id === 'guide-next') move(1);
    if (b.id === 'guide-print') print();
    if (b.dataset.g === 'clear' && await ctx.confirm({ title: tr('Untick “{title}”?', { title: at().title }), text: tr('The boxes of this step are emptied, the others stay as they are.'), actions: [{ id: 'yes', label: tr('Untick them'), primary: true }] })) { tick(at().tasks.map((t) => t.id), false); goStep(step); }
  });
  function key(e) { // true when the guide has taken it: nothing of the workspace is on screen
    if (!open) return false;
    if (document.querySelector('dialog[open], .dialog')) return true;
    const k = e.key.toLowerCase(), onButton = e.target.closest?.('button');
    if ((e.ctrlKey || e.metaKey) && k === 'p') { e.preventDefault(); print(); return true; }
    if ((e.ctrlKey || e.metaKey) && k === 's') return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return true;
    if ('wbk?'.includes(k)) return false; // the blueprint, the perfboard, the checks, the help
    if (k === 'escape' || k === 'g') setOpen(false);
    else if ((k === 'enter' || k === ' ') && !onButton) main();
    else if (k === 'arrowdown' && step !== 'gather') move(1);
    else if (k === 'arrowup' && step !== 'gather') move(-1);
    else if (k === 'arrowright' || k === 'arrowleft') { const s = plan.steps[plan.steps.indexOf(at()) + (k === 'arrowright' ? 1 : -1)]; if (s) goStep(s.id); }
    else if (k === 'f' && plan.board && !['gather', 'assemble'].includes(step)) { flip = !flip; render(); }
    else return true;
    e.preventDefault();
    return true;
  }

  // ---------------------------------------------------------------- on paper
  const box = (id) => `<i class="p-box ${isDone(id) ? 'done' : ''}"></i>`;
  const swatch = (c) => (c ? `<i class="p-swatch" style="background:${esc(c)}"></i>` : '');
  function paperRows(tasks, cls = '') {
    let group = null;
    return `<div class="p-rows ${cls}">${tasks.map((t) => `${t.group && t.group !== group ? `<h3>${esc(group = t.group)}</h3>` : ''}<div class="p-row">${box(t.id)}<div><b>${swatch(t.color)}${t.count > 1 ? `${t.count} × ` : ''}${esc(t.expect ? tr('{a}: {b}', { a: t.title, b: t.expect.text }) : t.title)}</b>${t.wires?.length > 1 ? `<table>${t.wires.map((w) => `<tr><td>${swatch(w.color)}${esc(w.a.pin ?? w.a.text)}</td><td>${esc(w.b.hole ? holeName(w.b.hole) : w.b.text)}</td><td>${esc(w.b.hole ? w.b.pin : '')}</td></tr>`).join('')}</table>` : ''}<span>${esc(t.note)}</span></div></div>`).join('')}</div>`;
  }
  async function paper() {
    build();
    const b = plan.board, name = ctx.project().name, by = Object.fromEntries(plan.steps.map((s) => [s.id, s]));
    const head = (s) => `<header><h2>${plan.steps.indexOf(s) + 1}. ${esc(s.title)}</h2><span>${esc(name)}, ${esc(variantName())}</span></header><p class="p-lead">${esc(s.paper || s.lead)}</p>`;
    const page = (s, body, cls = '') => (s ? `<section class="p-page ${cls}">${head(s)}${body}</section>` : '');
    const el = document.createElement('div');
    el.id = 'print-guide';
    el.className = 'print-only';
    const g = by.gather, everything = b && { items: b.items.map((i) => i.id) };
    const real = b && b.w <= 180 ? `<section class="p-real"><h3>${tr('At its real size')}</h3><p>${tr('Print at 100 %, and lay the real board on it. The line is 50 mm long: measure it first.')}</p><div class="p-ruler"></div>
      <div class="p-pair"><figure>${boardSvg(b, { side: 'top', bare: true })}<figcaption>${tr('Component side')}</figcaption></figure><figure>${boardSvg(b, { side: 'under', all: true, bare: true })}<figcaption>${tr('Solder side')}</figcaption></figure></div></section>` : '';
    const shots = by.assemble ? ctx.pictures() : [];
    const wiring = ctx.blueprint();
    el.innerHTML = `<section class="p-page"><h1>${esc(name)}</h1><p class="p-sub">${tr('Build guide, {variantName},', { variantName: esc(variantName()) })} ${new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      ${problems ? `<p class="p-lead"><b>${trn(problems, 'Check found {n} thing to look at in this design when it was printed.', 'Check found {n} things to look at in this design when it was printed.')}</b></p>` : ''}
      <h2>1. ${esc(g.title)}</h2><div class="p-rows p-gather">${[...new Set(g.tasks.map((t) => t.group))].map((k) => `<h3>${esc(k)}</h3>${g.tasks.map((t, i) => (t.group !== k ? '' : `<div class="p-row">${box(t.id)}<span class="p-pic" data-pic="${i}"></span><div><b>${t.count > 1 ? `${t.count} × ` : ''}${esc(t.title)}</b><span>${esc(t.note)}</span></div></div>`)).join('')}`).join('')}</div></section>
      ${page(by.place, `${b ? boardSvg(b, { side: 'top', focus: everything }) : ''}${paperRows(by.place?.tasks || [])}${real}`)}
      ${page(by.wires, `${b ? boardSvg(b, { side: 'under', all: true }) : ''}${paperRows((by.wires?.tasks || []).map((t) => ({ ...t, note: `${tr(t.net)}, ${t.cut === 'solder' ? tr('a drop of solder') : t.cut}` })), 'p-three')}`)}
      ${page(by.cables, paperRows(by.cables?.tasks || []))}
      ${page(by.test, paperRows(by.test?.tasks || []))}
      ${page(by.assemble, `<div class="p-shots">${shots.map((x) => `<figure><img src="${x.url}" alt=""><figcaption>${esc(x.name)}</figcaption></figure>`).join('')}</div>${paperRows(by.assemble?.tasks || [], 'p-two')}`)}
      ${wiring ? `<section class="p-page p-wide">${wiring}</section>` : ''}`;
    for (const s of el.querySelectorAll('[data-pic]')) {
      const p = await picOf(g.tasks[s.dataset.pic]);
      if (p) s.innerHTML = `<img src="${p.url}" alt="" style="width:${(p.w / THUMB_PX_PER_MM) * 0.42}mm">`; // a bit less than half its size
    }
    await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    return el;
  }
  async function print() {
    const key = $('guide-print');
    key.disabled = true;
    const el = await paper().finally(() => { key.disabled = false; });
    document.getElementById('print-guide')?.remove();
    document.body.append(el);
    const title = document.title;
    document.title = tr('{name} build guide', { name: ctx.project().name });
    await document.fonts.load("12px 'Architects Daughter'").catch(() => {});
    addEventListener('afterprint', () => { el.remove(); document.title = title; }, { once: true });
    window.print();
  }

  return {
    get open() { return open; },
    get covers() { return open && step !== 'assemble'; }, // the scene is not on screen
    get step() { return open ? step : null; },
    setOpen, schedule, key, progress, print, paper,
    // for the agents: what there is to do, what is done
    read() {
      build();
      return plan.steps.map((s) => ({ step: s.id, title: s.title, tasks: s.tasks.map((t) => ({ id: t.id, title: t.expect ? tr('{a}: {b}', { a: t.title, b: t.expect.text }) : t.title, ...(t.count > 1 ? { count: t.count } : {}), ...(t.note ? { note: t.note } : {}), done: isDone(t.id) })), ...(undoFirst(s).length ? { undo: undoFirst(s).map((x) => x.title) } : {}) }));
    },
    mark(ids, on) {
      if (!plan) build();
      const all = plan.steps.flatMap((s) => s.tasks.map((t) => t.id)), un = ids.find((id) => !all.includes(id) && !isDone(id));
      if (un) throw new Error(`no task ${un} in the guide: ink.guide() lists them`);
      tick(ids, on);
      render({ scroll: false });
    },
  };
}
