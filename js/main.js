// inkstation – 3D assembly simulator: scene, wires, drag & drop, UI, loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadLibrary } from '../parts/library.js';
import { MAT } from '../parts/common.js';
import { migrateConfig, migrateBoard, patchBoard, toDeg, toRad, VARIANT_FORMAT } from './project.js';
import { Station, WAKE_S, REFRESH_S, CAPACITY } from './sim.js';
import { createEpaper } from './epaper.js';
import { INFO, WIRE_KIND } from './info.js';
import { buildShape, dimsText, SHAPE_COLORS, SHAPE_TYPES, DESK_PROFILE } from './shapes.js';
import { installAgent } from './agent.js';
import { installLive } from './live.js';
import { openStorage, getSession, openProject, createProject, saveProjectAs, writeVariantIn } from './storage.js';
import { libraryView, openPartSheet, closePartSheet } from './library-ui.js';
import { projectDialog, chooseFolder } from './project-dialog.js';

const lib = await loadLibrary();
const PB = lib.module('prototyping/perfboard');
// the open project: ?project=<folder anywhere on disk>, or the one dryfit.py
// was started on (js/storage.js reads and writes its files)
const store = await openStorage(new URLSearchParams(location.search).get('project'));
if (!store) { // no project to open: the home screen
  location.replace('./');
  await new Promise(() => {});
}
const PROJECT_DIR = store.path; // its absolute folder: also its identity in the live sync
let project = await store.readProject();
if (project.format !== 'dryfit-project') throw new Error(`${PROJECT_DIR}: dryfit.json is not a dryfit project`);
document.title = `${project.name} · dryfit`;
// browser storage is per project (the inkstation keeps the keys it always had)
const skey = (k) => (store.isDefault ? k : `${k}@${PROJECT_DIR}`);
const inProject = (rel) => `${PROJECT_DIR}${PROJECT_DIR.includes('\\') ? '\\' : '/'}${rel}`.replace(/([\\/])[\\/]+/g, '$1');
// the project's perfboard, if it has one: the part that carries board items
const BOARD_ID = Object.keys(project.parts).find((id) => project.parts[id].items) ?? null;
let BOARD_DEF = BOARD_ID ? project.parts[BOARD_ID] : null;
// the inkstation simulation (wake cycle, battery, e-paper) runs only for a project
// that asks for it; part behaviours replace it in migration step 6
const SIM = project.simulation === 'inkstation';
if (!SIM) document.body.classList.add('nosim');
if (!BOARD_ID) document.body.classList.add('noboard');
const D2R = Math.PI / 180;
const MAT_W = 400, MAT_D = 300;
const $ = (id) => document.getElementById(id);
const fr = (x, d = 1) => x.toFixed(d).replace('.', ',');
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// =====================================================================
// Renderer, scene, camera
// =====================================================================
const container = $('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.className = 'labels';
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16181c);
scene.fog = new THREE.Fog(0x16181c, 900, 1800);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 1, 4000);
const VIEW_3D = { pos: new THREE.Vector3(30, 300, 330), target: new THREE.Vector3(0, 0, 5) };
const VIEW_TOP = { pos: new THREE.Vector3(0, 560, 0.01), target: new THREE.Vector3(0, 0, 0) };
camera.position.copy(VIEW_3D.pos);

scene.add(new THREE.HemisphereLight(0xfff6ea, 0x30343a, 0.7));
const sun = new THREE.DirectionalLight(0xfff0dd, 2.4);
sun.position.set(140, 320, 180);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 220, bottom: -220, near: 50, far: 900 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.4;
scene.add(sun);

// ---------- table and cutting mat ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
const woodTex = canvasTex(1024, 1024, (ctx, w, h) => {
  ctx.fillStyle = '#5c3f28';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    const v = Math.sin(y * 0.05) * 10 + Math.sin(y * 0.013) * 14 + Math.random() * 8;
    ctx.fillStyle = `rgba(${v > 0 ? '255,220,180' : '20,10,5'},${Math.abs(v) / 120})`;
    ctx.fillRect(0, y, w, 2);
  }
}, 3);
const table = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1800), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75 }));
table.rotation.x = -Math.PI / 2;
table.position.y = -2;
table.receiveShadow = true;
scene.add(table);

const matTex = canvasTex(2000, 1500, (ctx, w, h) => {
  const s = w / MAT_W;
  ctx.fillStyle = '#2a5a4a';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x <= MAT_W; x += 10) {
    ctx.fillStyle = x % 50 === 0 ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.13)';
    ctx.fillRect(x * s - (x % 50 === 0 ? 1.5 : 0.75), 0, x % 50 === 0 ? 3 : 1.5, h);
  }
  for (let z = 0; z <= MAT_D; z += 10) {
    ctx.fillStyle = z % 50 === 0 ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.13)';
    ctx.fillRect(0, z * s - (z % 50 === 0 ? 1.5 : 0.75), w, z % 50 === 0 ? 3 : 1.5);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = 'bold 22px system-ui, Arial';
  for (let x = 50; x < MAT_W; x += 50) ctx.fillText(`${x / 10}`, x * s + 6, 26);
  ctx.font = 'bold 26px system-ui, Arial';
  ctx.fillText(`${project.name} · 1 carreau = 1 cm`, 24, h - 24);
});
const mat = new THREE.Mesh(new THREE.BoxGeometry(MAT_W, 2, MAT_D), [
  ...Array(2).fill(new THREE.MeshStandardMaterial({ color: 0x1f4337 })),
  new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.85 }),
  ...Array(3).fill(new THREE.MeshStandardMaterial({ color: 0x1f4337 })),
]);
mat.position.y = -1;
mat.receiveShadow = true;
scene.add(mat);

// =====================================================================
// Parts
// =====================================================================
const ep = createEpaper();
const epTex = new THREE.CanvasTexture(ep.canvas);
epTex.colorSpace = THREE.SRGBColorSpace;
epTex.magFilter = THREE.NearestFilter;
epTex.generateMipmaps = false;
epTex.minFilter = THREE.LinearFilter;
$('epd-holder').appendChild(ep.canvas);

const comps = {};
const pickRoots = [];
const wires = [];
let selected = null;
let showWires = true;
// undo / redo: snapshots of the whole configuration (see "Configurations" below)
const hist = { list: [], idx: -1, timer: 0, restoring: false };
const liveBus = { publish() {}, publishConfig() {} }; // filled in by live.js when dryfit.py is running
let mode = 'proto';
// display preferences (mode, cables, mug, labels, open panels, camera…) survive a reload
const PREFS_KEY = skey('inkstation-sim-prefs-v1');
let prefsReady = false;
let ready = false; // set once the whole scene exists

function tag(obj, id) {
  obj.traverse((o) => { if (o.isMesh || o.isLine) o.userData.compId = id; });
}

function addComp(id, built, { pos = [0, 0], ry = 0, dragRoot = null, label, labelY = 20, labelZ = 0 } = {}) {
  const c = { id, ...built, dragRoot: dragRoot || id, home: { x: pos[0], z: pos[1], ry, y: built.group.position.y } };
  if (!dragRoot) {
    scene.add(built.group);
    built.group.position.x = pos[0];
    built.group.position.z = pos[1];
    built.group.rotation.y = ry;
    pickRoots.push(built.group);
  }
  tag(built.group, id);
  comps[id] = c;
  if (label) {
    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = label;
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); select(id); });
    const obj = new CSS2DObject(el);
    obj.position.set(0, labelY, labelZ);
    built.group.add(obj);
    c.labelEl = el;
  }
  return c;
}

// ---------- the perfboard is rebuilt whenever its layout changes ----------
const BOARD_KEY = skey('inkstation-sim-board-v1');
const OPTIONS_KEY = skey('inkstation-sim-options-v1');
const homeOf = (h = {}) => ({ x: h.p?.[0] ?? 0, z: h.p?.[2] ?? 0, ry: (h.r?.[1] ?? 0) * D2R, y: h.p?.[1] ?? 0 });
const BOARD_HOME = homeOf(BOARD_DEF?.home);
// options a variant sets on a part (e.g. the screen's mount), applied by the part itself
const partOptions = (() => {
  try { return JSON.parse(localStorage.getItem(OPTIONS_KEY) || '{}') || {}; } catch { return {}; }
})();
// the perfboard layout (variant side): null when the project has no perfboard
const defaultLayout = () => {
  const first = Object.values(BOARD_DEF.presets || {})[0]?.board;
  return PB.cloneLayout(first || { cols: 20, rows: 12, items: Object.fromEntries(Object.keys(BOARD_DEF.items).map((id, k) => [id, { at: [0, k * 2] }])) });
};
let layout = !BOARD_ID ? null : (() => {
  try {
    const { board: b, screenMount } = migrateBoard(JSON.parse(localStorage.getItem(BOARD_KEY) || 'null'));
    if (screenMount && screenMount !== 'standoffs') partOptions.screen = { ...(partOptions.screen || {}), mount: screenMount };
    if (b?.items) return b;
  } catch { /* ignore */ }
  return defaultLayout();
})();
let board = null;
// An option's value: the variant's, else the project's (dryfit.json), else the
// part's own default. A model applies an option either live (a function in its
// `options`, e.g. the screen's mount) or when it is built (e.g. the sensor's
// header): the part is then built again.
function optionsOf(id) {
  return { ...(project.parts[id]?.options || {}), ...(partOptions[id] || {}) };
}
function buildOptions(id, partId) {
  const declared = lib.meta(partId).options || {};
  const eff = optionsOf(id);
  return Object.fromEntries(Object.keys(declared).filter((k) => eff[k] !== undefined).map((k) => [k, eff[k]]));
}
function applyPartOptions() {
  for (const c of Object.values(comps)) {
    const eff = optionsOf(c.id);
    if (c.options) for (const [k, fn] of Object.entries(c.options)) fn(eff[k]);
    if (c.part && c.builtWith !== undefined) {
      const now = buildOptions(c.id, c.part);
      for (const k of Object.keys(c.options || {})) delete now[k];
      if (JSON.stringify(now) !== c.builtWith) rebuildPart(c.id);
    }
  }
}
function setPartOptions(id, opts) {
  partOptions[id] = { ...(partOptions[id] || {}), ...opts };
  applyPartOptions();
  saveLayout();
}
let xray = false;
const sharedMats = new Set(Object.values(MAT));
function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.isCSS2DObject) o.element.remove();
    if (!o.isMesh && !o.isLine) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) if (!sharedMats.has(m)) { m.map?.dispose(); m.dispose(); }
  });
}
function mountBoard() {
  if (!BOARD_ID) return;
  let prev = null;
  if (board) {
    const g = board.group;
    prev = { x: g.position.x, z: g.position.z, ry: g.rotation.y, rx: g.rotation.x, rz: g.rotation.z, y: g.position.y };
    scene.remove(g);
    pickRoots.splice(pickRoots.indexOf(g), 1);
    disposeTree(g);
  }
  for (const c of Object.values(comps)) if (c.dragRoot === BOARD_ID && c.id !== BOARD_ID) delete comps[c.id];
  board = lib.build(BOARD_DEF.part, { layout, items: BOARD_DEF.items, nets: BOARD_DEF.nets, netColors: BOARD_DEF.netColors });
  addComp(BOARD_ID, board, {
    pos: prev ? [prev.x, prev.z] : [BOARD_HOME.x, BOARD_HOME.z], ry: prev ? prev.ry : BOARD_HOME.ry,
    label: BOARD_DEF.label, labelY: BOARD_DEF.labelY ?? 2, labelZ: board.report.d / 2 + 5,
  });
  comps[BOARD_ID].home = BOARD_HOME;
  if (prev) { board.group.rotation.x = prev.rx; board.group.rotation.z = prev.rz; board.group.position.y = prev.y; }
  if (ready && selected && comps[selected]?.dragRoot === BOARD_ID) attachGizmo();
  // what is mounted on the board can be picked too (modules, passives); it moves with the board
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) addComp(id, board.modules[id], { dragRoot: BOARD_ID, label: it.label, labelY: it.labelY ?? 12 });
    else if (it.kind === 'passives' && board.blocks[id]) addComp(id, { group: board.blocks[id], anchors: {} }, { dragRoot: BOARD_ID });
  }
  board.xray.traverse((o) => { if (o.isMesh) o.userData.compId = BOARD_ID; });
  board.setXray(xray);
  applyPartOptions();
  if (!ready) return;
  rebuildWiresFor(BOARD_ID);
  if (selected && comps[selected]?.labelEl) comps[selected].labelEl.classList.add('sel');
  updateFootprint();
  updateDesignUi();
}
function saveBoard() { if (layout) localStorage.setItem(BOARD_KEY, JSON.stringify(layout)); recordHistory(); }
mountBoard();

