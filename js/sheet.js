// The blueprint: an A4 drawing of the connections that lies on the desk,
// behind the mat. Open it (W, or a click on it) and the camera comes to rest
// above it: pins are connected on paper, and the 3D scene follows. The drawing
// comes from js/sheet-draw.js, the connections from js/wiring.js.
//
// On the desk it is a texture; open, the same SVG lies exactly over it, sharp
// and clickable. ctx: see the call in js/main.js.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { netlist, connect, disconnect, checks, pinName, titleOf, setLabel, labelled } from './wiring.js';
import { PAGE, THEMES, arrange, route, freeze, turned, tidied, limits, svg } from './sheet-draw.js';
import { tr, trn, listText } from './i18n.js';

const THEME_KEY = 'dryfit-sheet-theme';
const FONT_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/architects-daughter@5/files/architects-daughter-latin-400-normal.woff2';
const POSE = { x: 78, z: -268, turn: 0.035 }; // on the desk (mm), a little askew
const TEX_W = 2048;
const FOV = 38 * Math.PI / 180;
const ZOOM = { max: 6, step: 1.4, near: 62 }; // near: the orbit controls keep the camera 60 mm away

export function wiringSheet(ctx) {
  const { $, scene, camera } = ctx;
  let theme = localStorage.getItem(THEME_KEY) === 'paper' ? 'paper' : 'blueprint';
  let model = null; // { nl, plan, art, info }: what is drawn
  let open = false, landed = false, back = null;
  let armed = null; // the pin a connection starts from
  let picked = null; // { node, pin? }: the connection that is selected
  let drag = null;
  const look = { zoom: 1, x: 0, y: 0 }; // 1 = the whole page; the point in the middle, from the centre of the page (mm)

  // ---------------------------------------------------------------- on the desk
  const group = new THREE.Group();
  group.position.set(POSE.x, -1, POSE.z);
  group.rotation.y = POSE.turn;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = Math.round((TEX_W * PAGE.h) / PAGE.w);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = ctx.anisotropy;
  const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE.w, PAGE.h), new THREE.MeshStandardMaterial({ map: tex, color: 0xc9ccd2, roughness: 0.95, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  page.rotation.x = -Math.PI / 2;
  page.position.y = 0.3;
  page.receiveShadow = true;
  group.add(page, pencil());
  const tag = document.createElement('div');
  tag.className = 'label';
  tag.textContent = tr('Blueprint');
  tag.addEventListener('pointerdown', (e) => { e.stopPropagation(); setOpen(true); });
  const tagObj = new CSS2DObject(tag);
  tagObj.position.set(0, 6, PAGE.h / 2 - 4);
  group.add(tagObj);
  scene.add(group);

  function pencil() {
    const g = new THREE.Group();
    const std = (color, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness });
    const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); };
    add(new THREE.CylinderGeometry(3.6, 3.6, 120, 6), std(0x2456b8), 0);
    add(new THREE.CylinderGeometry(3.6, 3.6, 5, 6), std(0xf0ede5), -62.5);
    add(new THREE.CylinderGeometry(1.1, 3.6, 13, 6), std(0xd9b27c, 0.8), 66.5);
    add(new THREE.CylinderGeometry(0.1, 1.1, 5, 6), std(0x1f4fa8), 75.5);
    g.rotation.set(Math.PI / 2, 0, 0.35, 'YXZ');
    g.position.set(PAGE.w / 2 + 22, 3.4, 18);
    return g;
  }

  // ---------------------------------------------------------------- the drawing
  let fontCss = ''; // the lettering, inside the SVG: an image cannot load a font
  const font = fetch(FONT_URL).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((buf) => {
    let s = '';
    for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
    fontCss = `@font-face{font-family:'Architects Daughter';src:url(data:font/woff2;base64,${btoa(s)}) format('woff2')}`;
  }).catch(() => { /* offline: a handwriting font of the system */ });

  const cm = (v) => `${Math.round(v) / 10} cm`;
  // the cables as a shopping list: the harnesses one by one, the soldered wires together
  function cableInfo() {
    const list = ctx.cables(), out = [];
    const soldered = list.filter((c) => c.type === 'solder');
    for (const c of list) {
      if (soldered.includes(c)) continue;
      const from = c.ends.flat().map((r) => r[0]).find((id) => id !== ctx.boardId);
      const n = c.ends.length;
      out.push({ n: out.length + 1, name: c.name, ok: !/extension/.test(c.buy || ''), from,
        text: /extension/.test(c.buy || '') ? trn(n, '{n} wire: {cm}, too long without an extension', '{n} wires: {cm}, too long without an extension', { cm: cm(c.mm) })
          : c.buy ? trn(n, '{n} wire: buy {size} cm (needs {cm})', '{n} wires: buy {size} cm (needs {cm})', { size: c.buy.match(/(\d+) cm/)[1], cm: cm(c.mm) })
            : trn(n, '{n} wire: cut {size} cm', '{n} wires: cut {size} cm', { size: c.cut.match(/\d+/)[0] }) });
    }
    if (soldered.length) {
      const all = soldered.reduce((s, c) => s + c.mm, 0), n = soldered.length;
      out.push({ n: out.length + 1, name: tr('Soldered wire'), ok: true, text: trn(n, '{n} piece, {all} in all, longest {most}', '{n} pieces, {all} in all, longest {most}', { all: cm(all), most: cm(Math.max(...soldered.map((c) => c.mm))) }) });
    }
    const wrong = [...new Set(list.flatMap((c) => c.brief.map((p) => tr('{a}: {b}', { a: c.name, b: p }))))].map((text) => ({ ok: false, text }));
    return { cables: out, problems: wrong, count: list.length };
  }
  function build() {
    const pr = ctx.project();
    const nl = netlist(pr, ctx.env());
    const plan = arrange(nl, pr.sheet?.blocks);
    const art = route(nl, plan);
    const { cables, problems, count } = cableInfo();
    const list = [...checks(nl), ...problems];
    if (count && !problems.length) list.push({ ok: true, text: tr('Every cable can reach') });
    model = { nl, plan, art, info: { title: pr.name, variant: ctx.variant(), board: ctx.boardText(), cables, checks: list } };
  }
  const draw = (o = {}) => svg(model.nl, model.plan, model.art, { theme, info: model.info, ...o });

  let last = '', timer = 0, job = 0;
  function refresh() {
    clearTimeout(timer);
    timer = 0;
    if (drag?.block) { schedule(); return; }
    build();
    const flat = draw();
    if (flat === last) return;
    last = flat;
    if (open) mountSvg();
    if (open && model.nl.blocks.length && hint.textContent === tr('The page is empty: add the parts you want to connect.')) say();
    paint();
  }
  // many changes in a row (a part being dragged): one drawing at the end
  function schedule() { clearTimeout(timer); timer = setTimeout(refresh, open ? 30 : 400); }
  async function paint() {
    const mine = ++job;
    await font;
    if (mine !== job) return;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([draw({ css: fontCss })], { type: 'image/svg+xml' }));
    img.src = url;
    try { await img.decode(); } catch (err) { console.warn('blueprint', err); return; } finally { URL.revokeObjectURL(url); }
    if (mine !== job) return;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- open, close
  const view = $('sheet-view'), paper = $('sheet-paper'), pop = $('sheet-pop'), hint = $('sheet-hint');
  // the free part of the window, between the top bar and the sheet's own bar,
  // beside the library when it is open
  function room() {
    const top = $('topbar').getBoundingClientRect().bottom + 12;
    const bottom = $('sheet-bar').getBoundingClientRect().top - 12;
    const left = ctx.libraryOpen() ? $('library').getBoundingClientRect().right + 12 : 14;
    return { x: left, y: top, w: Math.max(200, innerWidth - left - 14), h: Math.max(120, bottom - top) };
  }
  const fitScale = (r) => Math.min(r.w / PAGE.w, r.h / PAGE.h); // px per mm, the whole page in the room
  const height = (scale) => innerHeight / (2 * scale * Math.tan(FOV / 2));
  function above() { // the camera straight above, the page filling the room (or closer, on a part of it)
    const r = room(), fit = fitScale(r);
    look.zoom = Math.max(1, Math.min(look.zoom, ZOOM.max, height(fit) / ZOOM.near));
    const scale = fit * look.zoom, d = height(scale);
    for (const [k, page, free] of [['x', PAGE.w, r.w], ['y', PAGE.h, r.h]]) { // no further than the edge of the page
      const most = Math.max(0, (page - free / scale) / 2);
      look[k] = Math.min(Math.max(look[k], -most), most);
    }
    const target = group.localToWorld(new THREE.Vector3(look.x, 0.3, look.y));
    return { target, pos: target.clone().add(new THREE.Vector3(Math.sin(POSE.turn) * 0.01, d, Math.cos(POSE.turn) * 0.01)) };
  }
  const centre = () => { const r = room(); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
  // fly: false when the camera goes somewhere else at once (the perfboard)
  function setOpen(on, { fly = true } = {}) {
    if (on === open) return;
    open = on;
    if (on) {
      ctx.beforeOpen();
      back = { pos: camera.position.clone(), target: ctx.target().clone() };
    }
    landed = false;
    Object.assign(look, { zoom: 1, x: 0, y: 0 });
    document.body.classList.toggle('sheet-open', on);
    view.classList.remove('landed');
    view.hidden = !on;
    start.hidden = true;
    $('sheet-bar').classList.remove('blank');
    cancel();
    if (on) { refresh(); mountSvg(); say(); }
    if (!on) ctx.closeLibrary();
    ctx.onOpen();
    if (!on && !fly) ctx.jump(back);
    ctx.fly(on ? above() : back, () => { if (open) land(); });
    if (!on) back = null;
  }
  function land() { // the sharp page over the texture
    landed = true;
    place();
    view.classList.add('landed');
    begin();
  }
  function place() {
    page.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    const at = (x, y) => { const p = new THREE.Vector3(x, y, 0).applyMatrix4(page.matrixWorld).project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; };
    const [x0, y0] = at(-PAGE.w / 2, PAGE.h / 2), [x1, y1] = at(PAGE.w / 2, -PAGE.h / 2);
    Object.assign(paper.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  }
  function resize() { if (open && landed) { aim(); begin(); } }

  // ---- zoom: the camera comes closer, the drawing follows it ----
  function aim() {
    if (!armed) pop.hidden = true; // the names to connect to do not depend on where the page is
    ctx.jump(above());
    place();
    zoomBar();
  }
  // at: the point of the window that stays where it is (default: the middle)
  function zoomBy(k, at = centre()) {
    if (!landed || !model.nl.blocks.length) return;
    const c = centre(), fit = fitScale(room());
    const x = look.x + (at.x - c.x) / (fit * look.zoom), y = look.y + (at.y - c.y) / (fit * look.zoom);
    look.zoom *= k;
    above(); // the zoom within its limits
    look.x = x - (at.x - c.x) / (fit * look.zoom);
    look.y = y - (at.y - c.y) / (fit * look.zoom);
    aim();
  }
  function panBy(dx, dy) { // px, the way the page goes
    const scale = fitScale(room()) * look.zoom;
    look.x -= dx / scale;
    look.y -= dy / scale;
    aim();
  }
  function zoomBar() {
    const b = (k) => $('sheet-bar').querySelector(`[data-sheet="${k}"]`);
    b('zoom-fit').textContent = `${Math.round(look.zoom * 100)}%`;
    b('zoom-fit').disabled = b('zoom-out').disabled = look.zoom < 1.001;
    b('zoom-in').disabled = look.zoom > Math.min(ZOOM.max, height(fitScale(room())) / ZOOM.near) - 0.001;
    view.classList.toggle('zoomed', look.zoom > 1.001);
  }
  function mountSvg() {
    paper.innerHTML = draw({ live: true });
    show();
  }

  // ---------------------------------------------------------------- the pen
  const over = () => paper.querySelector('.over');
  const el = (attr, v) => [...paper.querySelectorAll(`[${attr}]`)].filter((e) => e.getAttribute(attr) === v);
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function toPage(e) { // the pointer, in the units of the drawing
    const m = paper.querySelector('.drawing').getScreenCTM().inverse();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  }
  function show() { // what is hovered or selected stands out
    if (!open) return;
    bar();
    if (landed) begin();
    for (const g of paper.querySelectorAll('[data-node]')) {
      const same = !!picked?.node && g.dataset.node === picked.node.id, me = !picked?.pin || !g.dataset.sym || g.dataset.sym === picked.pin;
      g.classList.toggle('hot', same && me);
      g.classList.toggle('kin', same && !me); // the other pins of the same name
    }
    for (const g of paper.querySelectorAll('[data-body]')) g.classList.toggle('chosen', picked?.block === g.dataset.body);
    for (const c of paper.querySelectorAll('[data-dot]')) c.classList.toggle('armed', c.dataset.dot === armed);
    view.classList.toggle('drawing-wire', !!armed);
  }
  function rubber(e) {
    const s = model.art.spots.get(armed), p = toPage(e);
    over().innerHTML = `<path class="rubber" d="M${s.x} ${s.y}L${p.x} ${p.y}"/>${tip(at(e))}`;
  }
  // the ends of a symbol have no name on the page: it shows under the pointer
  function tip(t) {
    const name = t?.dataset.tip, s = name && model.art.spots.get(t.dataset.pin);
    if (!s) return '';
    const w = name.length * 1.9 + 2.4;
    return `<g class="tip"><rect x="${s.x + 1.6}" y="${s.y - 6.4}" width="${w}" height="4.8" rx="1"/><text x="${s.x + 1.6 + w / 2}" y="${s.y - 2.9}" font-size="3.3" text-anchor="middle">${esc(name)}</text></g>`;
  }
  // the empty page: a circuit to start from, one's own parts, or Claude
  const start = $('sheet-start');
  let drawn = false;
  function begin() {
    start.hidden = !open || !!model.nl.blocks.length || Object.keys(ctx.project().parts).length > 0 || !ctx.canStart() || ctx.libraryOpen();
    $('sheet-bar').classList.toggle('blank', !start.hidden);
    if (start.hidden) return;
    start.className = `ws-${theme}`;
    const box = paper.getBoundingClientRect();
    Object.assign(start.style, { left: `${box.left + box.width / 2}px`, top: `${box.top + box.height * 0.03}px`, width: `${box.width * 0.92}px`, maxHeight: `${box.height * 0.94}px` });
    if (drawn) return;
    drawn = true;
    const about = ctx.project().description;
    start.innerHTML = `<h2>${esc(ctx.project().name)}</h2>${about ? `<p class="about">${esc(about)}</p>` : ''}
      <h3>${tr('Start from a circuit that works, then change it')}</h3>
      <div class="starters">${ctx.starters.map((s) => `<button data-starter="${s.id}"><span class="pics"></span><b>${esc(s.name)}</b><small>${esc(s.text)}</small></button>`).join('')}</div>
      <h3>${tr('Or from your own parts')}</h3>
      <div class="others"><button data-begin="parts">${'<svg class="ico"><use href="#i-bin"/></svg>'}<span><b>${tr('Pick them in the library')}</b><small>${tr('A part that is not there can be made from its size and its pins.')}</small></span></button>
        <button data-begin="claude" data-ask-claude>${'<svg class="ico"><use href="#i-spark"/></svg>'}<span><b>${tr('Ask Claude to propose some')}</b><small>${about ? tr('From what you are building.') : tr('Tell it what you are building.')}</small></span></button></div>`;
    for (const s of ctx.starters) ctx.pictures(s).then((ts) => {
      const wide = start.querySelector('.pics').clientWidth - 8 * (ts.length - 1); // on one line, all at the same scale
      const k = Math.min(1.25 / 6, wide / ts.reduce((n, t) => n + t.w, 0));
      start.querySelector(`[data-starter="${s.id}"] .pics`).innerHTML = ts.map((t) => `<img src="${t.url}" alt="" width="${Math.floor(t.w * k)}">`).join('');
    }).catch(() => {});
  }
  start.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.begin === 'parts') ctx.addPart();
    if (b.dataset.begin === 'claude') ctx.askClaude();
    if (b.dataset.starter) { start.inert = true; await ctx.start(b.dataset.starter); start.inert = false; refresh(); }
  });
  // one main action: the parts and their connections, then the bench
  function bar() {
    const linked = model.nl.nodes.some((n) => n.pins.length > 1) && checks(model.nl).every((c) => c.ok);
    const b = (k) => $('sheet-bar').querySelector(`[data-sheet="${k}"]`);
    b('add').classList.toggle('primary', !linked && !ctx.libraryOpen());
    b('next').classList.toggle('primary', linked);
    b('next').hidden = b('tidy').hidden = b('print').hidden = $('sheet-zoom').hidden = !model.nl.blocks.length;
    if (landed && !model.nl.blocks.length && look.zoom > 1) { look.zoom = 1; aim(); } // the last part is gone
    zoomBar();
  }
  function say(text) {
    hint.textContent = text || (model?.nl.blocks.length ? tr('Click a pin, then the pin it goes to. Click a line or a part to see it or remove it.') : tr('The page is empty: add the parts you want to connect.'));
  }
  const goes = (key) => {
    const others = (model.nl.nodeOf.get(key)?.pins || []).filter((k) => k !== key);
    if (!others.length) return '';
    return others.length > 2 ? tr('{n} other pins', { n: others.length }) : listText(others.map((k) => pinName(model.nl, k)));
  };
  function cancel() {
    armed = picked = null;
    drag = null;
    pop.hidden = true;
    if (paper.firstChild) { over().innerHTML = ''; show(); }
    say();
  }
  function arm(key) {
    cancel();
    armed = key;
    show();
    const g = goes(key);
    names();
    say(g ? tr('{pin}, connected to {g}. Click another pin to add it, or press Delete to disconnect it.', { pin: pinName(model.nl, key), g }) : tr('{pin}: click the pin it goes to, Esc to give up.', { pin: pinName(model.nl, key) }));
  }
  // the labels, the supplies and the ground a pin can be connected to without going to them
  function names() {
    const mine = model.nl.nodeOf.get(armed);
    const list = model.nl.nodes.filter((n) => n.apart && n !== mine).sort((a, b) => !!a.label - !!b.label);
    if (!list.length) return;
    pop.innerHTML = `<h3>${tr('Or connect it by name')}</h3><div class="names">${list.map((n) => `<button data-join="${esc(n.pins[0])}" title="${esc(n.pins.slice(0, 4).map((k) => pinName(model.nl, k)).join(', '))}">${esc(titleOf(n))}</button>`).join('')}</div>`;
    pop.hidden = false;
    const b = $('sheet-bar').getBoundingClientRect(), w = pop.getBoundingClientRect();
    Object.assign(pop.style, { left: `${Math.max(10, b.left + b.width / 2 - w.width / 2)}px`, top: `${b.top - w.height - 10}px` });
  }
  // one edit of the project; the blocks stay where they are from now on
  async function edit(fn) {
    const kept = freeze(model.plan);
    cancel();
    try {
      const done = await ctx.edit((pr, env) => {
        pr.sheet = { ...pr.sheet, blocks: kept };
        return fn(pr, env);
      });
      if (done?.text) { say(`${done.text}.`); ctx.log(done.text); }
    } catch (err) {
      ctx.flash(`${err.message[0].toUpperCase()}${err.message.slice(1)}.`);
    }
    refresh();
  }
  const join = (a, b) => edit((pr, env) => connect(pr, env, a, b));
  // ---- the card of a part ----
  function pickBlock(key, e) {
    cancel();
    const b = model.plan.get(key)?.block;
    if (!b) return;
    picked = { block: key };
    show();
    const on = b.pins.filter((p) => (model.nl.nodeOf.get(p.key)?.pins.length || 0) > 1).length;
    pop.innerHTML = `<h3>${esc(b.whole ? `${b.label}, ${b.text[1]}` : b.label)}</h3>
      <p class="muted small">${b.onBoard ? `${tr('On the perfboard.')} ` : ''}${trn(on, '{n} of its {all} pins connected', '{n} of its {all} pins connected', { all: b.pins.length })}</p>
      ${b.sym ? `<button class="wide" data-turn title="${tr('A quarter turn')}">${tr('Turn it')} <kbd>R</kbd></button>` : ''}
      <button class="wide" data-remove title="${tr('Out of the project, with its connections')}">${b.whole ? tr('Remove the whole block') : tr('Remove this part')} <kbd>Del</kbd></button>`;
    card(e);
    say(b.sym ? tr('{name}: drag it to move it on the page, R turns it.', { name: b.label }) : tr('{name}: drag it to move it on the page.', { name: b.label }));
  }
  // the card stays for another turn; quick presses wait for each other
  let turns = Promise.resolve();
  function turnBlock() {
    const key = picked.block;
    turns = turns.then(async () => {
      build();
      if (!model.plan.has(key)) return;
      const kept = { ...freeze(model.plan), [key]: turned(model.plan.get(key)) };
      await ctx.edit((pr) => { pr.sheet = { ...pr.sheet, blocks: kept }; });
      refresh();
    }).catch((err) => ctx.flash(`${err.message}.`));
  }
  function card(e) {
    pop.hidden = false;
    const r = pop.getBoundingClientRect();
    pop.style.left = `${Math.min(Math.max(10, e.clientX - r.width / 2), innerWidth - r.width - 10)}px`;
    pop.style.top = `${Math.min(Math.max(70, e.clientY + 18), innerHeight - r.height - 80)}px`;
  }
  function removeBlock() {
    const { block } = model.plan.get(picked.block);
    cancel();
    ctx.remove(block).then(refresh);
  }
  const cutPin = (key) => edit((pr, env) => disconnect(pr, env, key));

  // ---- the card of a connection ----
  function pick(id, pin, e, { rename = false } = {}) {
    cancel();
    const node = model.nl.nodes.find((n) => n.id === id);
    if (!node) return;
    picked = { node, pin };
    show();
    const { nl } = model, two = node.pins.length === 2;
    const how = [];
    const wires = node.wires.map((i) => ctx.project().wires[i]);
    const kinds = { ribbon: tr('ribbon cable'), dupont: tr('Dupont wire'), solder: tr('soldered wire') };
    const names = [...new Set(wires.map((w) => kinds[w.kind] || w.kind))];
    if (wires.length) how.push(wires.length > 1 ? tr('{n} wires ({kinds})', { n: wires.length, kinds: names.join(', ') }) : names[0]);
    if (node.links.length || node.pins.some((k) => k[0] === '@')) how.push(tr('soldered under the perfboard'));
    const rows = [...node.pins].sort((a, b) => (b === pin) - (a === pin));
    pop.innerHTML = `<h3>${two ? tr('Connection') : esc(node.kind === 'ground' ? titleOf(node) : node.name)}</h3>
      <ul>${rows.map((k) => `<li${k === pin ? ' class="me"' : ''}><span>${esc(nl.pins.get(k).block.label)}</span><b>${esc(nl.pins.get(k).pin)}</b>${two ? '' : `<button class="cap-icon" data-cut="${esc(k)}" title="${tr('Disconnect this pin')}" aria-label="${esc(tr('Disconnect {pin}', { pin: pinName(nl, k) }))}"><svg class="ico"><use href="#i-close"/></svg></button>`}</li>`).join('')}</ul>
      ${how.length ? `<p class="muted small">${esc(how.join(', '))}</p>` : ''}
      ${node.kind === 'ground' ? '' : node.apart ? `<label class="name"><span>${tr('Name')}</span><input class="text" data-name maxlength="24" value="${esc(node.title)}" autocomplete="off" spellcheck="false"></label>` : ''}
      ${node.kind === 'ground' || (node.symbol && !node.label) ? '' : node.label
        ? `<button class="wide" data-lines>${node.symbol ? tr('Its own name again') : tr('Show as a line')}</button>`
        : `<button class="wide" data-label title="${tr('A name at each pin instead of the line; the connection stays the same')}">${tr('Show as a label')}</button>`}
      ${two || pin ? `<button class="wide" data-cut="${esc(pin || node.pins[0])}">${two ? tr('Remove this connection') : esc(tr('Disconnect {pin}', { pin: pinName(nl, pin) }))} <kbd>Del</kbd></button>` : ''}`;
    card(e);
    say(two ? tr('{a} to {b}.', { a: pinName(nl, node.pins[0]), b: pinName(nl, node.pins[1]) }) : tr('{n} pins together: {name}.', { n: node.pins.length, name: titleOf(node) }));
    if (rename) pop.querySelector('[data-name]')?.select();
  }
  // a name at each pin instead of lines; name: undefined for a first one, null for lines
  async function label(name) {
    const { node, pin } = picked, box = pop.getBoundingClientRect(), key = pin || node.pins[0];
    if (name !== undefined && name !== null) {
      name = name.trim().replace(/\s+/g, ' ');
      if (!name || name === node.title) { cancel(); return; }
    }
    const taken = name ? labelled(model.nl, name).find((n) => n !== node) : null;
    if (taken) { // the same name is the same connection: that changes the wiring
      const go = await ctx.confirm({ title: tr('Connect them together?'),
        text: tr('{name} is already the name of {pins}. Pins with the same name are connected: this one would join them.', { name: titleOf(taken), pins: taken.pins.slice(0, 3).map((k) => pinName(model.nl, k)).join(', ') + (taken.pins.length > 3 ? '…' : '') }),
        actions: [{ id: 'yes', label: tr('Connect them'), primary: true }] });
      if (go !== 'yes') return;
    }
    await edit((pr, env) => setLabel(pr, env, key, name, { merge: !!taken }));
    const now = model.nl.nodeOf.get(key);
    if (name === undefined && now?.label && open && !armed && !picked) pick(now.id, pin, { clientX: box.left + box.width / 2, clientY: box.top - 18 }, { rename: true });
  }
  pop.addEventListener('keydown', (e) => {
    if (!e.target.matches('[data-name]')) return;
    if (e.key === 'Enter') { e.preventDefault(); label(e.target.value); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  });
  pop.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.cut) cutPin(d.cut);
    else if (d.join && armed) join(armed, d.join);
    else if ('remove' in d) removeBlock();
    else if ('turn' in d) turnBlock();
    else if ('label' in d) label();
    else if ('lines' in d) label(null);
  });
  // a pin, or a label: its name is as good as a pin of the same connection
  const endAt = (t) => t?.dataset.pin || (t?.dataset.pinOf && model.nl.nodeOf.get(t.dataset.pinOf)?.pins[0]);

  // ---- pointer ----
  const at = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#sheet-paper [data-pin], #sheet-paper [data-wire], #sheet-paper [data-block]');
  view.addEventListener('pointerdown', (e) => {
    if (e.button === 1 && landed && !drag && !e.target.closest('#sheet-pop, #sheet-start')) { e.preventDefault(); drag = { pan: true, x: e.clientX, y: e.clientY }; return; }
    if (e.button !== 0 || !landed || e.target.closest('#sheet-pop, #sheet-start')) return;
    if (e.target.closest('[data-open-board]')) { ctx.openBoard(); return; }
    e.preventDefault();
    const t = at(e), key = t?.dataset.pin;
    if (armed && !key && endAt(t)) { join(armed, endAt(t)); return; }
    if (key) {
      if (armed && armed !== key) { join(armed, key); return; }
      if (armed === key) { cancel(); return; }
      arm(key);
      drag = { from: key, x: e.clientX, y: e.clientY };
      return;
    }
    if (look.zoom > 1 && !t) { // the bare page: drag it; a mere click lets go of what is held
      drag = { pan: true, click: true, x: e.clientX, y: e.clientY };
      return;
    }
    if (armed) { cancel(); return; }
    if (t?.dataset.wire) { pick(t.dataset.wire, t.dataset.pinOf, e); return; }
    cancel();
    if (t?.dataset.block) {
      const p = model.plan.get(t.dataset.block);
      drag = { block: t.dataset.block, x: e.clientX, y: e.clientY, from: toPage(e), home: [p.x, p.y], moved: false };
    }
  });
  addEventListener('pointermove', (e) => {
    if (!open || !landed) return;
    if (drag?.pan) {
      if (!e.buttons) { drag = null; view.classList.remove('panning'); return; } // released out of the window
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      view.classList.add('panning');
      panBy(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (armed) rubber(e);
      return;
    }
    if (drag?.block) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      const p = toPage(e), it = model.plan.get(drag.block), l = limits(model.plan, model.art), [hx, hy] = drag.home;
      const within = (v, lo, hi, home) => Math.round(Math.min(Math.max(v, Math.min(lo, home)), Math.max(hi, home)) / 2) * 2;
      drag.at = [within(hx + p.x - drag.from.x, l.x0, l.x1 - it.w, hx), within(hy + p.y - drag.from.y, l.y0, l.y1 - it.h, hy)];
      const by = `translate(${drag.at[0] - drag.home[0]} ${drag.at[1] - drag.home[1]})`;
      for (const g of [...el('data-body', drag.block), ...el('data-words', drag.block)]) g.setAttribute('transform', by);
      const mine = new Set(it.pins);
      for (const g of paper.querySelectorAll('[data-node]')) {
        const n = model.nl.nodes.find((x) => x.id === g.dataset.node);
        g.classList.toggle('faded', g.dataset.sym ? mine.has(g.dataset.sym) : n.pins.some((k) => mine.has(k)));
      }
      return;
    }
    if (armed) { rubber(e); return; }
    const t = at(e);
    const id = t?.dataset.wire || (t?.dataset.pin && model.nl.nodeOf.get(t.dataset.pin)?.id);
    for (const g of paper.querySelectorAll('[data-node]')) g.classList.toggle('near', !!id && g.dataset.node === id);
    const word = tip(t);
    if (over().innerHTML !== word && (word || over().firstChild)) over().innerHTML = word;
  });
  addEventListener('pointerup', (e) => {
    if (!open || !drag) return;
    const d = drag;
    drag = null;
    if (d.pan) { view.classList.remove('panning'); if (d.click && !d.moved) cancel(); return; }
    if (d.block) {
      if (!d.moved || (d.at[0] === d.home[0] && d.at[1] === d.home[1])) { mountSvg(); if (!d.moved) pickBlock(d.block, e); return; }
      build(); // it may have been turned just before: the move is added to what is there now
      const kept = freeze(model.plan), b = model.plan.get(d.block)?.block;
      if (!b) { refresh(); return; }
      if (b.sym) kept[d.block].at = kept[d.block].at.map((v, i) => v + d.at[i] - d.home[i]);
      else kept[d.block] = { at: d.at, ...(b.category === 'boards' ? { pins: kept[d.block].pins } : {}) }; // its pins may change side
      ctx.edit((pr) => { pr.sheet = { ...pr.sheet, blocks: kept }; }).catch((err) => ctx.flash(err.message)).then(refresh);
      return;
    }
    // dragged from pin to pin
    const key = endAt(at(e));
    if (key && key !== d.from) join(d.from, key);
    else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) cancel();
  });

  view.addEventListener('wheel', (e) => {
    if (e.target.closest('#sheet-pop, #sheet-start')) return;
    e.preventDefault(); // Ctrl + wheel (a pinch on a touchpad) would zoom the whole interface
    const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    if (!px) return;
    zoomBy(Math.exp(-Math.min(Math.max(px, -200), 200) * (e.ctrlKey && Math.abs(px) < 50 ? 0.01 : 0.0018)), { x: e.clientX, y: e.clientY });
    if (armed) rubber(e);
  }, { passive: false });
  paper.addEventListener('focusin', (e) => { // Tab goes from pin to pin: the page follows
    if (!landed || look.zoom <= 1 || !e.target.matches(':focus-visible')) return;
    const b = e.target.getBoundingClientRect(), r = room(), c = centre();
    if (b.left < r.x || b.right > r.x + r.w || b.top < r.y || b.bottom > r.y + r.h) panBy(c.x - (b.left + b.right) / 2, c.y - (b.top + b.bottom) / 2);
  });

  // ---- keys; true when the sheet has taken it ----
  function key(e) {
    if (!open) return false;
    if (e.ctrlKey || e.metaKey) { if (!e.key.match(/^[zys]$/i)) return false; cancel(); return false; }
    if (e.key === '?') return false;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (armed || picked) cancel(); else if (ctx.libraryOpen()) ctx.closeLibrary(); else setOpen(false); }
    else if (k === 'a') ctx.addPart();
    else if (k === '+' || k === '=') zoomBy(ZOOM.step);
    else if (k === '-') zoomBy(1 / ZOOM.step);
    else if (k === '0') zoomBy(0);
    else if (k === 'b' || k === 'k' || k === 'g') return false; // the perfboard, the checks, the build guide
    else if (k === 'w') setOpen(false);
    else if (k === 'r' && picked?.block && model.plan.get(picked.block)?.block.sym) turnBlock();
    else if (k === 'delete' || k === 'backspace') {
      if (picked?.block) { removeBlock(); e.preventDefault(); return true; }
      const pin = armed || picked?.pin || (picked?.node?.pins.length === 2 ? picked.node.pins[0] : null);
      if (pin && model.nl.nodeOf.get(pin)?.pins.length > 1) cutPin(pin);
      else if (picked) say(tr('Several pins meet here: take one out with its cross.'));
    } else if ((k === 'enter' || k === ' ') && document.activeElement?.matches('[data-open-board]')) ctx.openBoard();
    else if ((k === 'enter' || k === ' ') && document.activeElement?.dataset?.pin) {
      const p = document.activeElement.dataset.pin;
      if (armed && armed !== p) join(armed, p).then(() => el('data-pin', p)[0]?.focus());
      else arm(p);
    } else return !e.target.closest('button') && k !== 'tab';
    e.preventDefault();
    return true;
  }

  // ---------------------------------------------------------------- its bar
  function setTheme(t) {
    theme = t;
    localStorage.setItem(THEME_KEY, t);
    if (model) { refresh(); begin(); }
  }
  $('sheet-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sheet === 'theme') setTheme(theme === 'paper' ? 'blueprint' : 'paper');
    if (b.dataset.sheet === 'next') ctx.toBench();
    if (b.dataset.sheet === 'add') ctx.addPart();
    if (b.dataset.sheet === 'print') print();
    if (b.dataset.sheet === 'zoom-in') zoomBy(ZOOM.step);
    if (b.dataset.sheet === 'zoom-out') zoomBy(1 / ZOOM.step);
    if (b.dataset.sheet === 'zoom-fit') zoomBy(0);
    if (b.dataset.sheet === 'tidy') tidy();
  });
  // every block finds its place again; the labels and what was turned by hand stay
  async function tidy() {
    cancel();
    await ctx.edit((pr, env) => { pr.sheet = { ...pr.sheet, blocks: tidied(netlist(pr, env), pr.sheet?.blocks) }; });
    refresh();
    say(tr('The blocks are arranged again. Ctrl+Z puts them back where they were.'));
  }
  // on paper (or as a PDF): always the paper version, in sharp lines, one A4 page
  async function print() {
    refresh();
    const css = document.createElement('style');
    css.textContent = '@page { size: A4 landscape; margin: 0; }';
    const box = document.createElement('div');
    box.id = 'print-sheet';
    box.innerHTML = draw({ theme: 'paper', hand: false, page: '#fff' });
    document.head.append(css);
    document.body.append(box);
    const title = document.title;
    document.title = tr('{title} wiring', { title: model.info.title });
    await document.fonts.load("12px 'Architects Daughter'").catch(() => {});
    addEventListener('afterprint', () => { css.remove(); box.remove(); document.title = title; }, { once: true });
    window.print();
  }
  setTheme(theme);

  return {
    get open() { return open; },
    get back() { return back; },
    group, setOpen, schedule, refresh, cancel, key, resize, centre,
    hit: (raycaster) => group.visible && raycaster.intersectObject(page).length > 0,
    svg: (o) => { refresh(); return draw(o); },
    // where the blocks are; where the pointer is on the page, for a new block
    places: () => { if (!model) build(); return freeze(model.plan); },
    tidy,
    // a block on the page: where it is, and its quarter turns when it is a symbol
    async block(id, { at, turn } = {}) {
      refresh();
      const key = [id, `@${id}`].find((k) => model.plan.has(k));
      if (!key) throw new Error(`no block ${id} on the blueprint (${[...model.plan.keys()].map((k) => k.replace(/^@/, '')).join(', ')})`);
      const it = model.plan.get(key);
      if (turn !== undefined && !it.block.sym) throw new Error(`${id} is a box: only the symbols turn`);
      if (at !== undefined && !(Array.isArray(at) && at.length === 2 && at.every(Number.isFinite))) throw new Error('at is [x, y], in mm on the page');
      if (at || turn !== undefined) {
        const kept = freeze(model.plan), spot = turn === undefined ? kept[key] : turned(it, Math.round(turn));
        kept[key] = { ...spot, ...(at ? { at: at.map((v) => Math.round(v / 2) * 2) } : {}) };
        cancel();
        await ctx.edit((pr) => { pr.sheet = { ...pr.sheet, blocks: kept }; });
        refresh();
      }
      const p = model.plan.get(key);
      return { at: [p.x, p.y], ...(p.block.sym ? { symbol: p.block.sym, turn: p.turn } : {}) };
    },
    pagePoint(e) {
      if (!landed) return null;
      const p = toPage(e), l = limits(model.plan, model.art);
      return [Math.min(Math.max(p.x - 14, l.x0), l.x1 - 31), Math.min(Math.max(p.y - 6, l.y0), l.y1 - 14)].map((v) => Math.round(v / 2) * 2);
    },
  };
}
