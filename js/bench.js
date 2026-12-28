// The perfboard bench: the board alone on screen, flat, seen from above or from
// the solder side. Two tools: move the blocks from hole to hole, or draw wires
// from pin to pin (they are soldered underneath). What the wires mean is in
// js/wiring.js (the connections, shared with the blueprint) and in the
// perfboard's layout.js (which way they go).
//
// ctx: see the call in js/main.js.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { connect, netlist, pinName } from './wiring.js';
import { tr, listText } from './i18n.js';

const PITCH = 2.54;
const NEAR = 1.15; // mm from the centre of a hole: on its pin

export function perfboardBench(ctx) {
  const { $, scene, PB } = ctx;
  let tool = 'move';
  let path = []; // the wire being drawn: a pin, then bare holes
  let press = null, block = null, over = null;

  // ---------------------------------------------------------------- drawn over the board
  const top = new THREE.Group(); // follows the board, drawn over everything
  top.matrixAutoUpdate = false;
  top.visible = false;
  scene.add(top);
  const ringGeo = new THREE.RingGeometry(0.75, 1.15, 24).rotateX(-Math.PI / 2);
  const mat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
  const HOT = mat(0xff7a5c), SAME = mat(0xffd166), HERE = mat(0xffffff), PIN = mat(0xffe2bd);
  PIN.transparent = true;
  PIN.opacity = 0.6;
  const rings = [];
  const line = (color, width) => {
    const m = new LineMaterial({ color, linewidth: width, depthTest: false, transparent: true });
    const l = new LineSegments2(new LineSegmentsGeometry(), m);
    const size = () => m.resolution.set(innerWidth, innerHeight);
    size();
    addEventListener('resize', size);
    l.renderOrder = 31;
    l.frustumCulled = false;
    l.visible = false;
    top.add(l);
    return l;
  };
  const rubber = line(0xff7a5c, 3), frame = line(0xff7a5c, 2.5);
  function setLine(l, pts) {
    l.visible = pts.length > 0;
    if (!pts.length) return;
    l.geometry.dispose();
    l.geometry = new LineSegmentsGeometry().setPositions(pts);
  }
  const up = () => (ctx.flipped() ? -1.2 : PB.BOARD_T + 0.6); // the side we look at
  const spot = (h) => { const p = ctx.board().holePoint(...h); p.y = up(); return p; };
  function ring(k, h, m) {
    rings[k] ||= (() => { const r = new THREE.Mesh(ringGeo, m); r.renderOrder = 32; top.add(r); return r; })();
    rings[k].material = m;
    rings[k].visible = true;
    rings[k].position.copy(spot(h));
  }

  // ---------------------------------------------------------------- what is where
  const nets = () => ctx.def().nets || [];
  const holes = () => ctx.board().holes;
  const pinAt = (h) => Object.keys(holes()).find((p) => holes()[p][0] === h[0] && holes()[p][1] === h[1]) || null;
  const netOf = (p) => nets().find((n) => n.pins.includes(p));
  const holeOf = (end) => (Array.isArray(end) ? end : holes()[end]);
  const inside = ([i, j]) => { const l = ctx.layout(); return i >= 0 && j >= 0 && i < l.cols && j < l.rows; };
  // the hole under the pointer; pin: only when the pointer is on it
  function hit(e) {
    const p = ctx.boardPoint(e);
    if (!p) return null;
    const h = PB.holeAt(ctx.layout(), p.x, p.z);
    if (!inside(h)) return null;
    const c = ctx.board().holePoint(...h);
    return { hole: h, pin: Math.hypot(p.x - c.x, p.z - c.z) < NEAR ? pinAt(h) : null };
  }
  const nl = () => netlist(ctx.project(), ctx.env());
  function nameOf(pin) { // 'ESP32-C3 GPIO10', 'Screen connector BUSY'
    const [id, ...rest] = pin.split('.');
    return `${ctx.itemName(id).replace(/^The (.)/, (_, c) => c.toUpperCase())} ${rest.join('.')}`;
  }
  function goesTo(pin) {
    const list = nl(), node = list.nodeOf.get(`@${pin}`);
    const others = node ? node.pins.filter((k) => k !== `@${pin}` && !(node.pins.length > 2 && k[0] === '@' && !list.pins.get(k))) : (netOf(pin)?.pins || []).filter((p) => p !== pin).map((p) => `@${p}`);
    if (!others.length) return '';
    return others.length > 2 ? tr('{v}, with {n} other pins', { v: node?.name || netOf(pin)?.name, n: others.length }) : listText(others.map((k) => pinName(list, k)));
  }

  // ---------------------------------------------------------------- the picture
  function draw(e = null) {
    if (!ctx.isOpen()) return;
    rings.forEach((r) => { r.visible = false; });
    let k = 0;
    if (tool === 'wire') for (const h of Object.values(holes())) ring(k++, h, PIN); // where the pins are: a module hides its own
    const from = path[0], lit = tool === 'wire' && (from || over?.pin);
    if (lit) for (const p of netOf(lit)?.pins || []) if (holes()[p]) ring(k++, holes()[p], SAME);
    path.forEach((end) => ring(k++, holeOf(end), HOT));
    if (tool === 'wire' && over && (over.pin || path.length)) ring(k++, over.hole, HERE);
    const pts = [];
    for (let i = 1; i < path.length; i++) pts.push(...spot(holeOf(path[i - 1])).toArray(), ...spot(holeOf(path[i])).toArray());
    if (path.length && over) pts.push(...spot(holeOf(path.at(-1))).toArray(), ...spot(over.hole).toArray());
    setLine(rubber, pts);
    outline();
    const tip = $('bench-tip');
    tip.hidden = !(e && tool === 'wire' && over?.pin);
    if (!tip.hidden) {
      const g = goesTo(over.pin);
      tip.innerHTML = `<b>${ctx.esc(nameOf(over.pin))}</b>${g ? `<span>${ctx.esc(g)}</span>` : `<span>${tr('not connected')}</span>`}`;
      tip.style.left = `${e.clientX + 16}px`;
      tip.style.top = `${e.clientY + 16}px`;
    }
  }
  function outline() { // the block that is selected
    const info = block && ctx.layout() && ctx.describe()[block], at = info && ctx.layout().items[block]?.at;
    if (!info || !at) { setLine(frame, []); return; }
    const a = spot(at), b = spot([at[0] + info.w - 1, at[1] + info.h - 1]), m = PITCH * 0.72;
    const [x0, x1, z0, z1] = [a.x - m, b.x + m, a.z - m, b.z + m], y = a.y;
    setLine(frame, [x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0]);
  }
  function say(text) {
    $('bench-hint').textContent = text || (tool === 'move' ? tr('Drag a block to other holes, or click it. R turns it, Delete removes it.')
      : tr('Click a pin, then the pin it goes to. Click bare holes on the way to turn a corner.'));
  }

  // ---------------------------------------------------------------- the wire tool
  function cancel() { path = []; press = null; say(); draw(); }
  function setTool(t) {
    ctx.putAwayTape(); // one thing in hand at a time
    tool = t === 'move' && ctx.flipped() ? 'wire' : t;
    if (tool === 'wire') pickBlock(null);
    for (const b of $('bench-bar').querySelectorAll('[data-tool]')) {
      b.classList.toggle('on', b.dataset.tool === tool);
      b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    }
    over = null;
    $('bench-tip').hidden = true;
    cancel();
  }
  async function click(h) {
    if (!path.length) {
      if (!h.pin) return;
      path = [h.pin];
      const g = goesTo(h.pin);
      say(g ? tr('{name}, connected to {g}. Click the pin it goes to, Esc to give up.', { name: nameOf(h.pin), g }) : tr('{name}. Click the pin it goes to, Esc to give up.', { name: nameOf(h.pin) }));
      draw();
      return;
    }
    const last = holeOf(path.at(-1));
    if (last[0] === h.hole[0] && last[1] === h.hole[1]) { path.pop(); if (!path.length) cancel(); else draw(); return; }
    const pin = pinAt(h.hole);
    if (!pin) { path.push(h.hole); draw(); return; }
    const way = [...path, pin];
    cancel();
    await link(way);
  }
  // the wire path[0] → … → path.at(-1): on the same net it only says which way
  // the wires go; between two nets it is a new connection, on the blueprint too
  async function link(way) {
    const a = way[0], b = way.at(-1), na = netOf(a), nb = netOf(b);
    if (na && na === nb) {
      ctx.change((l) => keep(l, PB.drawRun(l, holes(), nets(), way)));
      say(tr('{name} is now wired by hand.', { name: na.name }));
      return;
    }
    const before = PB.wiresUnder(ctx.layout(), holes(), nets());
    try {
      const done = await ctx.edit((pr, env) => connect(pr, env, `@${a}`, `@${b}`), () => {
        // the automatic wires may not go the way this one was drawn: keep it as drawn
        const now = PB.wiresUnder(ctx.layout(), holes(), nets()), net = nets().findIndex((n) => n.pins.includes(a));
        const there = now.wires.some((w) => w.net === net && !w.hand && [w.a, w.b].includes(a) && [w.a, w.b].includes(b));
        if (way.length === 2 && there) return;
        const old = before.wires.filter((w) => !w.hand && w.net !== null && [na, nb].some((n) => n && n.pins.includes(w.a))).map((w) => [w.a, w.b]);
        ctx.change((l) => keep(l, PB.tidyRuns([...(l.runs || []), ...old, ...way.slice(1).map((end, i) => [way[i], end])], holes())));
      });
      say(`${done.text}.`);
      ctx.changed();
      ctx.log(done.text);
    } catch (err) {
      ctx.flash(`${err.message[0].toUpperCase()}${err.message.slice(1)}.`);
    }
  }
  const keep = (l, runs) => { if (runs.length) l.runs = runs; else delete l.runs; };

  // ---------------------------------------------------------------- pointer; true when the bench takes it
  function down(e) {
    if (!ctx.isOpen() || tool !== 'wire') return false;
    const h = hit(e);
    if (!h || (!h.pin && !path.length)) return false;
    press = { h, x: e.clientX, y: e.clientY };
    return true;
  }
  function move(e) {
    if (!ctx.isOpen()) return false;
    if (tool !== 'wire') return false;
    over = hit(e);
    if (press && !path.length && press.h.pin && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) { path = [press.h.pin]; press.dragged = true; }
    draw(e);
    return !!(over?.pin || path.length);
  }
  function upAt(e) {
    if (!press) return false;
    const p = press, h = hit(e);
    press = null;
    if (p.dragged) { // from pin to pin in one gesture
      const pin = h && pinAt(h.hole), from = path[0];
      cancel();
      if (pin && pin !== from) link([from, pin]);
      return true;
    }
    if (h) click(h);
    return true;
  }
  function pickBlock(id) { block = id; outline(); }

  $('bench-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.tool) setTool(b.dataset.tool);
    if (b?.dataset.bench === 'flip') ctx.flip();
    if (b?.id === 'bench-back') ctx.close();
  });

  return {
    get tool() { return tool; }, get block() { return block; }, get drawing() { return path.length > 0; },
    down, move, up: upAt, cancel, setTool, pickBlock, draw, say, link, keep, nameOf, goesTo,
    // opened, closed, or turned over
    refresh() {
      const on = ctx.isOpen();
      document.body.classList.toggle('bench-open', on);
      top.visible = on;
      const solder = on && ctx.flipped();
      if (on) $('bench-name').textContent = ctx.def().label || tr('Perfboard');
      $('bench-bar').querySelector('[data-tool="move"]').hidden = solder;
      const f = $('bench-bar').querySelector('[data-bench="flip"]');
      f.classList.toggle('on', solder);
      f.setAttribute('aria-pressed', String(solder));
      if (!on) { path = []; press = null; block = null; tool = 'move'; $('bench-tip').hidden = true; return; }
      setTool(solder ? 'wire' : tool);
    },
    // every frame: over the board, wherever it is (it turns over)
    frame() {
      if (!top.visible) return;
      const g = ctx.board().group;
      g.updateMatrixWorld();
      top.matrix.copy(g.matrixWorld);
      top.matrixWorldNeedsUpdate = true;
    },
  };
}