// the project's parts, at their home position
// (runtime params: the inkstation simulation draws the e-paper; moves out in step 6)
const runtimeParams = SIM ? { screen: { texture: epTex } } : {};
function addPart(id, def) {
  if (!lib.parts[def.part]) throw new Error(`unknown part ${def.part} (see ink.library())`);
  const h = homeOf(def.home);
  const opts = buildOptions(id, def.part);
  const c = addComp(id, lib.build(def.part, { ...(def.params || {}), ...opts, ...(runtimeParams[id] || {}) }), {
    pos: [h.x, h.z], ry: h.ry, label: def.label ?? lib.meta(def.part).name, labelY: def.labelY ?? 20,
  });
  for (const k of Object.keys(c.options || {})) delete opts[k];
  c.builtWith = JSON.stringify(opts); // the build-time options, to know when to build again
  if (def.home?.p?.[1]) c.group.position.y = def.home.p[1];
  c.home.y = c.group.position.y;
  c.part = def.part;
  // reference objects (a mug…) give a sense of scale: not counted in the measures
  c.reference = lib.meta(def.part).category === 'reference';
  if (c.reference) c.group.visible = $('chk-mug').checked;
  return c;
}
function removePart(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  if (selected === id) select(null);
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  c.labelEl?.remove();
  disposeTree(c.group);
  delete comps[id];
  delete partOptions[id];
}
// the same part built again (an option changed), where it stands
function rebuildPart(id) {
  const old = comps[id];
  const was = selected === id;
  if (tc.object === old.group) tc.detach();
  scene.remove(old.group);
  pickRoots.splice(pickRoots.indexOf(old.group), 1);
  old.labelEl?.remove();
  disposeTree(old.group);
  delete comps[id];
  const c = addPart(id, project.parts[id]);
  c.group.position.copy(old.group.position);
  c.group.rotation.copy(old.group.rotation);
  if (c.labelEl && old.labelEl) c.labelEl.style.display = old.labelEl.style.display;
  rebuildWiresFor(id);
  updateFootprint();
  if (was) { selected = null; select(id); }
}
for (const [id, def] of Object.entries(project.parts)) if (id !== BOARD_ID) addPart(id, def);
applyPartOptions();
const mug = SIM ? comps.mug : null;

// =====================================================================
// Wires
// =====================================================================
const wireMats = new Map();
const wireMat = (color) => {
  if (!wireMats.has(color)) wireMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.42 }));
  return wireMats.get(color);
};
const housingGeo = new THREE.BoxGeometry(2.5, 14, 2.5);
const housingMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5 });

function addWire(def) {
  const w = { radius: 0.6, lead: 5, style: 'arc', ...def };
  if (typeof w.color === 'string') w.color = parseInt(w.color.replace('#', ''), 16);
  w.mesh = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(w.color));
  w.mesh.castShadow = true;
  w.mesh.userData.wireId = wires.length;
  w.housings = [];
  for (let k = 0; k < 2; k++) {
    // Dupont housings exist on every cable end that may need one; buildWire shows or hides them
    if (w.kind !== 'ribbon' && w.kind !== 'dupont') { w.housings.push(null); continue; }
    const h = new THREE.Mesh(housingGeo, housingMat);
    h.castShadow = true;
    h.userData.wireId = wires.length;
    scene.add(h);
    w.housings.push(h);
  }
  scene.add(w.mesh);
  wires.push(w);
  return w;
}

// a wire end must name a part of the scene and one of its anchors
function checkEnd(ref, what) {
  const c = ref && comps[ref[0]];
  if (!c) throw new Error(`${what}: unknown part ${ref?.[0]}`);
  if (!c.anchors[ref[1]]) throw new Error(`${what}: ${ref[0]} has no anchor ${ref[1]} (anchors: ${Object.keys(c.anchors).join(', ')})`);
}
function addProjectWires() {
  for (const def of project.wires || []) {
    try {
      checkEnd(def.from, 'wire');
      if (def.to || def.kind !== 'usb') checkEnd(def.to, 'wire');
      addWire(def);
    } catch (err) { console.warn(`dryfit.json: ${err.message}`, def); }
  }
}
function clearWires() {
  for (const w of wires) {
    scene.remove(w.mesh);
    w.mesh.geometry.dispose();
    for (const h of w.housings) if (h) scene.remove(h);
  }
  wires.length = 0;
  hovered = null;
}
addProjectWires();
const wireById = (id) => wires.find((w) => w.id === id);
// the board item a wire plugs into ('<item>.<pin>' anchors of the perfboard), or null
const boardItemOf = (w) => [w.from, w.to].find((r) => r && r[0] === BOARD_ID)?.[1].split('.')[0] ?? null;
// wires the inkstation simulation animates (current sparks, USB cable), found by id
const FLOW_IDS = SIM ? ['cell-plus', 'charger-out', 'switch-out'] : [];
const usbPlug = new THREE.Group();
usbPlug.add(new THREE.Mesh(new THREE.BoxGeometry(14, 5.5, 11), new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5 })));
const plugMetal = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.4, 8.2), MAT.silver);
plugMetal.position.x = 10;
usbPlug.add(plugMetal);
usbPlug.traverse((o) => { o.castShadow = true; });
usbPlug.visible = false;
scene.add(usbPlug);

function endPoint(ref) {
  const c = comps[ref[0]];
  const a = c.anchors[ref[1]];
  c.group.updateMatrixWorld(true);
  return { p: a.p.clone().applyMatrix4(c.group.matrixWorld), d: a.d.clone().transformDirection(c.group.matrixWorld), housing: a.housing };
}

const UP = new THREE.Vector3(0, 1, 0);
// set by window.ink: returns a test "is this point inside the enclosure?" (or null)
let wireGuard = null;
function buildWire(w) {
  const A = endPoint(w.from);
  let B;
  if (w.kind === 'usb') {
    A.p.addScaledVector(A.d, 4);
    const far = A.p.clone().add(new THREE.Vector3(-90, 0, 40));
    far.y = 2;
    B = { p: far, d: new THREE.Vector3(1, 0, 0) };
    usbPlug.traverse((o) => { o.userData.wireId = wires.indexOf(w); });
    usbPlug.position.copy(A.p).addScaledVector(A.d, 3);
    usbPlug.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), A.d.clone().negate());
    A.p.addScaledVector(A.d, 10);
  } else {
    B = endPoint(w.to);
  }
  [A, B].forEach((E, i) => {
    const h = w.housings[i];
    if (!h) return;
    h.userData.needed = E.housing ?? !!(i === 0 ? w.housingA : w.housingB);
    h.visible = h.userData.needed && showWires;
    if (!h.userData.needed) return;
    h.position.copy(E.p).addScaledVector(E.d, 7);
    h.quaternion.setFromUnitVectors(UP, E.d);
    E.p = E.p.clone().addScaledVector(E.d, 14);
  });
  const a1 = A.p.clone().addScaledVector(A.d, w.lead);
  const b1 = B.p.clone().addScaledVector(B.d, w.lead);
  const dist = a1.distanceTo(b1);
  // inside an enclosure, the cable must stay inside it: lower the arc (or lift
  // a floor wire off the case floor) until every point of it is inside
  // a path computed by the router (window.ink) wins while the ends haven't moved
  const key = `${A.p.toArray().map(Math.round)}|${B.p.toArray().map(Math.round)}`;
  if (w.route && w.route.key === key) {
    w.curve = new THREE.CatmullRomCurve3([A.p, a1, ...w.route.pts, b1, B.p], false, 'centripetal');
    w.endKey = key;
    w.mesh.geometry.dispose();
    w.mesh.geometry = new THREE.TubeGeometry(w.curve, 96, w.radius, 8, false);
    return;
  }
  w.endKey = key;
  w.ends = { a: A.p.clone(), a1: a1.clone(), b: B.p.clone(), b1: b1.clone() };
  const inside = wireGuard?.();
  const boxed = inside && inside(a1) && inside(b1);
  const curveFor = (h) => {
    const m1 = a1.clone().lerp(b1, 0.3), m2 = a1.clone().lerp(b1, 0.7);
    m1.y = m2.y = h;
    return new THREE.CatmullRomCurve3([A.p, a1, m1, m2, b1, B.p], false, 'centripetal');
  };
  const fitsIn = (c) => c.getPoints(40).every((p) => inside(p));
  let h0, h1, step;
  if (w.style === 'floor') { h0 = w.radius + 0.05; h1 = h0 + 25; step = 0.5; }
  else { h0 = Math.max(a1.y, b1.y) + w.lift + dist * w.sag; h1 = Math.min(a1.y, b1.y); step = -1; }
  w.curve = curveFor(h0);
  w.boxed = !!boxed;
  w.escapes = false;
  if (boxed && !fitsIn(w.curve)) {
    let ok = false;
    for (let h = h0 + step; step > 0 ? h <= h1 : h >= h1; h += step) {
      const c = curveFor(h);
      if (fitsIn(c)) { w.curve = c; ok = true; break; }
    }
    w.escapes = !ok;
  }
  w.mesh.geometry.dispose();
  w.mesh.geometry = new THREE.TubeGeometry(w.curve, 64, w.radius, 8, false);
}

function wireRoots(w) {
  const r = new Set([comps[w.from[0]].dragRoot]);
  if (w.to) r.add(comps[w.to[0]].dragRoot);
  return r;
}
function rebuildWiresFor(rootId) {
  for (const w of wires) if (!rootId || wireRoots(w).has(rootId)) buildWire(w);
}

// ---------- current flow: little sparks on the red power wires ----------
const sparkGeo = new THREE.SphereGeometry(0.9, 10, 8);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, toneMapped: false });
const flows = FLOW_IDS.map((id) => {
  const sparks = [];
  for (let k = 0; k < 6; k++) {
    const s = new THREE.Mesh(sparkGeo, sparkMat);
    s.userData.u = k / 6;
    scene.add(s);
    sparks.push(s);
  }
  return { id, sparks };
});

// =====================================================================
// Selection footprint and layout persistence
// =====================================================================
const ringTex = canvasTex(256, 256, (ctx, w, h) => {
  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.lineWidth = 10;
  ctx.setLineDash([26, 14]);
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 40);
  ctx.stroke();
});
const footprint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: ringTex, color: 0xff6b4a, transparent: true, depthWrite: false }));
footprint.rotation.x = -Math.PI / 2;
footprint.position.y = 0.15;
footprint.visible = false;
scene.add(footprint);

