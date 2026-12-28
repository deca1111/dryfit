// A small scripting API, `window.ink`, so the simulator can be driven from the
// browser console (or by Claude through the browser tools): framed camera views,
// part positions in mm, collision and fit checks, dimension lines, custom
// shapes, and a banner that shows what is being done. Everything goes through
// the same functions as the UI, so it lands in the undo history and the configs.
import { readoutText } from './sim-panel.js';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { patchBoard } from './project.js';

const D2R = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const v3 = (v) => [r1(v.x), r1(v.y), r1(v.z)];

export function installAgent(ctx) {
  const { scene, camera, controls, comps, $ } = ctx;
  const marks = new THREE.Group();
  marks.name = 'ink-marks';
  scene.add(marks);

  // ---------------------------------------------------------------- parts
  // hidden only because a group is open on screen: still part of the scene
  const seen = (o) => o.visible || !!o.userData.viewOff;
  // the movable things of the scene; reference objects (the mug) only when asked
  const roots = ({ shapes = false, reference = false } = {}) => Object.values(comps)
    .filter((c) => c.dragRoot === c.id && (shapes || !c.shape) && (reference || !c.reference) && seen(c.group));
  const root = (id) => {
    const c = comps[id];
    if (!c) throw new Error(`unknown part: ${id} (see ink.state().parts)`);
    return comps[c.dragRoot];
  };
  // a part, a volume or a group: the things that move
  const units = (ids) => [].concat(ids).map((id) => {
    if (!comps[id] && !ctx.isGroup(id)) throw new Error(`unknown part, volume or group: ${id} (see ink.state().parts, ink.groups())`);
    return id;
  });
  const members = (ids) => [...new Set(units(ids).flatMap(ctx.leavesOf))].map((id) => comps[id]);
  function describeGroup(id) {
    const g = ctx.getGroups().find((x) => x.id === id), b = new THREE.Box3();
    for (const c of members(id)) b.union(worldBox(c));
    return { id, name: g.name, members: [...g.members], min: v3(b.min), max: v3(b.max), size: v3(b.getSize(new THREE.Vector3())) };
  }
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
  // r in degrees (x, y, z, three.js "XYZ" order, like the gizmo); any other
  // key is an option of the part (e.g. ink.set('screen', { mount: 'screws' }))
  function set(id, { p, r, ...opts } = {}) {
    const c = root(id);
    if (p) c.group.position.set(...p);
    if (r) c.group.rotation.set(r[0] * D2R, r[1] * D2R, r[2] * D2R);
    const keys = Object.keys(opts);
    if (keys.length) {
      // live options of the model, and the options its part.json declares
      const declared = (comps[id].part && ctx.lib.meta(comps[id].part).options) || {};
      const own = { ...declared, ...(comps[id].options || {}) };
      const bad = keys.filter((k) => !own[k]);
      if (bad.length) throw new Error(`${id} has no option ${bad.join(', ')} (options: ${Object.keys(own).join(', ') || 'none'})`);
      for (const k of keys) {
        const values = declared[k]?.values;
        if (values && !values.includes(opts[k])) throw new Error(`${id}.${k} is one of ${values.join(', ')}`);
      }
      ctx.setPartOptions(id, opts);
    }
    const now = root(id); // built again when an option changes its geometry
    changed(now);
    return describe(now);
  }
  function move(id, [dx = 0, dy = 0, dz = 0]) {
    if (Array.isArray(id) || ctx.isGroup(id)) {
      const list = members(id);
      for (const c of list) c.group.position.add(new THREE.Vector3(dx, dy, dz));
      ctx.settle(list);
      return Array.isArray(id) ? list.map(describe) : describeGroup(id);
    }
    const c = root(id);
    c.group.position.add(new THREE.Vector3(dx, dy, dz));
    changed(c);
    return describe(c);
  }
  // rotate about a world axis ('x' | 'y' | 'z'), around the part's own origin
  // (a group, or several things: around their common centre)
  function turn(id, axis, deg) {
    const ax = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[axis];
    if (Array.isArray(id) || ctx.isGroup(id)) {
      const list = members(id);
      ctx.turnAround(list, ax, deg * D2R);
      return Array.isArray(id) ? list.map(describe) : describeGroup(id);
    }
    const c = root(id);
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
    ctx.joinOpen(c.id);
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
  function isShown(o) { for (let p = o; p; p = p.parent) if (!seen(p)) return false; return true; }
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
      for (const h of hits) markBox(h._r, h.depth > 0 ? 0xff3b30 : 0xffb020, `${h.names[0]} ↔ ${h.names[1]} · ${h.depth > 0 ? `${h.depth} mm in` : 'too close'}`, 'collision');
    }
    hits.forEach((h) => delete h._r);
    return hits;
  }
  // Does every part fit inside a shape? Checks the corners of each mesh box.
  // point-in-volume test for a shape (inside its walls)
  function insideOf(s, wall = s.shape.wall || 0) {
    s.group.updateMatrixWorld(true);
    const inv = s.group.matrixWorld.clone().invert();
    const { x, y, z } = s.shape.dims;
    const q = new THREE.Vector3();
    return (p) => {
      q.copy(p).applyMatrix4(inv);
      if (q.y < wall - 0.01 || q.y > y - wall + 0.01) return false;
      if (s.shape.type === 'cylinder') return Math.hypot(q.x, q.z) <= x / 2 - wall + 0.01;
      if (Math.abs(q.z) > z / 2 - wall + 0.01 || Math.abs(q.x) > x / 2 - wall + 0.01) return false;
      if (s.shape.type !== 'extrude') return true;
      return inProfile(s.shape, q.x, q.y, wall);
    };
  }
  // the enclosure = the volume with a wall (the thickest one if there are several)
  function enclosure() {
    const shells = roots({ shapes: true }).filter((c) => c.shape && c.shape.wall > 0);
    return shells.sort((a, b) => b.shape.wall - a.shape.wall)[0] || null;
  }
  ctx.setWireGuard(() => { const s = enclosure(); return s ? insideOf(s) : null; });

  function fits(shapeId, { ids, wall } = {}) {
    const s = comps[shapeId];
    if (!s?.shape) throw new Error(`${shapeId} is not a volume`);
    const inside = insideOf(s, wall ?? (s.shape.wall || 0));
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
      res.push({ id: c.id, name: nameOf(c), fits: out === 0, outside: out ? `${Math.round((100 * out) / total)}% of its corners` : '', ...(out ? { where: { min: v3(outBox.min), max: v3(outBox.max) } } : {}) });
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
  function measure(a, b, { label, color = 0xffc857, kind = 'measure' } = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const g = markGroup(kind, { t: 'measure', a, b, label, color, kind });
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
        if (d.t === 'measure') measure(d.a, d.b, { label: d.label, color: d.color, kind: d.kind });
      }
    } finally {
      ctx.live.publish = publish;
    }
  }

  // ---------------------------------------------------------------- cables
  // Every cable leaving the board: real length, the standard Dupont length to
  // buy, the free room in front of each plug (a Dupont housing is 14 mm long
  // and the wire needs ~6 mm more before it can bend), and whether its path
  // goes through a part or out of the enclosure.
  const HOUSING = 14, BEND = 6, DUPONT_CM = [10, 15, 20, 30];
  const ray = new THREE.Raycaster();
  function endOf(ref) {
    const c = comps[ref[0]], a = c.anchors[ref[1]];
    c.group.updateMatrixWorld(true);
    return { c, ref, p: a.p.clone().applyMatrix4(c.group.matrixWorld), d: a.d.clone().transformDirection(c.group.matrixWorld).normalize() };
  }
  // the meshes a plug or cable is allowed to touch: its own item on the board
  // (board anchors are named '<item>.<pin>'), or its own module
  const ownedBy = (end) => (o) => {
    if (ctx.boardId && end.c.id === ctx.boardId) return o.userData.blockId === end.ref[1].split('.')[0];
    for (let p = o; p; p = p.parent) if (p === end.c.group) return true;
    return false;
  };
  function clearance(end, w, inside) {
    const targets = roots();
    ray.set(end.p, end.d);
    ray.near = 0.2;
    ray.far = 60;
    const mine = ownedBy(end, w);
    const hit = ray.intersectObjects(targets.map((c) => c.group), true)
      .find((h) => h.object.isMesh && isShown(h.object) && !mine(h.object) && !h.object.userData.underside);
    let free = hit ? hit.distance : 60, what = hit ? nameOf(comps[hit.object.userData.compId] || {}) : '';
    if (inside) {
      const q = new THREE.Vector3();
      for (let t = 0.5; t < free; t += 0.5) if (!inside(q.copy(end.p).addScaledVector(end.d, t))) { free = t; what = 'the enclosure wall'; break; }
    }
    return { free: r1(free), what };
  }
  // ---- router: shortest free path for every cable, on a 2.5 mm grid inside the enclosure
  const CELL = 2.5;
  const HOLE = /^(hole|window|vent|opening|trou|fen[eê]tre|a[eé]ration)/i; // volumes that mark an opening, not matter (French names of old scripts too)
  function buildGrid(encl) {
    const inside = insideOf(encl);
    const box = worldBox(encl);
    const n = [0, 1, 2].map((i) => Math.max(1, Math.ceil((box.max.getComponent(i) - box.min.getComponent(i)) / CELL)));
    const free = new Uint8Array(n[0] * n[1] * n[2]);
    // parts and solid printed pieces (volumes without wall), but not the holes
    const solid = roots({ shapes: true }).filter((c) => c.shape && !c.shape.wall && !HOLE.test(c.shape.name));
    const obs = [...roots(), ...solid].flatMap((c) => obbs(c, 0.9));
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      p.set(box.min.x + (i + 0.5) * CELL, box.min.y + (j + 0.5) * CELL, box.min.z + (k + 0.5) * CELL);
      if (!inside(p)) continue;
      let blocked = false;
      for (const b of obs) {
        if (!b.aabb.containsPoint(p)) continue;
        d.subVectors(p, b.center);
        if (b.axes.every((a, ai) => Math.abs(d.dot(a)) <= b.half[ai])) { blocked = true; break; }
      }
      if (!blocked) free[(i * n[1] + j) * n[2] + k] = 1;
    }
    const idx = (v) => [0, 1, 2].map((a) => Math.floor((v.getComponent(a) - box.min.getComponent(a)) / CELL));
    const at = (i, j, k) => (i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2] ? free[(i * n[1] + j) * n[2] + k] : 0);
    const center = (i, j, k) => new THREE.Vector3(box.min.x + (i + 0.5) * CELL, box.min.y + (j + 0.5) * CELL, box.min.z + (k + 0.5) * CELL);
    return { n, free, idx, at, center };
  }
  // nearest free cell to a point (within ~7 mm)
  function nearestFree(G, v) {
    const [i0, j0, k0] = G.idx(v);
    let best = null, bd = Infinity;
    for (let r = 0; r <= 3 && !best; r++) for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) for (let k = k0 - r; k <= k0 + r; k++) {
      if (!G.at(i, j, k)) continue;
      const d = G.center(i, j, k).distanceToSquared(v);
      if (d < bd) { bd = d; best = [i, j, k]; }
    }
    return best;
  }
  function astar(G, s, g) {
    const [nx, ny, nz] = G.n, id = (i, j, k) => (i * ny + j) * nz + k;
    const start = id(...s), goal = id(...g);
    const cost = new Float32Array(nx * ny * nz).fill(Infinity), from = new Int32Array(nx * ny * nz).fill(-1);
    const h = (c) => { const k = c % nz, j = ((c - k) / nz) % ny, i = (c - k - j * nz) / (nz * ny); return Math.hypot(i - g[0], j - g[1], k - g[2]); };
    const heap = [[h(start), start]];
    cost[start] = 0;
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [, c] = pop();
      if (c === goal) break;
      const k = c % nz, j = ((c - k) / nz) % ny, i = (c - k - j * nz) / (nz * ny);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
        if (!di && !dj && !dk) continue;
        if (!G.at(i + di, j + dj, k + dk)) continue;
        const nc = id(i + di, j + dj, k + dk), nd = cost[c] + Math.hypot(di, dj, dk);
        if (nd < cost[nc]) { cost[nc] = nd; from[nc] = c; push([nd + h(nc), nc]); }
      }
    }
    if (from[goal] < 0 && start !== goal) return null;
    const path = [];
    for (let c = goal; c >= 0; c = from[c]) {
      const k = c % nz, j = ((c - k) / nz) % ny, i = (c - k - j * nz) / (nz * ny);
      path.unshift(G.center(i, j, k));
      if (c === start) break;
    }
    return path;
  }
  // straighten the grid path: keep a point only when the next one can't be seen
  function pull(G, pts) {
    const clear = (a, b) => {
      const n = Math.ceil(a.distanceTo(b) / 1);
      for (let s = 1; s < n; s++) { const p = a.clone().lerp(b, s / n); if (!G.at(...G.idx(p))) return false; }
      return true;
    };
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !clear(pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
  let routeTimer = 0;
  function route() {
    const encl = enclosure();
    const ws = ctx.wires.filter((w) => w.kind !== 'usb' && w.ends);
    if (!encl) { ws.forEach((w) => { w.route = null; w.blocked = false; }); return 0; }
    const G = buildGrid(encl);
    let n = 0;
    for (const w of ws) {
      const s = nearestFree(G, w.ends.a1), g = nearestFree(G, w.ends.b1);
      const path = s && g ? astar(G, s, g) : null;
      w.blocked = !path;
      if (!path) { w.route = null; continue; }
      const pts = pull(G, path);
      // a cable lies on its route; drop the grid points too close to its ends
      const inner = pts.filter((p) => p.distanceTo(w.ends.a1) > 2 && p.distanceTo(w.ends.b1) > 2);
      w.route = { key: w.endKey, pts: inner };
      n++;
    }
    ctx.rebuildWiresFor();
    return n;
  }

  // the cables to check and buy: the wires of a ribbon or Dupont harness between
  // the same two parts make one cable; every other wire is a cable of its own
  const HARNESS = new Set(['ribbon', 'dupont']);
  function cableGroups() {
    const groups = new Map();
    for (const w of ctx.wires) {
      if (w.kind === 'usb' || !w.curve) continue;
      const ends = [w.from[0], w.to[0]];
      const key = HARNESS.has(w.kind) ? `${w.kind}:${[...ends].sort().join('|')}` : `wire:${ctx.wires.indexOf(w)}`;
      if (!groups.has(key)) {
        // a harness is named after the part at its far end from the perfboard
        const far = comps[ends.find((id) => id !== ctx.boardId) ?? ends[0]];
        const name = HARNESS.has(w.kind) ? nameOf(comps[far.dragRoot]) : (w.label || `${w.from.join('.')} → ${w.to.join('.')}`).split('·').pop().trim();
        groups.set(key, { key, name, wires: [] });
      }
      groups.get(key).wires.push(w);
    }
    const out = [...groups.values()];
    for (const g of out) if (g.wires.length > 1) g.name += ` · ${g.wires.length} wires`;
    return out;
  }
  function cables({ show = false, detail = false } = {}) {
    const encl = enclosure();
    const inside = encl ? insideOf(encl) : null;
    const parts = roots().map((c) => ({ c, boxes: obbs(c, -0.3) }));
    const inBox = (b, p) => {
      const d = new THREE.Vector3().subVectors(p, b.center);
      return b.axes.every((a, i) => Math.abs(d.dot(a)) <= b.half[i]);
    };
    const out = [], marksTodo = [];
    for (const g of cableGroups()) {
      let len = 0, plugs = 0, through = new Map(), escapes = false;
      const endsInfo = [];
      g.wires.forEach((w, wi) => {
        const ends = [endOf(w.from), endOf(w.to)];
        const nh = w.housings.filter((h) => h?.userData.needed).length;
        plugs = Math.max(plugs, nh);
        len = Math.max(len, w.curve.getLength() + nh * HOUSING);
        if (w.escapes || w.blocked) escapes = true;
        // free room in front of each end (same for all wires of a group: check the outer ones)
        if (wi === 0 || wi === g.wires.length - 1) {
          ends.forEach((e, i) => {
            const plug = !!w.housings[i]?.userData.needed;
            const need = plug ? HOUSING + BEND : 3;
            const c = clearance(e, w, inside);
            const prev = endsInfo[i];
            if (!prev || c.free < prev.free) endsInfo[i] = { side: nameOf(comps[e.c.dragRoot]), plug, need, ...c, p: e.p, d: e.d };
          });
        }
        // path: samples away from the plugs, against the other parts
        const pts = w.curve.getSpacedPoints(60);
        const A = pts[0], B = pts[pts.length - 1];
        const mineA = ownedBy(ends[0], w), mineB = ownedBy(ends[1], w);
        for (const p of pts) {
          if (p.distanceTo(A) < 5 || p.distanceTo(B) < 5) continue;
          for (const { c, boxes } of parts) for (const b of boxes) {
            if (mineA(b.mesh) || mineB(b.mesh) || b.mesh.userData.underside) continue;
            if (!inBox(b, p)) continue;
            const k = c.id;
            if (!through.has(k)) through.set(k, { name: nameOf(c), box: new THREE.Box3() });
            through.get(k).box.expandByPoint(p);
          }
        }
      });
      const kind = g.wires[0].kind;
      const r = { cable: g.name, length: `${r1(len / 10)} cm` };
      if (plugs) {
        const std = DUPONT_CM.find((cm) => cm * 10 >= len * 1.05);
        const what = plugs === 2 ? 'Dupont F-F' : 'Dupont cable with one plug';
        r.buy = std ? `${what} ${std} cm (${r1(std - len / 10)} cm spare to tuck away)` : 'over 30 cm: needs an extension';
      } else r.cut = `${Math.ceil(len / 10 + 1)} cm of wire (1 cm margin)`;
      r.room = endsInfo.filter(Boolean).map((e) => `${e.side}: ${e.free >= 60 ? '60+' : e.free} / ${e.need} mm ${e.free >= e.need ? '✓' : `✗ (runs into ${e.what || '?'})`}`);
      const problems = [];
      for (const e of endsInfo.filter(Boolean)) if (e.free < e.need) {
        problems.push(`plug at ${e.side}: ${e.free} mm free of ${e.need}`);
        marksTodo.push(['line', e, `${g.name}: ${e.free}/${e.need} mm`]);
      }
      for (const t of through.values()) {
        problems.push(`runs through ${t.name}`);
        marksTodo.push(['box', t.box.expandByScalar(1.5), `${g.name} runs through ${t.name}`]);
      }
      if (escapes) problems.push('no free path inside the enclosure');
      r.ok = problems.length === 0;
      if (problems.length) r.problems = problems;
      r.type = kind;
      if (detail) Object.assign(r, { mm: len, name: g.name.split(' · ')[0], ends: g.wires.map((w) => [w.from, w.to]), colors: g.wires.map((w) => w.color), wire: ctx.wires.indexOf(g.wires[0]) });
      out.push(r);
    }
    if (show) {
      const publish = ctx.live.publish;
      ctx.live.publish = () => {};
      try {
        clearMarks('cable', { share: false });
        for (const [t, a, text] of marksTodo) {
          if (t === 'box') markBox(a, 0xff3b30, text, 'cable');
          else measure(a.p.toArray(), a.p.clone().addScaledVector(a.d, a.need).toArray(), { label: text, color: 0xff3b30, kind: 'cable' });
        }
      } finally { ctx.live.publish = publish; }
      shareMarks();
    }
    return out;
  }

  // the list of cables in the left panel, refreshed after each change
  let cableTimer = 0;
  function refreshCables() {
    clearTimeout(cableTimer);
    cableTimer = setTimeout(() => ctx.realPose(() => {
      route();
      const el = $('cable-list');
      if (!el) return;
      const esc = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
      const list = cables({ detail: true });
      el.innerHTML = list.map((c) => `<li class="${c.ok ? 'ok' : ''}" data-wire="${c.wire}" tabindex="0" role="button" title="Its kind, its colour"><b>${esc(c.cable)}</b> <span class="mono">${c.length}</span>
        <small>${esc(c.buy || c.cut)}</small>${(c.problems || []).map((p) => `<small class="bad">${esc(p)}</small>`).join('')}</li>`).join('')
        || '<li class="ok none">No cable between the parts.</li>';
      const bad = list.filter((c) => !c.ok).length;
      const count = $('cable-count');
      if (count) count.innerHTML = list.length ? `${list.length}${bad ? `<b class="bad-n" title="${bad} with a problem">${bad}</b>` : ''}` : '';
    }), 250);
  }

  // ---------------------------------------------------------------- perfboard
  // read or change the perfboard: size in holes (cols, rows), real size (mm),
  // standoffs, and its items: { items: { esp: { at: [0, 2], mount: 'solder' } } }.
  // The old keys (blocks, espMount, screenConn, sensorConn, screenMount) still work.
  function needBoard() { if (!ctx.boardId) throw new Error('this project has no perfboard'); }
  function board(opts) {
    needBoard();
    if (opts) {
      let screenMount;
      ctx.changeLayout((l) => {
        const { board: b, screenMount: sm } = patchBoard(l, opts);
        screenMount = sm;
        for (const k of Object.keys(l)) delete l[k];
        Object.assign(l, b);
      });
      if (screenMount !== undefined) set('screen', { mount: screenMount });
    }
    const l = ctx.getLayout(), r = ctx.boardReport();
    return {
      cols: l.cols, rows: l.rows, ...(l.mm ? { mm: l.mm } : {}), size: `${r1(r.w)} × ${r1(r.d)} mm`,
      standoff: l.standoff || { len: 6, side: 'under' },
      items: Object.fromEntries(Object.entries(l.items).map(([k, v]) => [k, { ...v, size: r.items[k] ? [r.items[k].w, r.items[k].h] : null }])),
      warnings: r.warnings,
    };
  }
  // move an item on the board, in holes: block('sensor', [25, 6])
  function block(id, at) {
    needBoard();
    const items = ctx.getLayout().items;
    if (!items[id]) throw new Error(`unknown board item: ${id} (${Object.keys(items).join(', ')})`);
    ctx.changeLayout((l) => { l.items[id].at = [...at]; });
    return { warnings: ctx.boardReport().warnings, cables: cables().filter((c) => !c.ok) };
  }

  // ---------------------------------------------------------------- camera
  const DIRS = {
    iso: [1, 0.85, 1.25], iso2: [-1, 0.85, 1.25], back: [0.35, 0.6, -1],
    front: [0, 0.18, 1], left: [-1, 0.18, 0], right: [1, 0.18, 0], top: [0, 1, 0.001],
  };
  // frame the electronics (or the given ids) from a named direction or a vector
  function view(dir = 'iso', { ids, margin = 1.15 } = {}) {
    const box = new THREE.Box3();
    const list = ids ? members(ids) : roots({ shapes: true });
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
    for (const c of Object.values(comps)) if (c.reference) c.group.visible = !on && !c.group.userData.viewOff && (ctx.refsShown?.() ?? true);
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
    const objs = [...Object.values(comps).map((c) => c.group), ...ctx.wireMeshes(), ...ctx.wires.flatMap((w) => (w.housings || []).filter(Boolean)), marks];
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

  // ---- what is on the perfboard ----
  const ohmsOf = (item, value) => {
    if (item.parts?.[0].type !== 'resistor') return String(value);
    const o = ctx.PB.ohms(value);
    if (!o) throw new Error(`${value} is not a resistance (try 4.7k, 10 kΩ, 1M)`);
    return ctx.PB.ohmsText(o);
  };
  const netIndex = (x) => (typeof x === 'number' ? x : (ctx.getBoardDef().nets || []).findIndex((n) => n.name === x || n.net === x || n.pins.includes(x)));
  function itemOf(id) {
    const it = ctx.getBoardDef().items[id], r = ctx.boardReport();
    return { id, kind: it.kind, ...(it.part ? { part: it.part } : {}), ...(it.value ? { value: it.value } : {}), ...ctx.getLayout().items[id],
      size: r.items[id] ? [r.items[id].w, r.items[id].h] : null, holes: Object.fromEntries(Object.entries(ctx.board().holes).filter(([p]) => p.startsWith(`${id}.`)).map(([p, h]) => [p.slice(id.length + 1), h])), warnings: r.warnings };
  }

  const ink = {
    state, describe: (id) => (ctx.isGroup(id) ? describeGroup(id) : describe(root(id))), set, move, turn, drop,
    shape, remove, clearShapes, measure, refreshCables,
    // of the build as it is, also while the board lies on its bench
    collisions: (o) => ctx.realPose(() => collisions(o)), fits: (id, o) => ctx.realPose(() => fits(id, o)), cables: (o) => ctx.realPose(() => cables(o)), board, block, route: () => ctx.realPose(route), markBox: (min, max, text, color = 0xff3b30) => markBox(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)), color, text),
    clearMarks: (kind) => clearMarks(kind), view,
    // the volume that counts as the enclosure (its id), or null
    enclosure: () => enclosure()?.id ?? null,
    // everything that would go wrong for real: collisions, what sticks out of the
    // enclosure, the perfboard, the cables, the connections. Empty when all is well
    check: (o) => ctx.problems(o), // { notes: true }: the openings to make too
    markZone: ({ min, max }, text) => markBox(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)), 0xff3b30, text, 'check'), clean, say, showBanner, setMarks, section,
    // one thing, several, a group, or nothing: select('tp'), select(['tp', 'shape1']), select(null)
    select(ids) { ctx.select(ids ? units(ids) : null); return ctx.getPicked(); },
    // groups: named sets of parts, volumes and other groups, saved with the variant
    groups: () => structuredClone(ctx.getGroups()),
    group(name, ids = ctx.getPicked()) { return describeGroup(ctx.makeGroup(units(ids), name)); },
    ungroup(id) {
      if (!ctx.isGroup(id)) throw new Error(`${id} is not a group (see ink.groups())`);
      ctx.ungroup([id]);
      return structuredClone(ctx.getGroups());
    },
    // alone on screen: open('lid'), open(null) for the whole scene. Only the view changes
    open(id = null) { ctx.openThing(id); return id; },
    // copies beside the originals, without their connections; returns the new ids
    duplicate: (ids) => ctx.duplicateThings(units(ids)).then((l) => [...l]),
    mode: (m) => ctx.setMode({ build: 'design', simulate: 'proto', run: 'proto', stop: 'design' }[m] || m), wires: (on) => ctx.setShowWires(on),
    config: (name) => ctx.variantConfig(name),
    // run a script with `ink` and `args` in scope: a path of the project first
    // (ink.run('enclosures/compact-cube.js')), else of the app (tests/baseline/check.js)
    async run(path, args = {}) {
      let code = await ctx.store.readText(path);
      if (code === null) {
        const r = await fetch(path, { cache: 'no-store' });
        if (!r.ok) throw new Error(`${path}: not found in the project nor in the app`);
        code = await r.text();
      }
      return new Function('ink', 'args', `return (async () => {\n${code}\n})()`)(ink, args);
    },
    // save the current scene as a variant of the project (needs dryfit.py)
    async save(name) { return ctx.store.writeVariant(ctx.variantConfig(name)); }, load: (cfg) => ctx.applyVariant(cfg), undo: ctx.undo, redo: ctx.redo,
    project: () => ctx.getProject(),
    // the simulation: ink.sim() reads it (time, supply, what each part shows);
    // ink.sim('tp', { usb: true }) acts on a part (its controls, by key; 'firmware'
    // for the stub's); ink.sim({ step: 3600 }) runs it an hour at once
    sim(id, values) {
      const s = ctx.sim;
      if (id && typeof id === 'object') {
        if (id.step) s.step(Number(id.step));
        return ink.sim();
      }
      if (id) {
        const inst = id === 'firmware' ? s.firmware : s.parts[id];
        if (!inst) throw new Error(`${id} has no behaviour (parts with one: ${Object.keys(s.parts).join(', ') || 'none'})`);
        for (const [k, v] of Object.entries(values || {})) {
          const c = (inst.controls || []).find((x) => x.key === k);
          if (!c) throw new Error(`${id} has no control ${k} (controls: ${(inst.controls || []).map((x) => x.key).join(', ') || 'none'})`);
          if (c.type === 'button') c.set(); else c.set(v);
        }
      }
      const text = (inst) => Object.fromEntries((inst.readouts?.(s) || []).map((r) => [r.label, readoutText(r)]).filter(([k, v]) => k && v !== null));
      const out = {
        time: new Date(s.t * 1000).toLocaleString('en-GB'),
        supplied: s.supplied,
        load_mA: +s.load().toFixed(3),
        parts: Object.fromEntries(Object.entries(s.parts).map(([pid, inst]) => [pid, text(inst)])),
      };
      if (s.firmware) out.firmware = text(s.firmware);
      return out;
    },
    // the parts library: ids, or one part's metadata (pins, description)
    library: (id) => (id ? ctx.lib.meta(id) : ctx.lib.ids),
    // add a library part to the project (saved in dryfit.json):
    // add('sensor2', 'sensors/aht20-bmp280', { p: [60, 0, 40], r: [0, 90, 0], label: 'Outside sensor' })
    // a component goes on the perfboard (added when there is none), and so does a
    // module given holes: add('r1', 'components/resistor', { at: [4, 2], rot: 1, value: '4.7k' }),
    // add('imu', 'sensors/…', { at: [12, 3] }); at: [column, row], rot: quarter turns
    async add(id, part, { p, r = [0, 0, 0], label, params, at, rot, value, pins, page } = {}) {
      if (ctx.taken(id) || ctx.getBoardDef()?.items?.[id]) throw new Error(`${id} already exists`);
      if (!/^[A-Za-z][\w-]*$/.test(id)) throw new Error('an id is a letter followed by letters, digits, - or _');
      if (!ctx.lib.meta(part)) throw new Error(`unknown part ${part} (see ink.library())`);
      const m = ctx.lib.meta(part);
      if (m.category === 'prototyping') { await ctx.addBoard(p, id); return board(); }
      if (m.mounts === 'perfboard' || at) {
        if (!m.mounts && !m.footprint) throw new Error(`${part} has no pins that fit the holes of a perfboard${m.offGrid ? `. ${m.offGrid}` : ''}`);
        const item = m.mounts ? ctx.PB.itemFrom(m.item, { pins, value: value === undefined ? undefined : ohmsOf(m.item, value) })
          : { kind: 'module', part, name: `The ${label || m.name}`, label: label || m.name, labelY: 12 };
        if (m.mounts && label) item.label = label;
        await ctx.addItem(id, item, { at, rot, page });
        return itemOf(id);
      }
      p ||= [0, 0, 0];
      await ctx.editProject((pr) => {
        pr.parts[id] = { part, ...(label ? { label } : {}), ...(params ? { params } : {}), home: { p, r } };
        ctx.pagePlace(pr, id, page);
      }, () => {
        set(id, { p, r }); // the home keeps only a turn about y: place it exactly
        ctx.joinOpen(id); // the group that is open on screen, if there is one
      });
      return describe(root(id));
    },
    // a part that is not in the library: a block of its size with its pins, kept in
    // the project. standin({ name: 'MPU6050', size: [W, D, H], pins: ['VCC', …], pins2: […] })
    // → its part id, for add(); standin(partId, {…}) changes it, standin(partId, null) removes it
    async standin(a, b) {
      const id = typeof a === 'string' ? a : ctx.ownId(a.name || '');
      const def = typeof a === 'string' ? b && { ...ctx.getProject().library?.[a], ...b } : a;
      if (typeof a === 'string' && !ctx.getProject().library?.[a]) throw new Error(`no stand-in ${a} (${Object.keys(ctx.getProject().library || {}).join(', ') || 'none'})`);
      await ctx.setStandin(id, def);
      return def ? { id, ...ctx.lib.meta(id) } : null;
    },
    // another library part in place of one, connections kept: swap('imu', 'sensors/mpu6050', { pins: { INT: 'IRQ' } })
    async swap(id, part, { pins } = {}) { await ctx.swapPart(id, part, pins); return ink.connections(); },
    // a ready-made circuit on an empty project: starter() lists them, starter('sensor')
    async starter(id) {
      if (!id) return ctx.starters.map(({ id, name, text }) => ({ id, name, text }));
      await ctx.applyStarter(id);
      return ink.state();
    },
    // the scene as it is on screen, a data: URL (dryfit.py --ink "ink.picture()" --out it.png);
    // picture('front', { ids }) looks from there first, as view() does
    async picture(from, o) {
      if (from) { ink.view(from, o); await new Promise((r) => setTimeout(r, 60)); }
      ctx.renderer.render(scene, camera);
      return ctx.renderer.domElement.toDataURL('image/png');
    },
    // load the page again: the library has a new part
    reload() { setTimeout(() => location.reload(), 150); return 'the page loads again: wait a few seconds'; },
    // remove a part, or something on the perfboard, with its connections; the
    // perfboard itself goes with everything on it
    async removePart(id) {
      const pr0 = ctx.getProject(), item = id.replace(/^@/, '');
      const onBoard = !!ctx.getBoardDef()?.items?.[item] && (id[0] === '@' || !pr0.parts[id]);
      if (!onBoard && !pr0.parts[id]) throw new Error(`no part ${id} in the project`);
      await ctx.editProject((pr) => (onBoard ? ctx.removeItem(pr, item) : ctx.removeFrom(pr, id)));
      return Object.keys(ctx.getProject().parts);
    },
    // something on the perfboard: item('r1') reads it, item('r1', { at: [3, 2], rot: 1,
    // value: '4.7k' }) changes it (also label, mount, conn, and pins: [names] of a header,
    // face: 'over' | 'flat' of a module whose header goes on either face)
    async item(id, { value, pins, label, options, ...place } = {}) {
      needBoard();
      if (!ctx.getBoardDef().items[id]) throw new Error(`unknown board item: ${id} (${Object.keys(ctx.getBoardDef().items).join(', ')})`);
      const bad = Object.keys(place).filter((k) => !['at', 'rot', 'mount', 'conn', 'face'].includes(k));
      if (bad.length) throw new Error(`an item has no ${bad.join(', ')} (at, rot, mount, conn, face, value, pins, label, options)`);
      if (value !== undefined || pins || label !== undefined || options) await ctx.editItem(id, { value, pins, label, options });
      if (Object.keys(place).length) ctx.changeLayout((l) => {
        const next = { ...l.items[id], ...place, ...(place.rot !== undefined ? { rot: ((place.rot % 4) + 4) % 4 } : {}) };
        if (!next.rot) delete next.rot;
        l.items[id] = next;
      });
      return itemOf(id);
    },
    // a loose module goes in the holes of the perfboard, or back on the mat; its
    // connections stay
    async mount(id, at = null) { await ctx.putOnBoard(id, at); return itemOf(id); },
    async unmount(id) { await ctx.takeOffBoard(id); return describe(root(id)); },
    // connect several pins together under one name: net('3.3 V', ['esp.3V3', 'r1.A', '@header1.2'])
    async net(name, pins) {
      for (const k of pins.slice(1)) {
        try { await ctx.connectPins(pins[0], k); } catch (err) { if (!/already connected/.test(err.message)) throw err; }
      }
      const i = ctx.boardId ? netIndex(pins.map((k) => k.replace(/^@/, '')).find((k) => netIndex(k) >= 0) ?? '') : -1;
      if (i >= 0) await ctx.editProject((pr) => { pr.parts[ctx.boardId].nets[i].name = name; });
      return i >= 0 ? { name, underBoard: [...ctx.getBoardDef().nets[i].pins] } : { name, pins };
    },
    // the wires under the board. runs() lists them; runs('Ground', [['esp.GND', [6, 4]], [[6, 4], 'r2.B']])
    // draws those of one connection by hand (an end is a pin or a hole); runs('Ground', null): automatic again
    runs(net, pairs) {
      needBoard();
      if (net !== undefined) {
        const i = netIndex(net), nets = ctx.getBoardDef().nets || [], H = ctx.board().holes;
        if (i < 0) throw new Error(`no connection ${net} under the board (${nets.map((n) => n.name).join(', ') || 'none'})`);
        for (const end of (pairs || []).flat(1)) if (typeof end === 'string' && !nets[i].pins.includes(end)) throw new Error(`${end} is not a pin of ${nets[i].name} (${nets[i].pins.join(', ')})`);
        ctx.changeLayout((l) => {
          const runs = ctx.PB.tidyRuns([...ctx.PB.forgetRuns(l, H, nets, i), ...(pairs || [])], H);
          if (runs.length) l.runs = runs; else delete l.runs;
        });
      }
      const names = ctx.getBoardDef().nets || [], u = ctx.board().under;
      return { wires: u.wires.map((w) => ({ net: names[w.net]?.name ?? null, from: w.a, to: w.b, byHand: w.hand })), warnings: u.issues.map((x) => x.text) };
    },
    // a cable: its kind (every wire between the same two parts) and its colour, by
    // index in project().wires or by id
    async cable(which, { kind, color } = {}) {
      const i = typeof which === 'number' ? which : ctx.getProject().wires.findIndex((w) => w.id === which);
      if (!ctx.getProject().wires[i]) throw new Error(`no wire ${which} (see ink.project().wires)`);
      await ctx.wireKind(i, { kind, color });
      return structuredClone(ctx.getProject().wires[i]);
    },
    // connect two pins: connect('screen.BUSY', 'esp.GPIO10'), or '@header1.2' for a pin
    // of a header or a pad. The cable, the
    // connector on the perfboard and the wire under it follow. disconnect takes
    // one pin out of what it is tied to; connections() lists them all.
    connect: (a, b) => ctx.connectPins(a, b).then((r) => r.text),
    disconnect: (a) => ctx.disconnectPin(a).then((r) => r.text),
    // draw the connection of a pin as a name at each of its pins instead of
    // lines: label('screen.BUSY') finds a name, label('screen.BUSY', 'BUSY')
    // gives one, label('screen.BUSY', null) draws the lines again. A name in use
    // is refused; { merge: true } connects the two. connect() takes a name too.
    label: (pin, name, { merge = false } = {}) => ctx.labelPin(pin, name, { merge }).then((r) => r.text),
    connections() {
      const nl = ctx.getNetlist();
      const name = (k) => k.replace(/^@/, '');
      return {
        connections: nl.nodes.filter((n) => n.pins.length > 1).map((n) => ({ name: n.name, kind: n.kind, ...(n.label ? { label: n.label } : {}), pins: n.pins.map(name) })),
        free: Object.fromEntries(nl.blocks.map((b) => [b.id, b.pins.filter((p) => (nl.nodeOf.get(p.key)?.pins.length || 0) < 2).map((p) => p.pin)]).filter(([, l]) => l.length)),
      };
    },
    // the blueprint: sheet() opens it, sheet(false) closes it, sheet('svg')
    // or sheet('svg', 'paper') returns the drawing
    sheet: (what = true, theme) => ctx.sheet(what, theme),
    // a block of the blueprint: sheetBlock('r1') reads it, sheetBlock('r1', { at: [x, y], turn: 1 })
    // moves it (mm on the page) and turns it (quarter turns, for a symbol)
    sheetBlock: (id, o) => ctx.sheetBlock(id, o),
    // the build guide: guide() reads its steps and what is ticked, guide({ open: 'wires' | true | false }),
    // guide({ done: [task ids] }), guide({ undone: [task ids] })
    guide({ open, done, undone } = {}) {
      if (done) ctx.guide.mark([].concat(done), true);
      if (undone) ctx.guide.mark([].concat(undone), false);
      if (open !== undefined) ctx.guide.setOpen(open);
      return ctx.guide.read();
    },
    // add a wire between two anchors: wire(['board', 'sensor.SDA'], ['sensor2', 'SDA'], { kind: 'dupont', color: '#2f80ed' })
    // kind: dupont | ribbon | solder; anchors: ink.describe(id) lists none, ink.library(part).pins does
    async wire(from, to, { kind = 'dupont', color = '#888888', label, id, ...rest } = {}) {
      const def = { ...(id ? { id } : {}), from, to, kind, color, ...(label ? { label } : {}), ...rest };
      if (kind === 'dupont') Object.assign(def, { radius: 0.62, housingA: true, housingB: true, lift: 6, sag: 0.16, ...rest });
      if (kind === 'solder') Object.assign(def, { style: 'floor', ...rest });
      await ctx.editProject((pr) => { pr.wires.push(def); });
      return ctx.getProject().wires.length - 1;
    },
    // remove wires: by index in project().wires, by id, or every wire between two parts
    async unwire(which, other) {
      const match = (w, i) => (other !== undefined
        ? [w.from[0], w.to?.[0]].sort().join('|') === [which, other].sort().join('|')
        : typeof which === 'number' ? i === which : w.id === which);
      let n = 0;
      await ctx.editProject((pr) => { pr.wires = pr.wires.filter((w, i) => !(match(w, i) && ++n)); });
      return n;
    },
    three: { THREE, scene, camera, controls, comps },
    help() {
      return `ink — drive dryfit (units: mm and degrees)
  state()                         parts, shapes, overall size of the electronics
  set(id, {p:[x,y,z], r:[rx,ry,rz], ...options})   place a part, set its options (see library(part).options:
       screen mount 'standoffs'|'screws', sensor header 'none'|'up'|'down', holder cell 'none'|'liitokala-34b'|…)
  move(id,[dx,dy,dz]) · turn(id,'x'|'y'|'z',deg) · drop(id, y|idBelow)
       move and turn also take a group, or a list of ids: they go together, turned about their common centre
  group('Lid', ['screen', 'shape4']) · ungroup('lid') · groups()   named sets, saved with the variant
  open('lid') · open(null)        a group alone on screen (the view only) · duplicate(ids)   copies, not connected
  shape({type, dims:[x,y,z], p, r, name, color, opacity, radius, profile})
        type: box | rbox | cylinder | extrude (profile = outline [[z,y],…] extruded along x)
        wall: wall thickness in mm (shows the usable inside of the shell)
  remove(id) · clearShapes()
  check()                         everything that would go wrong: collisions, enclosure, perfboard, cables, connections
  collisions({margin, shapes})    parts that go into each other (red zones)
  fits(shapeId, {wall})           does each part fit in the volume (wall: the volume's own)?
  guide()                         the build guide: what to gather, place, solder, test, and what is ticked
                                  guide({open:'wires'|true|false}) · guide({done:[ids]}) · guide({undone:[ids]})
  cables({show})                  length of each cable, Dupont to buy, room in front of the plugs, path
  board({cols, rows, mm, pcb, standoff:{len, side:'under'|'over'}, items:{esp:{at:[c,r], mount}, screen:{conn}, …}})
                                  pcb: true draws a made circuit board · mount 'socket'|'socket-low'|'solder'|'flush' · conn 'dupont'|'angle'|'solder'|'jst'
  item(id, {at:[c,r], rot, mount, conn, value, pins, label, options:{color}})   read or change something on the board (rot: quarter turns)
  add('r1', 'components/resistor', {at:[c,r], rot, value:'4.7k'})   put something in its holes (also modules, with at)
  mount(id, [c,r]) · unmount(id)  a loose module onto the board, and back; its connections stay
  net('3.3 V', ['esp.3V3', 'r1.A', '@header1.2'])   pins tied together · runs() · runs('Ground', [[pin|hole, pin|hole],…]|null)
                                  the wires under the board: list them, draw them by hand, or automatic again
  cable(i, {kind:'dupont'|'ribbon'|'solder', color})   change a cable (index in project().wires)
  section('x'|'y'|'z', mm, {keep:'-'|'+'})   section view · section(null) to stop
  measure([x,y,z],[x,y,z], {label}) · markBox(min, max, text) · clearMarks()
  view('iso'|'iso2'|'front'|'back'|'left'|'right'|'top'|[x,y,z], {ids})
  clean(true|false) · say('text') · select(id | [ids] | null) · mode('run'|'build') · wires(false)
  config() (the scene as a variant) · load(variant) · undo() · redo()
  project() · library(id?)       the project (parts, wires) · the parts library
  sim() · sim('tp', {usb: true}) · sim({step: 3600})   the simulation: read it, act on a part, run it
  add(id, part, {p, r, label}) · removePart(id)    add / remove a part (saved in dryfit.json)
  standin({name, size:[W,D,H], pins:[…], pins2:[…]})   a part the library does not have: a block with its pins, for add()
  swap(id, part, {pins:{old:new}})   another library part in its place, connections kept
  starter() · starter('sensor')   a ready-made circuit on an empty project · reload()   the page, when the library has a new part
  picture(from?, {ids})           the scene as a PNG data URL (dryfit.py --ink "ink.picture('iso')" --out scene.png)
  connect('screen.BUSY', 'esp.GPIO10') · disconnect('screen.BUSY') · connections()   connections, pin to pin:
       the cable, the board's connector and the wire under it follow · sheet(true|false|'svg')  the blueprint
  label('screen.BUSY', 'BUSY'|null, {merge})   a name at each pin instead of lines · connect('sensor.INT', 'BUSY') by name
  sheetBlock('r1', {at:[x,y], turn:1})   move or turn a block of the blueprint
  wire(from, to, {kind, color, label}) · unwire(index|id) · unwire(partA, partB)   cables, ends as [part, anchor]
  run('enclosures/desk.js', {D: 42})   run a script of the project (or of the app)
  save('Name')                    save the scene, its parts and its connections as a variant of the project`;
    },
  };
  return ink;
}
