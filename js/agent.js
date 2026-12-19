// A small scripting API, `window.ink`, so the simulator can be driven from the
// browser console (or by Claude through the browser tools): framed camera views,
// part positions in mm, collision and fit checks, dimension lines, custom
// shapes, and a banner that shows what is being done. Everything goes through
// the same functions as the UI, so it lands in the undo history and the configs.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const D2R = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const v3 = (v) => [r1(v.x), r1(v.y), r1(v.z)];

export function installAgent(ctx) {
  const { scene, camera, controls, comps, $ } = ctx;
  const marks = new THREE.Group();
  marks.name = 'ink-marks';
  scene.add(marks);

  // ---------------------------------------------------------------- parts
  const roots = ({ shapes = false, mug = false } = {}) => Object.values(comps)
    .filter((c) => c.dragRoot === c.id && (shapes || !c.shape) && (mug || c.id !== 'mug') && c.group.visible);
  const root = (id) => {
    const c = comps[id];
    if (!c) throw new Error(`pièce inconnue : ${id} (voir ink.state().parts)`);
    return comps[c.dragRoot];
  };
  const nameOf = (c) => (c.shape ? c.shape.name : c.labelEl?.textContent || c.id);
  function worldBox(c) {
    c.group.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(c.group);
  }
  function describe(c) {
    const b = worldBox(c), g = c.group;
    return {
      id: c.id, name: nameOf(c),
      p: v3(g.position), r: [g.rotation.x, g.rotation.y, g.rotation.z].map((a) => Math.round(a / D2R)),
      min: v3(b.min), max: v3(b.max), size: v3(b.getSize(new THREE.Vector3())),
      ...(c.shape ? { type: c.shape.type, dims: v3(c.shape.dims) } : {}),
    };
  }
  function state() {
    const all = new THREE.Box3();
    const parts = roots().map((c) => { all.union(worldBox(c)); return describe(c); });
    return {
      parts,
      shapes: roots({ shapes: true }).filter((c) => c.shape).map(describe),
      electronics: { min: v3(all.min), max: v3(all.max), size: v3(all.getSize(new THREE.Vector3())) },
      board: ctx.getConfig().board,
    };
  }
  function changed(c) {
    ctx.rebuildWiresFor(c.id);
    ctx.updateFootprint();
    ctx.updateDesignUi();
    if (c.shape) { c.live(); ctx.saveShapes(); } else ctx.saveLayout();
  }
  // r in degrees (x, y, z, three.js "XYZ" order, like the gizmo)
  function set(id, { p, r } = {}) {
    const c = root(id);
    if (p) c.group.position.set(...p);
    if (r) c.group.rotation.set(r[0] * D2R, r[1] * D2R, r[2] * D2R);
    changed(c);
    return describe(c);
  }
  function move(id, [dx = 0, dy = 0, dz = 0]) {
    const c = root(id);
    c.group.position.add(new THREE.Vector3(dx, dy, dz));
    changed(c);
    return describe(c);
  }
  // rotate about a world axis ('x' | 'y' | 'z'), around the part's own origin
  function turn(id, axis, deg) {
    const c = root(id);
    const ax = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[axis];
    c.group.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, deg * D2R));
    changed(c);
    return describe(c);
  }
  // put the lowest point of a part on y (default: the mat), or on top of another part
  function drop(id, onto) {
    const c = root(id);
    const y = typeof onto === 'string' ? worldBox(root(onto)).max.y : onto ?? 0;
    c.group.position.y += y - worldBox(c).min.y;
    changed(c);
    return describe(c);
  }

  // ---------------------------------------------------------------- shapes
  function shape(def) {
    const d = {
      type: 'box', color: 0x5b9cff, opacity: 0.22, ...def,
      dims: Array.isArray(def.dims) ? { x: def.dims[0], y: def.dims[1], z: def.dims[2] } : { x: 60, y: 30, z: 40, ...def.dims },
    };
    if (d.type === 'cylinder') d.dims.z = d.dims.x;
    if (typeof d.color === 'string') d.color = Number(`0x${d.color.replace('#', '')}`);
    const p = d.p || [0, 0, 0], r = d.r || [0, 0, 0];
    delete d.p; delete d.r;
    const c = ctx.addShape({ ...d, p, r: r.map((a) => a * D2R) });
    ctx.saveShapes();
    return describe(c);
  }
  function remove(id) { if (comps[id]?.shape) ctx.removeShape(id); }
  function clearShapes() { for (const c of Object.values(comps)) if (c.shape) ctx.removeShape(c.id); }

  // ---------------------------------------------------------------- geometry checks
  // Oriented boxes of every mesh of a part (local bounding box × world matrix).
  function obbs(c, margin = 0) {
    const out = [];
    c.group.updateMatrixWorld(true);
    c.group.traverse((o) => {
      if (!o.isMesh || !isShown(o)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      if (bb.isEmpty()) return;
      const m = o.matrixWorld;
      const center = bb.getCenter(new THREE.Vector3()).applyMatrix4(m);
      const axes = [], half = [];
      const hs = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const e = m.elements;
      [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]].forEach((col, i) => {
        const a = new THREE.Vector3(...col);
        const len = a.length() || 1;
        axes.push(a.divideScalar(len));
        half.push(hs.getComponent(i) * len + margin);
      });
      const aabb = new THREE.Box3().setFromObject(o, false);
      out.push({ center, axes, half, aabb: aabb.expandByScalar(margin), mesh: o });
    });
    return out;
  }
  function isShown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  // separating axis test; returns the smallest overlap (mm) or 0 if separated
  function satOverlap(A, B) {
    const axes = [...A.axes, ...B.axes];
    for (const a of A.axes) for (const b of B.axes) {
      const c = new THREE.Vector3().crossVectors(a, b);
      if (c.lengthSq() > 1e-8) axes.push(c.normalize());
    }
    const d = new THREE.Vector3().subVectors(B.center, A.center);
    let min = Infinity;
    for (const L of axes) {
      const ra = A.half.reduce((s, h, i) => s + h * Math.abs(A.axes[i].dot(L)), 0);
      const rb = B.half.reduce((s, h, i) => s + h * Math.abs(B.axes[i].dot(L)), 0);
      const o = ra + rb - Math.abs(d.dot(L));
      if (o <= 0) return 0;
      min = Math.min(min, o);
    }
    return min;
  }
  // Which parts go into which? margin > 0 also flags parts closer than margin mm.
  function collisions({ margin = 0, tol = 0.3, shapes = false, show = true } = {}) {
    const list = roots({ shapes });
    const boxes = new Map(list.map((c) => [c.id, { c, wb: worldBox(c).expandByScalar(margin), o: null }]));
    const hits = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = boxes.get(list[i].id), B = boxes.get(list[j].id);
      if (!A.wb.intersectsBox(B.wb)) continue;
      A.o ??= obbs(A.c, margin / 2);
      B.o ??= obbs(B.c, margin / 2);
      let depth = 0, region = null, n = 0;
      for (const a of A.o) for (const b of B.o) {
        if (!a.aabb.intersectsBox(b.aabb)) continue;
        const o = satOverlap(a, b);
        if (o <= tol) continue;
        n++;
        depth = Math.max(depth, o);
        const r = a.aabb.clone().intersect(b.aabb);
        region = region ? region.union(r) : r;
      }
      if (n) hits.push({ a: list[i].id, b: list[j].id, names: [nameOf(list[i]), nameOf(list[j])], depth: r1(depth - margin), contacts: n, where: { min: v3(region.min), max: v3(region.max) }, _r: region });
    }
    if (show) {
      clearMarks('collision');
      for (const h of hits) markBox(h._r, h.depth > 0 ? 0xff3b30 : 0xffb020, `${h.names[0]} ↔ ${h.names[1]} · ${h.depth > 0 ? `${h.depth} mm dedans` : 'trop près'}`, 'collision');
    }
    hits.forEach((h) => delete h._r);
    return hits;
  }
  // Does every part fit inside a shape? Checks the corners of each mesh box.
  function fits(shapeId, { ids, wall } = {}) {
    const s = comps[shapeId];
    if (!s?.shape) throw new Error(`${shapeId} n’est pas un volume`);
    wall ??= s.shape.wall || 0;
    s.group.updateMatrixWorld(true);
    const inv = s.group.matrixWorld.clone().invert();
    const { x, y, z } = s.shape.dims;
    const inside = (p) => {
      const q = p.clone().applyMatrix4(inv);
      if (q.y < wall - 0.01 || q.y > y - wall + 0.01) return false;
      if (s.shape.type === 'cylinder') return Math.hypot(q.x, q.z) <= x / 2 - wall + 0.01;
      if (Math.abs(q.z) > z / 2 - wall + 0.01 || Math.abs(q.x) > x / 2 - wall + 0.01) return false;
      if (s.shape.type !== 'extrude') return true;
      return inProfile(s.shape, q.x, q.y, wall);
    };
    const res = [];
    for (const c of roots().filter((c) => !ids || ids.includes(c.id))) {
      let out = 0, total = 0;
      const outBox = new THREE.Box3();
      for (const b of obbs(c)) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const p = b.center.clone()
          .addScaledVector(b.axes[0], sx * b.half[0]).addScaledVector(b.axes[1], sy * b.half[1]).addScaledVector(b.axes[2], sz * b.half[2]);
        total++;
        if (!inside(p)) { out++; outBox.expandByPoint(p); }
      }
      res.push({ id: c.id, name: nameOf(c), fits: out === 0, outside: out ? `${Math.round((100 * out) / total)} % des coins` : '', ...(out ? { where: { min: v3(outBox.min), max: v3(outBox.max) } } : {}) });
    }
    return res;
  }
  function inProfile(def, px, py, wall) {
    const pr = def.profile, { x, y } = def.dims;
    const xs = pr.map((q) => q[0]), ys = pr.map((q) => q[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
    const pts = pr.map(([a, b]) => [((a - x0) / w - 0.5) * x, ((b - y0) / h) * y]);
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) ins = !ins;
    }
    if (!ins || wall <= 0) return ins;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { // distance to each edge
      const [ax, ay] = pts[j], [bx, by] = pts[i];
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      if (Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)) < wall) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- marks
  function tagLabel(text, color, pos, group) {
    const el = document.createElement('div');
    el.className = 'label ink-mark';
    el.style.borderColor = el.style.color = `#${color.toString(16).padStart(6, '0')}`;
    el.textContent = text;
    const l = new CSS2DObject(el);
    l.position.copy(pos);
    group.add(l);
  }
  // marks are kept as plain data too, so they can be shared with the other browsers
  let marksData = [];
  const shareMarks = () => ctx.live.publish({ marks: marksData });
  function markGroup(kind, data) { const g = new THREE.Group(); g.userData.kind = kind; marks.add(g); marksData.push(data); return g; }
  function markBox(box, color, text, kind = 'mark') {
    const g = markGroup(kind, { t: 'box', min: box.min.toArray(), max: box.max.toArray(), color, text, kind });
    const size = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.6, 0.6, 0.6));
    const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthTest: false }));
    m.position.copy(box.getCenter(new THREE.Vector3()));
    m.renderOrder = 20;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color, depthTest: false }));
    e.position.copy(m.position);
    e.renderOrder = 21;
    g.add(m, e);
    if (text) tagLabel(text, color, new THREE.Vector3(m.position.x, box.max.y + 4, m.position.z), g);
    shareMarks();
  }
  // dimension line between two points [x, y, z], labelled with its length
  function measure(a, b, { label, color = 0xffc857 } = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const g = markGroup('measure', { t: 'measure', a, b, label, color });
    const mat = new THREE.LineBasicMaterial({ color, depthTest: false });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), mat);
    line.renderOrder = 21;
    g.add(line);
    for (const P of [A, B]) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicMaterial({ color, depthTest: false }));
      dot.position.copy(P);
      dot.renderOrder = 21;
      g.add(dot);
    }
    const len = A.distanceTo(B);
    tagLabel(label ? `${label} · ${r1(len)} mm` : `${r1(len)} mm`, color, A.clone().lerp(B, 0.5), g);
    shareMarks();
    return r1(len);
  }
  function clearMarks(kind, { share = true } = {}) {
    marksData = kind ? marksData.filter((d) => d.kind !== kind) : [];
    for (const g of [...marks.children]) {
      if (kind && g.userData.kind !== kind) continue;
      g.traverse((o) => {
        if (o.isCSS2DObject) o.element.remove();
        o.geometry?.dispose();
        o.material?.dispose();
      });
      marks.remove(g);
    }
    if (share) shareMarks();
  }
  // rebuild marks received from another browser (without sending them back)
  function setMarks(list) {
    const publish = ctx.live.publish;
    ctx.live.publish = () => {};
    try {
      clearMarks(undefined, { share: false });
      for (const d of list || []) {
        if (d.t === 'box') markBox(new THREE.Box3(new THREE.Vector3(...d.min), new THREE.Vector3(...d.max)), d.color, d.text, d.kind);
        if (d.t === 'measure') measure(d.a, d.b, { label: d.label, color: d.color });
      }
    } finally {
      ctx.live.publish = publish;
    }
  }

  // ---------------------------------------------------------------- camera
  const DIRS = {
    iso: [1, 0.85, 1.25], iso2: [-1, 0.85, 1.25], back: [0.35, 0.6, -1],
    front: [0, 0.18, 1], left: [-1, 0.18, 0], right: [1, 0.18, 0], top: [0, 1, 0.001],
  };
  // frame the electronics (or the given ids) from a named direction or a vector
  function view(dir = 'iso', { ids, margin = 1.15 } = {}) {
    const box = new THREE.Box3();
    const list = ids ? ids.map(root) : roots({ shapes: true });
    list.forEach((c) => box.union(worldBox(c)));
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const d = new THREE.Vector3(...(Array.isArray(dir) ? dir : DIRS[dir] || DIRS.iso)).normalize();
    const fov = (camera.fov * D2R) / 2;
    const dist = Math.max((sphere.radius * margin) / Math.sin(Math.min(fov, fov * camera.aspect)), controls.minDistance);
    const pos = sphere.center.clone().addScaledVector(d, dist);
    ctx.setCamera(pos, sphere.center);
    ctx.live.publish({ camera: { pos: pos.toArray(), target: sphere.center.toArray(), at: Date.now() } });
  }
  // hide the panels for clean screenshots (labels stay unless asked)
  function clean(on = true, { labels = true } = {}) {
    document.body.classList.toggle('ink-clean', on);
    if (comps.mug) comps.mug.group.visible = !on;
    ctx.setLabels(on ? labels : true);
    ctx.frameView();
  }

  // ---------------------------------------------------------------- section view
  // Cut the parts, wires and volumes along a plane to see how they stack inside.
  // axis 'x' | 'y' | 'z', keep the side below `at` (or above with keep: '+'); section(null) to stop.
  let cut = null;
  function section(axis, at = 0, { keep = '-' } = {}) {
    for (const m of cutMats) m.clippingPlanes = null, m.needsUpdate = true;
    cutMats.clear();
    if (!axis) { cut = null; return; }
    const n = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis];
    const sgn = keep === '+' ? 1 : -1;
    cut = new THREE.Plane(new THREE.Vector3(...n).multiplyScalar(sgn), -sgn * at);
    ctx.renderer.localClippingEnabled = true;
    applyCut();
  }
  const cutMats = new Set();
  function applyCut() {
    if (!cut) return;
    const objs = [...Object.values(comps).map((c) => c.group), ...ctx.wireMeshes(), marks];
    for (const o of objs) o.traverse((m) => {
      if (!m.material || m.isCSS2DObject) return;
      for (const mt of [].concat(m.material)) {
        if (cutMats.has(mt)) continue;
        mt.clippingPlanes = [cut];
        mt.needsUpdate = true;
        cutMats.add(mt);
      }
    });
  }
  setInterval(applyCut, 500); // wires and rebuilt parts get fresh materials

  // ---------------------------------------------------------------- banner
  let sayTimer = 0;
  function showBanner(text, ms = 9000) {
    const el = $('ink-banner');
    clearTimeout(sayTimer);
    if (!text) { el.classList.remove('show'); return; }
    el.querySelector('span').textContent = text;
    el.classList.add('show');
    const safe = text.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    ctx.log(`<b>Claude</b> · ${safe}`, 'claude');
    if (ms) sayTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
  function say(text, { ms = 9000 } = {}) {
    showBanner(text, ms);
    ctx.live.publish({ banner: { text: text || '', ms, at: Date.now() } });
  }

  const ink = {
    state, describe: (id) => describe(root(id)), set, move, turn, drop,
    shape, remove, clearShapes, collisions, fits, measure, markBox: (min, max, text, color = 0xff3b30) => markBox(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)), color, text),
    clearMarks: () => clearMarks(), view, clean, say, showBanner, setMarks, section,
    select: (id) => ctx.select(id), mode: (m) => ctx.setMode(m), wires: (on) => ctx.setShowWires(on),
    config: (name) => ctx.getConfig(name),
    // run a design script from the site (e.g. 'designs/pupitre.js') with `ink` and `args` in scope
    async run(path, args = {}) {
      const code = await (await fetch(path, { cache: 'no-store' })).text();
      return new Function('ink', 'args', `return (async () => {\n${code}\n})()`)(ink, args);
    },
    // save the current scene as sim/configs/<name>.json (needs serve.py)
    async save(name) {
      const r = await fetch('api/configs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config: ctx.getConfig(name) }) });
      return r.ok ? (await r.json()).file : `erreur ${r.status}`;
    }, load: (cfg) => ctx.applyConfig(cfg), undo: ctx.undo, redo: ctx.redo,
    three: { THREE, scene, camera, controls, comps },
    help() {
      return `ink — piloter le simulateur (unités : mm et degrés)
  state()                         pièces, volumes, encombrement de l'électronique
  set(id, {p:[x,y,z], r:[rx,ry,rz]})   placer une pièce · move(id,[dx,dy,dz]) · turn(id,'x'|'y'|'z',deg)
  drop(id, y|idDessous)           poser une pièce sur le tapis ou sur une autre
  shape({type, dims:[x,y,z], p, r, name, color, opacity, radius, profile})
        type : box | rbox | cylinder | extrude (profile = silhouette [[x,y],…] extrudée sur z)
        wall : épaisseur de paroi en mm (affiche l'intérieur utile de la coque)
  remove(id) · clearShapes()
  collisions({margin, shapes})    pièces qui rentrent les unes dans les autres (zones en rouge)
  fits(idVolume, {wall})          chaque pièce tient-elle dans le volume (paroi : celle du volume) ?
  section('x'|'y'|'z', mm, {keep:'-'|'+'})   vue en coupe · section(null) pour arrêter
  measure([x,y,z],[x,y,z], {label}) · markBox(min, max, texte) · clearMarks()
  view('iso'|'iso2'|'front'|'back'|'left'|'right'|'top'|[x,y,z], {ids})
  clean(true|false) · say('texte') · select(id) · mode('design') · wires(false)
  config() · load(cfg) · undo() · redo()
  run('designs/pupitre.js', {D: 42})   lancer un script de conception paramétré
  save('Nom')                     enregistrer la scène dans sim/configs`;
    },
  };
  return ink;
}