function updateFootprint() {
  if (!selected || !comps[selected] || mode === 'design') { footprint.visible = false; return; }
  const box = new THREE.Box3().setFromObject(comps[selected].group);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  footprint.scale.set(size.x + 10, size.z + 10, 1);
  footprint.position.x = center.x;
  footprint.position.z = center.z;
  footprint.visible = true;
}

const LAYOUT_KEY = skey('inkstation-sim-layout-v1');
function saveLayout() {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutData()));
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(partOptions));
  recordHistory();
}
function layoutData() {
  const data = {};
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape) {
    const g = c.group;
    const flipped = c.id === BOARD_ID && flipT > 0;
    data[c.id] = {
      p: [g.position.x, flipped ? PB.BOARD_LIFT : g.position.y, g.position.z],
      r: [flipped ? 0 : g.rotation.x, g.rotation.y, g.rotation.z],
    };
  }
  return data;
}
function applyLayout(data) {
  for (const [id, v] of Object.entries(data)) {
    const c = comps[id];
    if (!c) continue;
    const g = c.group;
    if (v.p) {
      g.position.fromArray(v.p);
      g.rotation.set(v.r[0], v.r[1], v.r[2]);
    } else {
      g.position.set(v.x, v.y ?? g.position.y, v.z);
      g.rotation.set(0, v.ry, 0);
    }
  }
  rebuildWiresFor(null);
  updateFootprint();
}
function resetLayout() {
  const data = {};
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape) data[c.id] = c.home;
  applyLayout(data);
  saveLayout();
}
ready = true;
try {
  const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
  if (saved) applyLayout(saved); else rebuildWiresFor(null);
} catch { rebuildWiresFor(null); }

// =====================================================================
// Picking, drag & drop (registered BEFORE OrbitControls so we can
// disable the camera when a part is grabbed)
// =====================================================================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let drag = null;

function visibleChain(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const targets = [...pickRoots, ...wires.map((w) => w.mesh), ...wires.flatMap((w) => w.housings.filter(Boolean)), usbPlug];
  const hits = raycaster.intersectObjects(targets, true).filter((h) => visibleChain(h.object));
  let shapeHit = null;
  for (const h of hits) {
    const o = h.object;
    if (o.userData.compId) {
      const hit = { compId: o.userData.compId, point: h.point, object: o };
      if (comps[o.userData.compId]?.shape) { shapeHit ??= hit; continue; }
      return hit;
    }
    if (o.userData.wireId !== undefined) return { wireId: o.userData.wireId, point: h.point };
  }
  return shapeHit;
}
function boardPoint(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  board.group.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 1, 0).transformDirection(board.group.matrixWorld);
  const o = new THREE.Vector3(0, PB.BOARD_T, 0).applyMatrix4(board.group.matrixWorld);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, o);
  const p = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  return p ? board.group.worldToLocal(p) : null;
}
function floorPoint(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(floor, new THREE.Vector3());
}

const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (tc.object && tc.axis !== null) { controls.enabled = false; drag = { gizmo: true }; return; }
  const hit = pick(e);
  if (!hit) { drag = { empty: true, x: e.clientX, y: e.clientY }; return; }
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
  if (hit.wireId !== undefined) { drag = { wire: hit.wireId, x: e.clientX, y: e.clientY }; return; }
  const blockId = hit.object.userData.blockId;
  if (mode === 'design' && blockId && flipT === 0) {
    const lp = boardPoint(e);
    const [hi, hj] = lp ? PB.holeAt(layout, lp.x, lp.z) : layout.items[blockId].at;
    const [bi, bj] = layout.items[blockId].at;
    drag = { block: blockId, grab: [hi - bi, hj - bj], hit, x: e.clientX, y: e.clientY, moved: false };
    return;
  }
  const root = comps[comps[hit.compId].dragRoot];
  const fp = floorPoint(e) || hit.point;
  drag = {
    hit, root, x: e.clientX, y: e.clientY, moved: false,
    off: new THREE.Vector3(root.group.position.x - fp.x, 0, root.group.position.z - fp.z),
  };
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && drag.block) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    const lp = boardPoint(e);
    if (!lp) return;
    const [hi, hj] = PB.holeAt(layout, lp.x, lp.z);
    const ni = hi - drag.grab[0], nj = hj - drag.grab[1];
    const cur = layout.items[drag.block].at;
    if (ni !== cur[0] || nj !== cur[1]) {
      layout.items[drag.block].at = [ni, nj];
      mountBoard();
    }
    return;
  }
  if (drag && drag.root) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    const fp = floorPoint(e);
    if (!fp) return;
    const g = drag.root.group;
    g.position.x = THREE.MathUtils.clamp(fp.x + drag.off.x, -MAT_W / 2 + 10, MAT_W / 2 - 10);
    g.position.z = THREE.MathUtils.clamp(fp.z + drag.off.z, -MAT_D / 2 + 10, MAT_D / 2 - 10);
    rebuildWiresFor(drag.root.id);
    updateFootprint();
    if (mode === 'design') updateDesignUi();
    return;
  }
  if (drag) return;
  const hit = pick(e);
  canvas.style.cursor = !hit ? 'default'
    : mode === 'design' && hit.object?.userData.blockId && flipT === 0 ? 'move'
    : hit.compId ? 'grab' : 'pointer';
  hoverWire(hit && hit.wireId !== undefined ? hit.wireId : null);
});
canvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  controls.enabled = true;
  canvas.style.cursor = 'default';
  if (d.gizmo) return;
  if (d.empty) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) select(null);
    return;
  }
  if (d.wire !== undefined) { selectWire(d.wire); return; }
  if (d.block && d.moved) { saveBoard(); return; }
  if (d.moved) { saveLayout(); return; }
  if (d.hit.object.userData.underside) { selectUnderside(d.hit.object); return; }
  const id = d.hit.compId;
  select(id);
  if (mode === 'design' || !SIM) return;
  if (id === 'switch') toggleSwitch();
  if (id === 'button') pressButton();
});

const controls = new OrbitControls(camera, canvas);
controls.target.copy(VIEW_3D.target);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minDistance = 60;
controls.maxDistance = 1100;
controls.update();

// Planet-Coaster-style handle: move / rotate / stretch on 3 axes, local or world frame
const tc = new TransformControls(camera, canvas);
tc.size = 0.9;
tc.setSpace('world');
tc.setTranslationSnap(1);
tc.setRotationSnap(THREE.MathUtils.degToRad(15));
scene.add(tc.getHelper ? tc.getHelper() : tc);
tc.addEventListener('dragging-changed', (e) => { controls.enabled = !e.value; });
function gizmoRoot() { return Object.values(comps).find((c) => c.group === tc.object); }
tc.addEventListener('objectChange', () => {
  const root = gizmoRoot();
  if (!root) return;
  if (root.shape) root.live();
  rebuildWiresFor(root.id);
  updateFootprint();
  updateDesignUi();
});
tc.addEventListener('mouseUp', () => {
  const root = gizmoRoot();
  if (!root) return;
  if (root.shape) {
    root.bake();
    if (root.shape.type === 'cylinder') { root.shape.dims.z = root.shape.dims.x; root.refresh(); }
    saveShapes();
    if (selected === root.id) shapeEditor(root.id);
  } else saveLayout();
  updateFootprint();
  updateDesignUi();
});

let hovered = null;
function hoverWire(id) {
  if (hovered === id) return;
  if (hovered !== null) wires[hovered].mesh.material = wireMat(wires[hovered].color);
  hovered = id;
  if (id !== null) {
    const m = wireMat(wires[id].color).clone();
    m.emissive = new THREE.Color(0xffaa66);
    m.emissiveIntensity = 0.5;
    wires[id].mesh.material = m;
  }
}

// =====================================================================
// Simulation
// =====================================================================
const T0 = new Date(2026, 11, 19, 8, 0, 0).getTime() / 1000;
const station = new Station(T0);
let speed = 60;
let mugT = 85;
let flashAnim = null;
let ledUntil = 0;
const logItems = [];

function simClock(t, withDate = true) {
  const d = new Date(t * 1000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return withDate ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}` : hm;
}
function log(msg, kind = '') {
  logItems.unshift({ t: station.t, msg, kind });
  if (logItems.length > 60) logItems.pop();
  $('log-list').innerHTML = logItems
    .map((i) => `<li class="${i.kind}"><span class="mono">${simClock(i.t)}</span>${i.msg}</li>`)
    .join('');
}

station.on((type, d) => {
  if (type === 'refresh') {
    ep.prepare(d);
    if (speed > 0 && speed <= 60) {
      const dur = Math.min(Math.max(REFRESH_S / speed, 1.2), 15, (0.8 * station.interval) / speed);
      flashAnim = { start: performance.now(), dur: dur * 1000, step: -1 };
    } else {
      flashAnim = null;
      ep.commit();
      epTex.needsUpdate = true;
    }
  }
  if (type === 'wake') {
    if (speed <= 3600) ledUntil = performance.now() + Math.max((WAKE_S / Math.max(speed, 1)) * 1000, 250);
    const what = `${fr(d.T)} °C · ${Math.round(d.RH)} % · ${Math.round(d.P)} hPa`;
    const tail = d.refresh ? 'écran rafraîchi' : '<em>rien n’a changé, écran conservé</em>';
    if (d.cause === 'button') log(`Bouton : réveil immédiat · ${what} · ${tail}`, 'btn');
    else if (d.cause === 'boot') log(`Démarrage · ${what}`, 'boot');
    else if (speed <= 600) log(`Réveil (minuterie) · ${what} · ${tail}`);
    if (d.mode === 'low' && d.prevMode === 'normal') log('Batterie faible : l’écran demande une recharge', 'warn');
  }
  if (type === 'empty' && d.first) log(`Batterie à ${fr(d.V, 2)} V (< 3,3 V) : écran « batterie vide » et arrêt. Branche l’USB-C !`, 'warn');
  if (type === 'charged') log('Charge terminée : la LED du TP4056 passe au bleu', 'ok');
  if (type === 'boot') log('Tension remontée : la station redémarre', 'ok');
  if (type === 'condensation') log('Humidité ~100 % : risque de condensation sur le capteur !', 'warn');
});

function updateFlash(now) {
  if (!flashAnim) return;
  const seq = ['invert', 'black', 'white', 'red', 'white', 'invertNext', 'final'];
  const f = (now - flashAnim.start) / flashAnim.dur;
  const step = Math.min(seq.length - 1, Math.floor(f * seq.length));
  if (step !== flashAnim.step) {
    flashAnim.step = step;
    if (seq[step] === 'final') { ep.commit(); flashAnim = null; }
    else ep.flash(seq[step]);
    epTex.needsUpdate = true;
  }
}

// ---------- actions ----------
function toggleSwitch(force) {
  const on = force ?? !station.powered;
  station.setPowered(on);
  comps.switch.setOn(on);
  $('tg-power').checked = on;
  log(on ? 'Interrupteur sur ON : la station démarre' : 'Interrupteur sur OFF : plus rien ne consomme (l’écran garde son image)', on ? 'ok' : '');
}
function setUsb(on) {
  station.setUsb(on);
  $('tg-usb').checked = on;
  log(on ? 'USB-C branché : charge à ~580 mA, LED rouge' : 'USB-C débranché', on ? 'ok' : '');
}
function pressButton() {
  const cap = comps.button.cap;
  cap.position.y = 15.9 - 1.2;
  setTimeout(() => (cap.position.y = 15.9), 180);
  if (!station.pressButton()) log('Bouton appuyé… mais l’interrupteur est sur OFF', '');
}

// =====================================================================
// UI panels
// =====================================================================
const SPEEDS = [[0, '⏸'], [1, '×1'], [60, '1 min/s'], [3600, '1 h/s'], [86400, '1 j/s']];
$('speeds').innerHTML = SPEEDS.map(([s, l]) => `<button data-speed="${s}">${l}</button>`).join('');
function setSpeed(s) {
  speed = s;
  document.querySelectorAll('#speeds button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s));
  savePrefs();
}
$('speeds').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSpeed(Number(b.dataset.speed)); });
setSpeed(60);

$('tg-power').addEventListener('change', (e) => toggleSwitch(e.target.checked));
$('tg-usb').addEventListener('change', (e) => setUsb(e.target.checked));
$('btn-wake').addEventListener('click', pressButton);
$('sel-interval').addEventListener('change', (e) => station.setInterval(Number(e.target.value)));
$('chk-change').addEventListener('change', (e) => { station.onlyOnChange = e.target.checked; });
function setMug(T) {
  mugT = T;
  if (!mug) return;
  mug.setTemp(T);
  const kind = T < 10 ? 'eau glacée 🧊' : T < 40 ? 'eau tiède' : 'café chaud ☕';
  $('mug-val').textContent = `${T} °C · ${kind}`;
  mug.labelEl.textContent = `Tasse · ${T} °C`;
}
$('rng-mug').addEventListener('input', (e) => setMug(Number(e.target.value)));
setMug(85);

// ---------- info panel ----------
const DEFAULT_INFO = $('info-body').innerHTML;
function select(id) {
  if (selected && comps[selected]?.labelEl) comps[selected].labelEl.classList.remove('sel');
  selected = id;
  if (id && comps[id]?.labelEl) comps[id].labelEl.classList.add('sel');
  updateFootprint();
  attachGizmo();
  if (!id) { $('info-body').innerHTML = DEFAULT_INFO; return; }
  if ($('info').classList.contains('collapsed')) setInfoCollapsed(false);
  if (comps[id]?.shape) { shapeEditor(id); return; }
  const inf = (SIM && INFO[id]) || genericInfo(id);
  const actions = [];
  if (inf.action === 'toggle') actions.push('<button data-act="switch">Basculer l’interrupteur</button>');
  if (inf.action === 'press') actions.push('<button data-act="press">Appuyer</button>');
  if (SIM && id === 'tp') actions.push(`<button data-act="usb">${station.usb ? 'Débrancher' : 'Brancher'} l’USB-C</button>`);
  if (comps[id].dragRoot === id) actions.push('<button data-act="rotate">Pivoter de 90° (R)</button>');
  if (project.parts[id] && id !== BOARD_ID && store.server) actions.push('<button data-act="remove-part" title="Take this part out of the project (dryfit.json), with its wires">Remove from project</button>');
  const declared = (comps[id].part && lib.meta(comps[id].part).options) || {};
  const eff = optionsOf(id);
  const optsHtml = Object.entries(declared).map(([k, o]) => `
    <label class="part-opt"><span title="${esc(o.help || '')}">${esc(k.charAt(0).toUpperCase() + k.slice(1))}</span>
      <select data-opt="${esc(k)}">${(o.values || []).map((v) => `<option value="${esc(v)}" ${v === (eff[k] ?? o.default) ? 'selected' : ''}>${esc(o.labels?.[v] || v)}</option>`).join('')}</select></label>`).join('');
  $('info-body').innerHTML = `
    <h2>${inf.title}</h2><p class="sub">${inf.sub}</p>
    ${optsHtml ? `<div class="part-opts">${optsHtml}<p class="muted small">Saved with the variant; the project's choice is the default.</p></div>` : ''}
    <dl>${inf.rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <p class="tip">💡 ${inf.tip}</p>
    <div class="actions">${actions.join('')}</div>
    <p class="back">Clique dans le vide pour revenir à l’aide.</p>`;
}
// what the info panel says about a part that has no hand-written text: its library entry
function genericInfo(id) {
  const c = comps[id], it = BOARD_DEF?.items?.[id];
  const meta = (c?.part && lib.meta(c.part)) || (it?.part && lib.meta(it.part)) || {};
  const pins = Object.keys(meta.pins || {});
  return {
    title: c?.labelEl?.textContent || it?.label || it?.name || id,
    sub: meta.name || (it ? `${it.kind} on the perfboard` : ''),
    rows: [
      ...(meta.description ? [['Description', meta.description]] : []),
      ...(pins.length ? [['Pins', pins.join(' · ')]] : []),
      ...(meta.id ? [['Library part', meta.id]] : []),
    ],
    tip: 'Part from the dryfit library (parts/).',
  };
}
// how a cable is really made: a Dupont or ribbon cable ending on a board header
// becomes a right-angle plug or soldered wires, after that header's 'conn' option
function wireRealisation(w) {
  const item = boardItemOf(w);
  const conn = (item && layout?.items[item]?.conn) || 'dupont';
  if (w.kind === 'ribbon' && conn !== 'dupont') return conn === 'angle' ? 'ribbonAngle' : 'ribbonSolder';
  if (w.kind === 'dupont' && conn !== 'dupont') return conn === 'angle' ? 'dupontAngle' : 'solder';
  return w.kind;
}
function selectWire(i) {
  select(null);
  if ($('info').classList.contains('collapsed')) setInfoCollapsed(false);
  const w = wires[i];
  const hex = `#${w.color.toString(16).padStart(6, '0')}`;
  const kind = wireRealisation(w);
  let label = w.label || `${w.from.join('.')} → ${w.to ? w.to.join('.') : ''}`;
  if (kind === 'solder') label = label.replace('Dupont F-F', 'Fil soudé');
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${label}</h2>
    <p class="sub">${WIRE_KIND[kind] || kind}</p>
    <p class="back">Clique dans le vide pour revenir à l’aide.</p>`;
}
function selectUnderside(o) {
  select(null);
  if ($('info').classList.contains('collapsed')) setInfoCollapsed(false);
  const nc = BOARD_DEF.netColors[o.userData.net];
  const hex = typeof nc === 'string' ? nc : `#${nc.toString(16).padStart(6, '0')}`;
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${o.userData.underside}</h2>
    <p class="sub">${o.userData.bare
      ? 'Fil nu étamé, sous la carte : court et en ligne droite, il ne croise aucune autre pastille.'
      : 'Petit fil isolé, sous la carte : il peut passer par-dessus les autres sans court-circuit.'}</p>
    <p class="back">Clique dans le vide pour revenir à l’aide.</p>`;
}
$('info').addEventListener('change', (e) => {
  const k = e.target.closest('[data-opt]')?.dataset.opt;
  if (!k || !selected) return;
  const id = selected;
  setPartOptions(id, { [k]: e.target.value });
  liveBus.publishConfig();
  updateDesignUi();
  log(`${id}: ${k} = ${e.target.value}.`, '');
});
$('info').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act) return;
  if (act === 'switch') toggleSwitch();
  if (act === 'press') pressButton();
  if (act === 'usb') { setUsb(!station.usb); select('tp'); }
  if (act === 'rotate') rotateSelected();
  if (act === 'remove-part' && selected) {
    const id = selected, n = project.wires.filter((w) => w.from[0] === id || w.to?.[0] === id).length;
    if (!confirm(`Remove “${id}” from the project${n ? ` with its ${n} wire${n > 1 ? 's' : ''}` : ''}? It is taken out of dryfit.json.`)) return;
    select(null);
    window.ink.removePart(id).then(() => log(`“${id}” removed from the project.`, 'ok'), (err) => log(`Cannot remove ${id}: ${err.message}.`, 'warn'));
  }
});
function rotateSelected() {
  if (!selected) return;
  const root = comps[comps[selected].dragRoot];
  root.group.rotation.y += Math.PI / 2;
  rebuildWiresFor(root.id);
  updateFootprint();
  saveLayout();
}

// ---------- toolbar ----------
let camAnim = null;
function goView(v) {
  camAnim = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), v };
}
let labels = true;
function setLabels(on) {
  labels = on;
  document.querySelector('#toolbar [data-act="labels"]').classList.toggle('on', on);
  labelRenderer.domElement.style.display = on ? '' : 'none';
  savePrefs();
}
$('toolbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'library') return toggleLibrary();
  if (a === 'view3d') goView(VIEW_3D);
  if (a === 'top') goView(VIEW_TOP);
  if ((a === 'xray' || a === 'flip') && !board) return;
  if (a === 'xray') {
    xray = !xray;
    b.classList.toggle('on', xray);
    board.setXray(xray);
    savePrefs();
    if (xray) log('Rayons X : les fils du dessous apparaissent par-dessus tout. Clique sur un fil pour savoir ce qu’il relie.', '');
  }
  if (a === 'flip') {
    flipTarget = flipTarget ? 0 : 1;
    b.classList.toggle('on', !!flipTarget);
    if (flipTarget) { tc.detach(); $('gizmo-bar').classList.remove('show'); }
    const bp = board.group.position;
    if (flipTarget) {
      goView({ pos: new THREE.Vector3(bp.x + 10, 190, bp.z + 150), target: new THREE.Vector3(bp.x, 35, bp.z) });
      log('Carte retournée : on voit les soudures. Attention, vu de dessous tout est inversé comme dans un miroir (l’avant passe derrière).', '');
    } else goView(VIEW_3D);
  }
  if (a === 'labels') setLabels(!labels);
  if (a === 'reset') resetLayout();
});

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    if (k === 's') { e.preventDefault(); saveNamedConfig(); }
    return;
  }
  if (mode === 'design') {
    if (k === 't') setGizmo('translate');
    if (k === 'r') setGizmo('rotate');
    if (k === 's') setGizmo('scale');
    if (k === 'l') toggleSpace();
    if ((e.key === 'Delete' || e.key === 'Backspace') && comps[selected]?.shape) removeShape(selected);
  } else if (k === 'r') rotateSelected();
  if (e.key === ' ') { e.preventDefault(); setSpeed(speed === 0 ? 60 : 0); }
  if (e.key === 'Escape') select(null);
});

// Keep the workbench centred in the free space between the side panels.
function frameView() {
  camera.aspect = innerWidth / innerHeight;
  const left = $('sim').getBoundingClientRect().right;
  const right = innerWidth >= 1280 ? innerWidth - 344 : innerWidth; // stable, even when the info panel opens
  const dx = (left + right) / 2 - innerWidth / 2;
  document.documentElement.style.setProperty('--cx', `${(left + right) / 2}px`);
  // bottom bars sit between the time bar and the journal (hidden in design mode)
  const bl = $('timebar').getBoundingClientRect().right;
  const br = mode === 'design' ? innerWidth : $('log').getBoundingClientRect().left;
  document.documentElement.style.setProperty('--bx', `${(bl + br) / 2}px`);
  camera.setViewOffset(innerWidth, innerHeight, -dx, 0, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
  frameView();
});
function setInfoCollapsed(c) {
  $('info').classList.toggle('collapsed', c);
  savePrefs();
}
$('info-toggle').addEventListener('click', () => setInfoCollapsed(!$('info').classList.contains('collapsed')));
setInfoCollapsed(innerWidth < 1280);
frameView();

// ---------- live readouts ----------
const PHASE_LABEL = {
  off: ['Éteint', 'off'], shutdown: ['Arrêt : batterie vide', 'warn'],
  measure: ['Réveil : mesure du capteur', 'awake'], refresh: ['Rafraîchissement de l’écran', 'awake'],
  sleep: ['Sommeil profond', 'sleep'],
};
function duration(h) {
  if (!isFinite(h)) return '∞';
  if (h < 48) return `${fr(h, 0)} h`;
  if (h < 24 * 60) return `${fr(h / 24, 0)} jours`;
  return `${fr(h / 24 / 30.4, 1)} mois`;
}
function current(mA) { return mA < 1 ? `${fr(mA * 1000, 0)} µA` : `${fr(mA, mA < 10 ? 1 : 0)} mA`; }

let lastUi = 0;
function updateUi(now) {
  if (now - lastUi < 100) return;
  lastUi = now;
  const s = station;
  const d = new Date(s.t * 1000);
  $('clk-time').textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  $('clk-date').textContent = d.toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' });
  const ph = s.phase();
  const [lbl, cls] = PHASE_LABEL[ph];
  $('st-label').textContent = lbl;
  $('st-dot').className = `dot ${cls}`;
  $('st-current').textContent = current(s.currentNow());
  const left = s.nextWake - s.t;
  $('st-next').textContent = s.powered && !s.shutdown && isFinite(left) && speed >= 3600
    ? `Un réveil toutes les ${s.interval / 60} min`
    : s.powered && !s.shutdown && isFinite(left)
    ? `Prochain réveil dans ${Math.floor(left / 60)} min ${String(Math.floor(left % 60)).padStart(2, '0')} s`
    : s.shutdown ? 'Attend la recharge (USB-C)' : '—';
  $('v-sensor').textContent = `${fr(s.tSensor)} °C · ${Math.round(s.humidityAt(s.tSensor))} %`;
  $('v-tp').textContent = `${fr(s.tpTemp)} °C`;
  const pct = s.soc * 100;
  $('bat-fill').style.width = `${pct}%`;
  $('bat-fill').className = pct < 15 ? 'low' : '';
  $('bat-pct').textContent = `${fr(pct, 0)} %`;
  $('v-volt').textContent = `${fr(s.voltage, 2)} V`;
  const bars = s.display?.bars ?? 0;
  $('v-bars').innerHTML = [0, 1, 2, 3].map((k) => `<i class="${k < bars ? 'on' : ''}"></i>`).join('');
  $('v-avg').textContent = current(s.avgCurrent());
  $('v-auto').textContent = s.usb ? (s.chargeDone ? 'chargé' : `en charge · ${current(s.chargeI)}`) : duration(s.autonomyHours());
  $('v-auto-label').textContent = s.usb ? 'Charge' : 'Autonomie estimée';
}

// =====================================================================
// Design mode: board size, mounting options, measurements
// =====================================================================

let flipT = 0, flipTarget = 0;
const dimBox = new THREE.Box3();
const dimHelper = new THREE.Box3Helper(dimBox, 0xffc857);
dimHelper.visible = false;
scene.add(dimHelper);
const dimEl = document.createElement('div');
dimEl.className = 'label dim';
const dimLabel = new CSS2DObject(dimEl);
dimLabel.visible = false;
scene.add(dimLabel);

let speedBeforeDesign = 60;
function setMode(m) {
  if (m === mode) return;
  mode = m;
  document.body.classList.toggle('design', m === 'design');
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  if (m === 'design') {
    speedBeforeDesign = speed || 60;
    setSpeed(0);
    log('Mode conception (simulation en pause) : clique une pièce pour la poignée 3D, glisse les blocs de la carte, ajoute des volumes.', '');
  } else {
    setSpeed(speedBeforeDesign);
    setShowWires(true);
  }
  attachGizmo();
  updateFootprint();
  updateDesignUi();
  frameView();
  savePrefs();
}
$('modes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });

// the Dupont housings plugged on the board, by board item
function boardEndHousings() {
  const out = new Map();
  for (const w of wires) {
    [w.from, w.to].forEach((ref, i) => {
      const h = w.housings[i];
      if (!ref || ref[0] !== BOARD_ID || !h || !h.userData.needed) return;
      const item = ref[1].split('.')[0];
      if (!out.has(item)) out.set(item, []);
      out.get(item).push(h);
    });
  }
  return out;
}
const topOf = (o) => new THREE.Box3().setFromObject(o).max.y;
const mm = (x) => fr(x, 0);
const CONN_NAME = { dupont: 'fiches Dupont', angle: 'fiches coudées' };
const itemName = (id) => BOARD_DEF.items[id]?.label || BOARD_DEF.items[id]?.name || id;

// the mounting options of the board items, generated from the project:
// a module sits on female headers or is soldered, a header takes straight
// Dupont plugs, a right-angle header or soldered wires
const ITEM_OPTIONS = {
  module: ['mount', [['socket', 'sur barrettes femelles'], ['solder', 'soudé directement']]],
  header: ['conn', [['dupont', 'Dupont droit'], ['angle', 'barrette coudée 90°'], ['solder', 'fils soudés']]],
};
function renderBoardPanel() {
  if (!BOARD_ID) return;
  $('item-opts').innerHTML = Object.entries(BOARD_DEF.items).filter(([, it]) => ITEM_OPTIONS[it.kind]).map(([id, it]) => {
    const [opt, values] = ITEM_OPTIONS[it.kind];
    return `<div class="row"><span>${esc(itemName(id))}</span><select data-item="${esc(id)}" data-opt="${opt}">${
      values.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
  }).join('');
  const presets = Object.entries(BOARD_DEF.presets || {});
  $('board-presets-title').hidden = $('board-presets').hidden = !presets.length;
  $('board-presets').innerHTML = presets.map(([k, p]) => `<button data-preset="${esc(k)}" title="${esc(p.name || k)}">${esc(k[0].toUpperCase() + k.slice(1))}</button>`).join('');
}

function updateDesignUi() {
  if (!board) {
    const all = new THREE.Box3();
    for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape && !c.reference) all.expandByObject(c.group);
    const as = all.getSize(new THREE.Vector3());
    $('v-total').textContent = all.isEmpty() ? '—' : `${mm(as.x)} × ${mm(as.z)} mm`;
    window.ink?.refreshCables?.();
    return;
  }
  const l = layout, r = board.report;
  $('rng-cols').value = l.cols;
  $('rng-rows').value = l.rows;
  $('v-cols').textContent = `${l.cols} trous · ${mm(r.w)} mm`;
  $('v-rows').textContent = `${l.rows} trous · ${mm(r.d)} mm`;
  for (const sel of document.querySelectorAll('#item-opts select')) {
    const [opt, values] = ITEM_OPTIONS[BOARD_DEF.items[sel.dataset.item].kind];
    sel.value = l.items[sel.dataset.item]?.[opt] ?? values[0][0];
  }
  $('warnings').innerHTML = r.warnings.length
    ? r.warnings.map((w) => `<li>${w}</li>`).join('')
    : '<li class="ok">Tout tient sur la carte, sans chevauchement.</li>';
  $('v-under').textContent = `~${fr(r.wireLen / 10, 0)} cm de fil`;

  const show = mode === 'design' && flipT === 0;
  dimHelper.visible = dimLabel.visible = show;
  if (flipT > 0) { $('v-box').textContent = 'carte retournée'; $('v-tallest').textContent = ''; return; }

  board.group.updateMatrixWorld(true);
  dimBox.setFromObject(board.group);
  const hs = boardEndHousings();
  for (const list of hs.values()) list.forEach((h) => dimBox.expandByObject(h));
  const size = dimBox.getSize(new THREE.Vector3());
  // the highest thing on the board: a module, a passive block, or the plugs of a header
  const tops = [['la carte', dimBox.isEmpty() ? 0 : topOf(board.group)]];
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) tops.push([itemName(id), topOf(board.modules[id].group)]);
    else if (it.kind === 'passives' && board.blocks[id]) tops.push([itemName(id), topOf(board.blocks[id])]);
  }
  for (const [id, list] of hs) tops.push([`${CONN_NAME[l.items[id]?.conn] || 'fiches'} · ${itemName(id)}`, Math.max(...list.map(topOf))]);
  const tallest = tops.sort((a, b) => b[1] - a[1])[0];
  const dims = `${mm(size.x)} × ${mm(size.z)} × ${mm(dimBox.max.y)} mm`;
  $('v-box').textContent = dims;
  $('v-tallest').textContent = `Le plus haut : ${tallest[0]} (${mm(tallest[1])} mm au-dessus du tapis, entretoises de ${l.standoff?.len ?? PB.BOARD_LIFT} mm comprises)`;
  dimEl.textContent = dims;
  dimLabel.position.set(dimBox.max.x, dimBox.max.y + 3, dimBox.max.z);
  dimBox.expandByScalar(0.4); // drawn just outside the parts, so its lines don't flicker against the board edges

  const all = new THREE.Box3();
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape && !c.reference) all.expandByObject(c.group);
  const as = all.getSize(new THREE.Vector3());
  $('v-total').textContent = `${mm(as.x)} × ${mm(as.z)} mm`;
  window.ink?.refreshCables?.();
}

function setWireGuard(fn) { wireGuard = fn; rebuildWiresFor(); }
function changeLayout(fn) {
  fn(layout);
  mountBoard();
  saveBoard();
}
$('rng-cols').addEventListener('input', (e) => changeLayout((l) => (l.cols = Number(e.target.value))));
$('rng-rows').addEventListener('input', (e) => changeLayout((l) => (l.rows = Number(e.target.value))));
$('item-opts').addEventListener('change', (e) => {
  const { item, opt } = e.target.dataset;
  if (item) changeLayout((l) => { l.items[item] = { ...(l.items[item] || {}), [opt]: e.target.value }; });
});
$('board-presets').addEventListener('click', (e) => {
  const preset = BOARD_DEF.presets?.[e.target.closest('[data-preset]')?.dataset.preset];
  if (!preset) return;
  layout = PB.cloneLayout(preset.board);
  changeLayout(() => {});
  log(preset.name || 'Disposition chargée.', 'ok');
});
renderBoardPanel();

// ---------- gizmo bar ----------
function attachGizmo() {
  const c = selected && comps[selected];
  if (mode !== 'design' || !c || flipT > 0) { tc.detach(); $('gizmo-bar').classList.remove('show'); return; }
  const root = comps[c.dragRoot];
  tc.attach(root.group);
  $('g-name').textContent = root.shape ? root.shape.name : (root.labelEl?.textContent || root.id);
  if (tc.mode === 'scale' && !root.shape) setGizmo('translate');
  $('g-scale').disabled = !root.shape;
  $('gizmo-bar').classList.add('show');
}
function setGizmo(m) {
  const root = gizmoRoot();
  if (m === 'scale' && !(root && root.shape)) return;
  tc.setMode(m);
  document.querySelectorAll('#gizmo-bar [data-g]').forEach((b) => {
    if (['translate', 'rotate', 'scale'].includes(b.dataset.g)) b.classList.toggle('on', b.dataset.g === m);
  });
}
function toggleSpace() {
  tc.setSpace(tc.space === 'world' ? 'local' : 'world');
  const local = tc.space === 'local';
  $('g-space').innerHTML = $(local ? 'ico-local' : 'ico-world').innerHTML + '<kbd>L</kbd>';
  $('g-space').title = local
    ? 'Axes de la pièce : les flèches suivent son orientation (L pour revenir aux axes du monde)'
    : 'Axes du monde (L pour passer aux axes de la pièce)';
  $('g-space').classList.toggle('on', local);
}
let snapOn = true;
function toggleSnap() {
  snapOn = !snapOn;
  tc.setTranslationSnap(snapOn ? 1 : null);
  tc.setRotationSnap(snapOn ? THREE.MathUtils.degToRad(15) : null);
  tc.setScaleSnap(snapOn ? 0.05 : null);
  $('g-snap').classList.toggle('on', snapOn);
}
function afterTransform(root) {
  rebuildWiresFor(root.id);
  updateFootprint();
  updateDesignUi();
  if (root.shape) { root.live(); saveShapes(); } else saveLayout();
}
$('gizmo-bar').addEventListener('click', (e) => {
  const g = e.target.closest('button')?.dataset.g;
  const root = gizmoRoot();
  if (!g) return;
  if (['translate', 'rotate', 'scale'].includes(g)) setGizmo(g);
  if (g === 'space') toggleSpace();
  if (g === 'snap') toggleSnap();
  if (g === 'close') { select(null); return; }
  if (!root) return;
  if (g === 'floor') {
    root.group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root.group);
    root.group.position.y -= b.min.y;
    afterTransform(root);
  }
  if (g === 'level') {
    root.group.rotation.x = 0;
    root.group.rotation.z = 0;
    afterTransform(root);
  }
});

// ---------- mini time bar, show / hide ----------
function setShowWires(v) {
  showWires = v;
  $('chk-wires').checked = v;
  for (const w of wires) w.mesh.visible = v;
  rebuildWiresFor(null);
  savePrefs();
}
$('chk-wires').addEventListener('change', (e) => setShowWires(e.target.checked));
function showReference(on) { for (const c of Object.values(comps)) if (c.reference) c.group.visible = on; }
$('chk-mug').addEventListener('change', (e) => { showReference(e.target.checked); savePrefs(); });

// ---------- volumes ----------
const SHAPES_KEY = skey('inkstation-sim-shapes-v1');
let shapeSeq = 0;
function addShape(def) {
  def.id = def.id || `shape${++shapeSeq}`;
  shapeSeq = Math.max(shapeSeq, Number(def.id.replace('shape', '')) || 0);
  def.name = def.name || `Volume ${shapeSeq}`;
  const built = buildShape(def);
  const c = addComp(def.id, built);
  c.shape = def;
  built.group.position.fromArray(def.p || [0, 0, 0]);
  if (def.r) built.group.rotation.set(def.r[0], def.r[1], def.r[2]);
  return c;
}
function shapesData() {
  return Object.values(comps).filter((c) => c.shape).map((c) => ({
    ...c.shape, p: c.group.position.toArray(), r: [c.group.rotation.x, c.group.rotation.y, c.group.rotation.z],
  }));
}
function saveShapes() {
  rebuildWiresFor(); // cables are kept inside the enclosure
  window.ink?.refreshCables?.();
  localStorage.setItem(SHAPES_KEY, JSON.stringify(shapesData()));
  renderShapeList();
  recordHistory();
}
function removeShape(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  disposeTree(c.group);
  delete comps[id];
  select(null);
  saveShapes();
}
function newShape(type, extra = {}) {
  const t = controls.target;
  const c = addShape({
    type, color: SHAPE_COLORS[shapeSeq % SHAPE_COLORS.length], opacity: 0.22,
    dims: type === 'cylinder' ? { x: 60, y: 40, z: 60 } : { x: 100, y: 40, z: 60 },
    p: [Math.round(t.x), 0, Math.round(t.z)], ...extra,
  });
  saveShapes();
  select(c.id);
  return c;
}
function boxAroundAll() {
  const b = new THREE.Box3();
  for (const c of Object.values(comps)) {
    if (c.dragRoot === c.id && !c.shape && !c.reference) b.expandByObject(c.group);
  }
  const m = 3; // clearance on each side
  const size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
  newShape('box', {
    name: 'Boîte englobante', color: 0xffc857, opacity: 0.16,
    dims: { x: Math.ceil(size.x + 2 * m), y: Math.ceil(size.y + m), z: Math.ceil(size.z + 2 * m) },
    p: [center.x, Math.max(0, b.min.y), center.z],
  });
  log(`Boîte englobante : ${dimsText(comps[selected].shape)} (3 mm de marge, hors câbles qui dépassent)`, 'ok');
}
$('btn-box').addEventListener('click', () => newShape('box'));
$('btn-cyl').addEventListener('click', () => newShape('cylinder'));
$('btn-around').addEventListener('click', boxAroundAll);

function renderShapeList() {
  const list = Object.values(comps).filter((c) => c.shape);
  $('shape-list').innerHTML = list.length
    ? list.map((c) => `<li data-id="${c.id}" class="${c.id === selected ? 'sel' : ''}">
        <i style="background:#${c.shape.color.toString(16).padStart(6, '0')}"></i>
        <span>${c.shape.name}</span><span class="muted mono">${dimsText(c.shape)}</span>
        <button data-del="${c.id}" title="Supprimer">×</button></li>`).join('')
    : '<li class="muted empty">Aucun volume pour l’instant.</li>';
}
$('shape-list').addEventListener('click', (e) => {
  const del = e.target.closest('[data-del]')?.dataset.del;
  if (del) { removeShape(del); return; }
  const id = e.target.closest('li')?.dataset.id;
  if (id) select(id);
});

function shapeEditor(id) {
  const c = comps[id], d = c.shape;
  const cyl = d.type === 'cylinder';
  const num = (key, label) =>
    `<label class="num"><span>${label}</span><input type="number" min="1" max="600" step="1" data-dim="${key}" value="${Math.round(d.dims[key])}"><em>mm</em></label>`;
  $('info-body').innerHTML = `
    <h2><input class="title-input" data-field="name" value="${esc(d.name)}"></h2>
    <p class="sub">Un volume pour prototyper la forme de l’objet. Étire-le avec la poignée (S) ou tape ses cotes.</p>
    <div class="row"><span>Forme</span>
      <select data-field="type">${Object.entries(SHAPE_TYPES).map(([k, v]) => `<option value="${k}" ${k === d.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="nums">${cyl ? num('x', 'Diamètre') + num('y', 'Hauteur') : num('x', 'Largeur (X)') + num('z', 'Profondeur (Z)') + num('y', 'Hauteur (Y)')}
      <label class="num"><span>Paroi (0 = plein)</span><input type="number" min="0" max="20" step="0.5" data-field="wall" value="${d.wall ?? 0}"><em>mm</em></label>
      ${d.type === 'rbox' ? `<label class="num"><span>Rayon des arêtes</span><input type="number" min="0" max="100" step="0.5" data-field="radius" value="${d.radius ?? 4}"><em>mm</em></label>` : ''}</div>
    ${d.type === 'extrude' ? `<p class="sub">Silhouette de profil (${(d.profile || DESK_PROFILE).length} points) étirée à ces cotes. Claude peut en dessiner d’autres.</p>` : ''}
    <div class="row"><span>Opacité</span><input type="range" min="0.05" max="0.8" step="0.05" data-field="opacity" value="${d.opacity}"></div>
    <div class="swatches">${SHAPE_COLORS.map((col) => `<button data-color="${col}" style="background:#${col.toString(16).padStart(6, '0')}" class="${col === d.color ? 'on' : ''}"></button>`).join('')}</div>
    <div class="actions"><button data-act="dup">Dupliquer</button><button data-act="del">Supprimer (Suppr)</button></div>
    <p class="back">Clique dans le vide pour revenir à l’aide.</p>`;
  renderShapeList();
}
function selectedShape() { return selected && comps[selected]?.shape ? comps[selected] : null; }
$('info').addEventListener('input', (e) => {
  const c = selectedShape();
  if (!c) return;
  const t = e.target;
  if (t.dataset.dim) {
    const v = Math.max(1, Number(t.value) || 1);
    c.shape.dims[t.dataset.dim] = v;
    if (c.shape.type === 'cylinder' && t.dataset.dim === 'x') c.shape.dims.z = v;
  }
  if (t.dataset.field === 'opacity') c.shape.opacity = Number(t.value);
  if (t.dataset.field === 'radius') c.shape.radius = Math.max(0, Number(t.value) || 0);
  if (t.dataset.field === 'wall') c.shape.wall = Math.max(0, Number(t.value) || 0);
  if (t.dataset.field === 'name') c.shape.name = t.value || 'Volume';
  c.refresh();
  updateFootprint();
  saveShapes();
});
$('info').addEventListener('change', (e) => {
  const c = selectedShape();
  if (!c || e.target.dataset.field !== 'type') return;
  c.shape.type = e.target.value;
  if (c.shape.type === 'cylinder') c.shape.dims.z = c.shape.dims.x;
  if (c.shape.type === 'extrude' && !c.shape.profile) c.shape.profile = DESK_PROFILE;
  c.refresh();
  saveShapes();
  shapeEditor(c.id);
});
$('info').addEventListener('click', (e) => {
  const c = selectedShape();
  if (!c) return;
  const col = e.target.closest('[data-color]')?.dataset.color;
  if (col) { c.shape.color = Number(col); c.refresh(); saveShapes(); shapeEditor(c.id); }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'del') removeShape(c.id);
  if (act === 'dup') {
    const p = c.group.position;
    newShape(c.shape.type, {
      dims: { ...c.shape.dims }, color: c.shape.color, opacity: c.shape.opacity, name: `${c.shape.name} (copie)`,
      p: [p.x + 15, p.y, p.z + 15], r: [c.group.rotation.x, c.group.rotation.y, c.group.rotation.z],
    });
  }
});
try {
  for (const def of JSON.parse(localStorage.getItem(SHAPES_KEY) || '[]')) addShape(def);
} catch { /* ignore */ }
renderShapeList();

// =====================================================================
// Configurations: save / load / export / import, undo / redo
// =====================================================================
const CONFIGS_KEY = skey('inkstation-sim-configs-v1');
// the scene as a variant (see js/project.js); angles in degrees
function getConfig(name = $('cfg-name').value.trim() || 'Sans nom') {
  const parts = {};
  for (const [id, v] of Object.entries(layoutData())) parts[id] = { p: v.p, r: toDeg(v.r), ...(partOptions[id] || {}) };
  return {
    format: VARIANT_FORMAT, version: 1, name, savedAt: new Date().toISOString().slice(0, 10),
    ...(layout ? { board: PB.cloneLayout(layout) } : {}), parts, shapes: shapesData().map((s) => ({ ...s, r: toDeg(s.r) })),
  };
}
// load a variant, or an old inkstation config (migrated on the fly)
function applyConfig(input, { fromHistory = false, keepSelection = false } = {}) {
  const cfg = migrateConfig(input);
  const keep = keepSelection ? selected : null;
  hist.restoring = true;
  try {
    select(null);
    flipT = flipTarget = 0;
    document.querySelector('#toolbar [data-act="flip"]').classList.remove('on');
    if (BOARD_ID) layout = cfg.board?.items ? PB.cloneLayout(cfg.board) : defaultLayout();
    const pose = {};
    for (const k of Object.keys(partOptions)) delete partOptions[k];
    for (const [id, v] of Object.entries(cfg.parts || {})) {
      const { p, r, ...opts } = v;
      if (p) pose[id] = { p, r: toRad(r) };
      if (Object.keys(opts).length) partOptions[id] = opts;
    }
    mountBoard();
    for (const c of Object.values(comps)) if (c.shape) removeShape(c.id);
    shapeSeq = 0;
    for (const def of cfg.shapes || []) addShape({ ...structuredClone(def), r: toRad(def.r) });
    applyLayout(pose);
    applyPartOptions();
    saveBoard();
    saveLayout();
    saveShapes();
    if (!fromHistory && cfg.name) $('cfg-name').value = cfg.name;
    updateDesignUi();
  } finally {
    hist.restoring = false;
  }
  if (keep && comps[keep]) select(keep);
  if (!fromHistory) recordHistory(true);
}

// ---- the project itself (parts and wires): edited through window.ink ----
// The scene follows the new project: parts gone are removed, new ones are
// added at their home position, every wire is rebuilt. The perfboard and its
// items are edited in dryfit.json by hand for now.
function syncProject(next) {
  const prev = project;
  for (const id of Object.keys(prev.parts)) {
    if (id === BOARD_ID) continue;
    const n = next.parts[id];
    if (!n || n.part !== prev.parts[id].part || JSON.stringify(n.params) !== JSON.stringify(prev.parts[id].params)) removePart(id);
  }
  project = next;
  if (BOARD_ID) BOARD_DEF = next.parts[BOARD_ID];
  for (const [id, def] of Object.entries(next.parts)) if (id !== BOARD_ID && !comps[id]) addPart(id, def);
  for (const [id, def] of Object.entries(next.parts)) {
    const lab = comps[id]?.labelEl;
    if (lab && def.label && def.label !== prev.parts[id]?.label) lab.textContent = def.label;
  }
  clearWires();
  addProjectWires();
  applyPartOptions();
  rebuildWiresFor(null);
  updateFootprint();
  updateDesignUi();
}
// fn changes a copy of the project; checked, applied to the scene, then saved
// to <project>/dryfit.json through dryfit.py and shared with the other browsers
async function editProject(fn) {
  const next = JSON.parse(JSON.stringify(project));
  next.parts ||= {};
  next.wires ||= [];
  const result = fn(next);
  for (const w of next.wires) {
    for (const ref of [w.from, w.to]) {
      if (!ref) continue;
      if (!next.parts[ref[0]] && !BOARD_DEF?.items?.[ref[0]]) throw new Error(`wire end ${ref.join('.')}: no part ${ref[0]} in the project`);
    }
  }
  const before = project;
  syncProject(next);
  // the new wires must reach real anchors, or the edit is undone
  const lost = (next.wires || []).length - wires.length;
  if (lost > 0) { syncProject(before); throw new Error(`${lost} wire(s) point to anchors that do not exist (see the console)`); }
  saveLayout();
  const saved = await store.writeProject(project).then(() => true, (err) => { console.warn(err); return false; });
  liveBus.publish({ project: { dir: PROJECT_DIR, rev: Date.now() } });
  liveBus.publishConfig();
  if (!saved) log(`Impossible d’écrire ${inProject('dryfit.json')} : la modification est seulement dans cette page.`, 'warn');
  return result;
}
// another browser changed the project file: load it again
async function reloadProject(v) {
  if (!v || !store.sameProject(v.dir)) return;
  const next = await store.readProject();
  if (JSON.stringify(next) !== JSON.stringify(project)) syncProject(next);
}

// ---- history: one snapshot after each change; rapid changes (typing a size) are merged ----
function snapshot() { const c = getConfig(''); delete c.savedAt; delete c.name; return JSON.stringify(c); }
function recordHistory(now = false) {
  if (hist.restoring || !ready) return;
  clearTimeout(hist.timer);
  hist.timer = 0;
  const push = () => {
    hist.timer = 0;
    const snap = snapshot();
    if (snap === hist.list[hist.idx]) return;
    hist.list.length = hist.idx + 1;
    hist.list.push(snap);
    if (hist.list.length > 100) hist.list.shift();
    hist.idx = hist.list.length - 1;
    updateHistoryUi();
    liveBus.publishConfig();
  };
  if (now) push(); else hist.timer = setTimeout(push, 300);
}
function flushHistory() { if (hist.timer) recordHistory(true); }
function undo() {
  flushHistory();
  if (hist.idx <= 0) { log('Rien à annuler.', ''); return; }
  hist.idx--;
  applyConfig(JSON.parse(hist.list[hist.idx]), { fromHistory: true });
  updateHistoryUi();
  liveBus.publishConfig();
}
function redo() {
  flushHistory();
  if (hist.idx >= hist.list.length - 1) return;
  hist.idx++;
  applyConfig(JSON.parse(hist.list[hist.idx]), { fromHistory: true });
  updateHistoryUi();
  liveBus.publishConfig();
}
function updateHistoryUi() {
  $('cfg-undo').disabled = hist.idx <= 0;
  $('cfg-redo').disabled = hist.idx >= hist.list.length - 1;
}
$('cfg-undo').addEventListener('click', undo);
$('cfg-redo').addEventListener('click', redo);

// ---- named configs kept in this browser ----
function localConfigs() {
  try { return JSON.parse(localStorage.getItem(CONFIGS_KEY) || '[]'); } catch { return []; }
}
async function saveNamedConfig() {
  const name = $('cfg-name').value.trim() || `Layout ${new Date().toLocaleDateString('fr-CA')}`;
  $('cfg-name').value = name;
  if (store.server) {
    try {
      const file = await store.writeVariant(getConfig(name));
      currentVariant = name;
      log(`Variant “${name}” saved: ${inProject(`variants/${file}`)}.`, 'ok');
      refreshProjectConfigs();
      return;
    } catch (err) {
      log(`The server could not write it (${err.message}): the variant is kept in this browser.`, 'warn');
    }
  }
  const list = localConfigs().filter((c) => c.name !== name);
  list.unshift(getConfig(name));
  localStorage.setItem(CONFIGS_KEY, JSON.stringify(list));
  currentVariant = name;
  renderConfigLists();
  log(`Variant “${name}” kept in this browser. “Download .json” keeps a file of it.`, 'ok');
}
$('cfg-save').addEventListener('click', saveNamedConfig);
function loadConfig(cfg, from) {
  try {
    applyConfig(cfg);
    currentVariant = cfg.name || null;
    renderConfigLists();
    log(`Variant “${cfg.name || 'unnamed'}” loaded (${from}). Ctrl+Z goes back.`, 'ok');
  } catch (err) {
    log(`Impossible de charger cette config : ${err.message}.`, 'warn');
  }
}

// ---- files ----
$('cfg-export').addEventListener('click', () => {
  const cfg = getConfig();
  const slug = slugify(cfg.name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }));
  a.download = `${project.name}-${slug}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  log(`${a.download} downloaded.`, 'ok');
});
$('cfg-import').addEventListener('click', () => $('cfg-file').click());
$('cfg-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { loadConfig(JSON.parse(await f.text()), f.name); } catch { log(`${f.name} is not a valid JSON file.`, 'warn'); }
});

function slugify(t) {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'config';
}

// ---- lists: the variants of the project, and what this browser keeps (the
// automatic backups, or every save when the page has no dryfit.py to write files) ----
let projectConfigs = [];
let currentVariant = null; // name of the variant last loaded or saved
function renderConfigLists() {
  const loc = localConfigs();
  const cur = (n) => (n === currentVariant ? ' class="current" aria-current="true"' : '');
  $('cfg-project').innerHTML = projectConfigs.length
    ? projectConfigs.map((c, i) => `<li data-project="${i}"${cur(c.name)} title="Load ${esc(c.file)}"><span>${esc(c.name)}</span></li>`).join('')
    : `<li class="empty">${store.server ? 'No variant yet: name the layout on screen and save it.' : 'No variant in this project.'}</li>`;
  $('cfg-local-title').textContent = store.server ? `Backups in this browser (${loc.length})` : `Saved in this browser (${loc.length})`;
  $('cfg-local-box').hidden = store.server && !loc.length;
  if (!store.server) $('cfg-local-box').open = true;
  $('cfg-local').innerHTML = loc.length
    ? loc.map((c, i) => `<li data-local="${i}"${cur(c.name)} title="Load"><span>${esc(c.name)}</span><small>${esc(c.savedAt || '')}</small><button data-dellocal="${i}" title="Delete" aria-label="Delete">×</button></li>`).join('')
    : '<li class="empty">Nothing yet.</li>';
}
$('cfg-local').addEventListener('click', (e) => {
  const del = e.target.closest('[data-dellocal]')?.dataset.dellocal;
  const list = localConfigs();
  if (del !== undefined) {
    const [gone] = list.splice(Number(del), 1);
    localStorage.setItem(CONFIGS_KEY, JSON.stringify(list));
    renderConfigLists();
    log(`“${gone.name}” deleted from this browser.`, '');
    return;
  }
  const i = e.target.closest('[data-local]')?.dataset.local;
  if (i !== undefined) loadConfig(list[Number(i)], 'this browser');
});
$('cfg-project').addEventListener('click', async (e) => {
  const i = e.target.closest('[data-project]')?.dataset.project;
  if (i === undefined) return;
  const entry = projectConfigs[Number(i)];
  try {
    loadConfig(await store.readVariant(entry.file), entry.file);
  } catch { log(`Cannot read ${inProject(`variants/${entry.file}`)}.`, 'warn'); }
});
function refreshProjectConfigs() {
  store.listVariants().then((l) => { projectConfigs = l; renderConfigLists(); })
    .catch(() => renderConfigLists());
}
refreshProjectConfigs();
renderConfigLists();
recordHistory(true);
updateHistoryUi();

// ---- the project menu (header): home, new, open, save a copy, recent ----
const goToProject = (path) => { location.href = `workspace.html?project=${encodeURIComponent(path)}`; };
const session = store.server ? await getSession() : null;
$('brand-project').textContent = project.name;
$('prj-path').textContent = PROJECT_DIR;
for (const b of document.querySelectorAll('#prj-menu [data-prj]')) if (b.dataset.prj !== 'home') b.disabled = !store.server;
function toggleProjectMenu(open = $('prj-menu').hidden) {
  $('prj-menu').hidden = !open;
  $('prj-btn').setAttribute('aria-expanded', String(open));
}
$('prj-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleProjectMenu(); });
addEventListener('click', (e) => { if (!e.target.closest('#prj-menu')) toggleProjectMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleProjectMenu(false); });
const parentOf = (p) => p.replace(/[\\/][^\\/]+$/, '');
$('prj-menu').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-prj]')?.dataset.prj;
  const recent = e.target.closest('[data-path]')?.dataset.path;
  if (!act && !recent) return;
  toggleProjectMenu(false);
  if (recent) return goToProject(recent);
  if (act === 'home') location.href = './';
  if (act === 'new') {
    const made = await projectDialog({ title: 'New project', action: 'Create project', location: parentOf(PROJECT_DIR), submit: (folder, name) => createProject(folder, name) });
    if (made) goToProject(made.path);
  }
  if (act === 'open') {
    const path = await chooseFolder('Open a dryfit project (a folder with a dryfit.json)', parentOf(PROJECT_DIR));
    if (!path) return;
    try { goToProject((await openProject(path)).path); } catch (err) { log(`${err.message}.`, 'warn'); }
  }
  if (act === 'copy') {
    const copy = await projectDialog({
      title: 'Save a copy as', action: 'Save copy', name: `${project.name} copy`, location: parentOf(PROJECT_DIR),
      submit: async (folder, name) => {
        const c = await saveProjectAs(PROJECT_DIR, folder, name);
        // the scene on screen goes along, as a variant of the copy
        await writeVariantIn(c.path, getConfig($('cfg-name').value.trim() || 'Scene on screen')).catch(() => {});
        return c;
      },
    });
    if (copy) goToProject(copy.path);
  }
});
const others = (session?.recent || []).filter((p) => p.path !== PROJECT_DIR).slice(0, 6);
$('prj-recent-group').hidden = !others.length;
$('prj-recent').innerHTML = others.map((p) => `<button role="menuitem" data-path="${esc(p.path)}" title="${esc(p.path)}">${esc(p.name)}</button>`).join('');

// ---- the parts library (drawer): add a part to the scene ----
let libView = null;
function toggleLibrary(open = $('lib-drawer').hidden) {
  $('lib-drawer').hidden = !open;
  document.querySelector('#toolbar [data-act="library"]').classList.toggle('on', open);
  if (!open) { closePartSheet(); return; }
  if (!libView) {
    libView = libraryView($('lib-grid'), lib, { pxPerMm: 2, onOpen: (id) => openPartSheet(lib, id, sheetOptions(id)) });
    for (const b of $('lib-grid').querySelectorAll('.lib-part')) b.draggable = true;
  }
  $('lib-search').focus();
}
function sheetOptions(partId) {
  const m = lib.meta(partId);
  return {
    onAdd: addFromLibrary,
    addBlocked: m.category === 'prototyping' ? 'The perfboard is set in dryfit.json for now (its items and nets).'
      : !store.server ? 'Read-only: start dryfit with python dryfit.py to change the project.' : null,
  };
}
// a free spot on the mat: the first one, from the front left, whose footprint
// does not overlap a part already there
function freeSpot(partId) {
  const probe = lib.build(partId);
  const size = new THREE.Box3().setFromObject(probe.group).getSize(new THREE.Vector3());
  const taken = Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape && c.group.visible)
    .map((c) => new THREE.Box3().setFromObject(c.group).expandByScalar(5));
  for (let z = MAT_D / 2 - 20 - size.z / 2; z > -MAT_D / 2 + size.z / 2; z -= 10) {
    for (let x = -MAT_W / 2 + 20 + size.x / 2; x < MAT_W / 2 - size.x / 2; x += 10) {
      const b = new THREE.Box3(new THREE.Vector3(x - size.x / 2, 0, z - size.z / 2), new THREE.Vector3(x + size.x / 2, size.y, z + size.z / 2));
      if (!taken.some((t) => t.intersectsBox(b))) return [x, 0, z];
    }
  }
  return [0, 0, 0];
}
async function addFromLibrary(partId, at = null) {
  const m = lib.meta(partId);
  // an id starts with a letter: 18650-holder becomes power-18650-holder
  const name = partId.split('/').pop().replace(/[^a-z0-9]+/gi, '-');
  const base = /^[a-z]/i.test(name) ? name : `${m.category}-${name}`;
  let id = base, n = 2;
  while (project.parts[id] || comps[id]) id = `${base}-${n++}`;
  try {
    await window.ink.add(id, partId, { p: at || freeSpot(partId), label: m.name });
    select(id);
    log(`${m.name} added as “${id}”. Drag it into place; it is saved in dryfit.json.`, 'ok');
  } catch (err) {
    log(`Cannot add ${m.name}: ${err.message}.`, 'warn');
  }
}
$('lib-close').addEventListener('click', () => toggleLibrary(false));
// drag a part from the drawer and drop it on the scene: it lands where it is dropped
const DND_TYPE = 'application/x-dryfit-part';
$('lib-grid').addEventListener('dragstart', (e) => {
  const b = e.target.closest('.lib-part');
  if (!b) return;
  e.dataTransfer.setData(DND_TYPE, b.dataset.id);
  e.dataTransfer.effectAllowed = 'copy';
  const img = b.querySelector('img');
  if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
});
const overScene = (e) => e.target === canvas || !!e.target.closest?.('.labels');
function dropPoint(e) {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const p = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
  if (!p) return null;
  return [THREE.MathUtils.clamp(p.x, -MAT_W / 2 + 10, MAT_W / 2 - 10), 0, THREE.MathUtils.clamp(p.z, -MAT_D / 2 + 10, MAT_D / 2 - 10)].map((v) => Math.round(v));
}
document.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes(DND_TYPE) || !overScene(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('drop', (e) => {
  const partId = e.dataTransfer.getData(DND_TYPE);
  if (!partId || !overScene(e)) return;
  e.preventDefault();
  const blocked = sheetOptions(partId).addBlocked;
  if (blocked) { log(blocked, 'warn'); return; }
  const at = dropPoint(e);
  if (at) addFromLibrary(partId, at);
});
$('lib-search').addEventListener('input', (e) => libView?.filter(e.target.value));$('prj-recent').addEventListener('click', (e) => { const p = e.target.closest('[data-path]')?.dataset.path; if (p) goToProject(p); });

// =====================================================================
// Main loop
// =====================================================================
const clock = new THREE.Clock();
// the inkstation simulation, once per frame
function simFrame(now, dt) {
  // environment seen by the sensor: distances to the mug and the charger
  const sp = comps.sensor.group.position;
  const mp = comps.mug.group.position, tp = comps.tp.group.position;
  station.env.mugT = mugT;
  station.env.dMug = Math.max(0, Math.hypot(sp.x - mp.x, sp.z - mp.z) - mug.radius - 6);
  station.env.dTP = Math.max(0, Math.hypot(sp.x - tp.x, sp.z - tp.z) - 14);

  station.step(dt * speed);
  updateFlash(now);

  // LEDs
  const esp = comps.esp, tpc = comps.tp;
  esp.ledRed.material.emissiveIntensity = station.powered && station.voltage > 2.6 ? 2.2 : 0;
  const awake = station.powered && (now < ledUntil || station.phase() === 'measure');
  esp.ledBlue.material.emissiveIntensity = awake ? 3 : 0;
  tpc.ledRed.material.emissiveIntensity = station.usb && station.chargeI > 0 ? 2.5 : 0;
  tpc.ledBlue.material.emissiveIntensity = station.usb && station.chargeDone ? 2.5 : 0;

  // sparks: speed grows with the current, direction flips while charging
  const load = station.powered ? (now < ledUntil ? 30 : station.currentNow()) : 0;
  for (const { id, sparks } of flows) {
    const w = wireById(id);
    if (!w) continue;
    const isBat = id === 'cell-plus';
    const I = isBat ? load - station.chargeI : load;
    const mag = Math.abs(I);
    const v = mag < 0.01 ? 0 : THREE.MathUtils.clamp(Math.log10(1 + mag) * 0.22, 0.03, 0.75);
    const dir = I >= 0 ? 1 : -1;
    for (const s of sparks) {
      s.visible = showWires && mag > 0.01 && !!w.curve;
      if (!s.visible) continue;
      s.userData.u = (s.userData.u + dir * v * dt + 1) % 1;
      w.curve.getPointAt(s.userData.u, s.position);
    }
    sparkMat.opacity = 0.35 + Math.min(0.65, Math.log10(1 + load + station.chargeI) * 0.3);
  }
  const usb = wireById('usb');
  if (usb) usb.mesh.visible = usbPlug.visible = station.usb && showWires;
}

function frame(now) {
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;

  if (SIM) simFrame(now, dt);

  if (flipT !== flipTarget) {
    flipT = flipTarget > flipT ? Math.min(flipTarget, flipT + dt / 0.9) : Math.max(flipTarget, flipT - dt / 0.9);
    const e = flipT < 0.5 ? 4 * flipT ** 3 : 1 - Math.pow(-2 * flipT + 2, 3) / 2;
    board.group.rotation.x = Math.PI * e;
    board.group.position.y = PB.BOARD_LIFT + 40 * e;
    rebuildWiresFor(BOARD_ID);
    updateFootprint();
    updateDesignUi();
    if (flipT === 0) attachGizmo();
  }
  for (const c of Object.values(comps)) if (c.update && !c.shape) c.update(dt, time); // animated parts (the mug's steam)

  if (camAnim) {
    const f = Math.min(1, (now - camAnim.t0) / 900);
    const e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
    camera.position.lerpVectors(camAnim.p0, camAnim.v.pos, e);
    controls.target.lerpVectors(camAnim.q0, camAnim.v.target, e);
    if (f >= 1) { camAnim = null; savePrefs(); }
  }
  controls.update();
  if (SIM) updateUi(now);
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}

if (SIM) station.wake('boot');
updateDesignUi();

function savePrefs() {
  if (!prefsReady) return;
  const open = {};
  document.querySelectorAll('#sim details').forEach((d) => { const k = d.querySelector('summary')?.textContent.trim(); if (k) open[k] = d.open; });
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    mode, wires: showWires, mug: $('chk-mug').checked, labels, xray,
    info: $('info').classList.contains('collapsed'),
    speed: mode === 'design' ? speedBeforeDesign : speed, open,
    camera: { pos: camera.position.toArray(), target: controls.target.toArray() },
  }));
}
(function restorePrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); } catch { /* ignore */ }
  if (p) {
    if (p.open) document.querySelectorAll('#sim details').forEach((d) => { const k = d.querySelector('summary')?.textContent.trim(); if (k in p.open) d.open = p.open[k]; });
    if (p.speed !== undefined) setSpeed(p.speed);
    if (p.mode && p.mode !== mode) setMode(p.mode);
    if (p.wires !== undefined) setShowWires(p.wires);
    if (p.mug !== undefined) { $('chk-mug').checked = p.mug; showReference(p.mug); }
    if (p.labels !== undefined) setLabels(p.labels);
    if (p.xray && board) { xray = true; document.querySelector('#toolbar [data-act="xray"]').classList.add('on'); board.setXray(true); }
    if (p.info !== undefined) setInfoCollapsed(p.info);
    if (p.camera) { camAnim = null; camera.position.fromArray(p.camera.pos); controls.target.fromArray(p.camera.target); controls.update(); }
  }
  prefsReady = true;
})();
document.querySelectorAll('#sim details').forEach((d) => d.addEventListener('toggle', savePrefs));
controls.addEventListener('end', savePrefs);
requestAnimationFrame(frame);
setTimeout(() => $('toast').classList.add('hide'), 9000);
window.__sim = { station, comps, wires, CAPACITY };
window.ink = installAgent({
  scene, camera, controls, comps, $, live: liveBus, renderer, wireMeshes: () => wires.map((w) => w.mesh),
  wires, lib, getProject: () => project, editProject, boardId: BOARD_ID, projectDir: PROJECT_DIR, store, setPartOptions, getLayout: () => layout, changeLayout, setWireGuard, boardReport: () => board?.report,
  getConfig, applyConfig, addShape, removeShape, saveShapes, saveLayout, rebuildWiresFor, updateFootprint, updateDesignUi,
  select, setMode, setShowWires, log, undo, redo, setLabels, frameView,
  setCamera(pos, target) { camAnim = null; camera.position.copy(pos); controls.target.copy(target); controls.update(); savePrefs(); },
});
window.ink.live = installLive({
  $, bus: liveBus, ink: window.ink, getConfig, log, projectDir: PROJECT_DIR, reloadProject,
  // scenes published before projects were named belong to the inkstation
  sameProject: (dir) => store.sameProject(dir),
  isBusy: () => !!drag || tc.dragging,
  applyRemoteConfig(cfg) { applyConfig(cfg, { fromHistory: true, keepSelection: true }); recordHistory(true); },
  backupLocal(name) {
    const list = localConfigs();
    list.unshift(getConfig(name));
    localStorage.setItem(CONFIGS_KEY, JSON.stringify(list.slice(0, 30)));
    renderConfigLists();
    log(`Ta scène d’avant la synchro est gardée dans « Dans ce navigateur » : ${name}.`, '');
  },
  setCamera(pos, target) {
    camAnim = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), v: { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) } };
  },
}); // handy for poking around in the console
