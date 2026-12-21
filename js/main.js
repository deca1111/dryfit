// dryfit workspace: scene, parts, wires, drag & drop, panels, simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadLibrary } from '../parts/library.js';
import { MAT } from '../parts/common.js';
import { migrateConfig, migrateBoard, patchBoard, toDeg, toRad, VARIANT_FORMAT } from './project.js';
import { Simulation, loadFirmware } from './sim.js';
import { simPanel, readoutText, mountPart } from './sim-panel.js';
import { buildShape, dimsText, SHAPE_COLORS, SHAPE_TYPES, DESK_PROFILE } from './shapes.js';
import { installAgent } from './agent.js';
import { installLive } from './live.js';
import { openStorage, getSession, openProject, createProject, saveProjectAs, writeVariantIn } from './storage.js';
import { libraryView, openPartSheet, closePartSheet } from './library-ui.js';
import { deskClock as makeDeskClock } from './desk-clock.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { projectDialog, chooseFolder } from './project-dialog.js';
import { wiringSheet } from './sheet.js';
import * as G from './groups.js';
import { placeMissing, connect, disconnect, disconnectPart, resolvePin, netlist } from './wiring.js';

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
// browser storage is per project: dryfit-<name>@<project folder>. Older keys
// are read once and renamed: inkstation-sim-<name>@<folder>, and the bare
// dryfit-<name> / inkstation-sim-<name> of the inkstation, dryfit's default
// project until it moved to its own repo (they go to the first project named
// inkstation that has none of its own).
function skey(name) {
  const key = `dryfit-${name}@${PROJECT_DIR}`;
  const olds = [`inkstation-sim-${name}@${PROJECT_DIR}`];
  if (project.name === 'inkstation') olds.push(`dryfit-${name}`, `inkstation-sim-${name}`);
  try {
    if (localStorage.getItem(key) === null) {
      const old = olds.find((k) => localStorage.getItem(k) !== null);
      if (old) { localStorage.setItem(key, localStorage.getItem(old)); localStorage.removeItem(old); }
    }
  } catch { /* storage unavailable */ }
  return key;
}
const inProject = (rel) => `${PROJECT_DIR}${PROJECT_DIR.includes('\\') ? '\\' : '/'}${rel}`.replace(/([\\/])[\\/]+/g, '$1');
// the project's perfboard, if it has one: the part that carries board items
const BOARD_ID = Object.keys(project.parts).find((id) => project.parts[id].items) ?? null;
let BOARD_DEF = BOARD_ID ? project.parts[BOARD_ID] : null;
// the simulation: the behaviours of the parts (parts/<part>/behavior.js) and
// the project's firmware stub (firmware/stub.js); none when it has neither
await lib.loadBehaviors();
const firmwareFactory = await loadFirmware(store).catch((err) => { console.warn('firmware/stub.js:', err); return null; });
let SIM = false;
if (!BOARD_ID) document.body.classList.add('noboard');
const D2R = Math.PI / 180;
const MAT_W = 400, MAT_D = 300;
// parts can leave the mat for the desk around it, up to here (x, z)
const DESK_X = 560, DESK_Z = 380;
const $ = (id) => document.getElementById(id);
const fr = (x, d = 1) => x.toFixed(d);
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
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 330, bottom: -330, near: 50, far: 1000 });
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
table.position.y = -1;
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
  ctx.fillText(`${project.name} · 1 square = 1 cm`, 24, h - 24);
});
const mat = new THREE.Mesh(new THREE.BoxGeometry(MAT_W, 1, MAT_D), [
  ...Array(2).fill(new THREE.MeshStandardMaterial({ color: 0x1f4337 })),
  new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.85 }),
  ...Array(3).fill(new THREE.MeshStandardMaterial({ color: 0x1f4337 })),
]);
mat.position.y = -0.5;
mat.receiveShadow = true;
scene.add(mat);

// a bedside clock on the desk, behind the mat: the time of the simulation
const deskClock = makeDeskClock(renderer.capabilities.getMaxAnisotropy());
deskClock.group.position.set(-150, -1, -190);
deskClock.group.rotation.y = 0.3;
scene.add(deskClock.group);

// =====================================================================
// Parts
// =====================================================================
const sim = new Simulation({ log: (msg, kind) => log(msg, kind) });
let panel = null; // the simulation panel, built once the firmware is in place

const comps = {};
const pickRoots = [];
const wires = [];
let selected = null; // the part or volume that is picked alone (null for several, or a group)
let picked = []; // everything that is picked: ids of parts, volumes and groups
let groups = []; // js/groups.js, saved with the variant
let openId = null; // the group (or the perfboard) that is open: alone on screen
let openIds = null; // the parts and volumes shown then
const pivot = new THREE.Object3D(); // what the 3D handle holds when several things are picked
let flipPose = null; // the board's pose in the layout, while the underside view is on (see startUnderside)
let showWires = true;
let showRefs = true; // reference objects (a mug…), for scale
// undo / redo: snapshots of the whole configuration (see "Configurations" below)
const hist = { list: [], idx: -1, timer: 0, restoring: false };
const liveBus = { publish() {}, publishConfig() {} }; // filled in by live.js when dryfit.py is running
let mode = 'design'; // 'design' = building (the bench is off), 'proto' = running (Run)
// display preferences (mode, cables, mug, labels, open panels, camera…) survive a reload
const PREFS_KEY = skey('prefs-v1');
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
  placeInView(c);
  if (label) {
    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = label;
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 0) clickThing(id, adds(e)); });
    el.addEventListener('dblclick', (e) => { e.stopPropagation(); openFrom(id); });
    const obj = new CSS2DObject(el);
    obj.position.set(0, labelY, labelZ);
    built.group.add(obj);
    c.labelEl = el;
  }
  return c;
}

// ---------- the perfboard is rebuilt whenever its layout changes ----------
const BOARD_KEY = skey('board-v1');
const OPTIONS_KEY = skey('options-v1');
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
const describeItems = (items) => PB.describeItems(items, lib);
// what js/wiring.js needs to know about the project's surroundings
const wiringEnv = () => ({ boardId: BOARD_ID, meta: (id) => lib.parts[id]?.meta, layout, describe: describeItems });
function mountBoard() {
  if (!BOARD_ID) return;
  // connectors dryfit made after this layout was saved: they get a place on it
  const full = placeMissing(BOARD_DEF, layout, describeItems);
  if (full.length && ready) flash(`No free holes left on the perfboard for ${full.map((id) => `${itemName(id).replace(/^The/, 'the')}`).join(', ')}: make it bigger, or move its blocks.`);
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
  if (ready && picked.length) attachGizmo();
  // what is mounted on the board can be picked too (modules, passives); it moves with the board
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) {
      addComp(id, board.modules[id], { dragRoot: BOARD_ID, label: it.label, labelY: it.labelY ?? 12 });
      if (it.part) attachBehavior(id, it.part, it);
    }
    else if (it.kind === 'passives' && board.blocks[id]) addComp(id, { group: board.blocks[id], anchors: {} }, { dragRoot: BOARD_ID });
  }
  board.xray.traverse((o) => { if (o.isMesh) o.userData.compId = BOARD_ID; });
  board.setXray(xray);
  applyPartOptions();
  if (!ready) return;
  rebuildWiresFor(BOARD_ID);
  markLabels();
  updateFootprint();
  updateDesignUi();
}
function saveBoard() { if (layout) localStorage.setItem(BOARD_KEY, JSON.stringify(layout)); recordHistory(); }
mountBoard();

// a part's behaviour in the simulation, if its library part has one; kept when
// the part is only built again with the same options (it keeps its state)
function attachBehavior(id, partId, def = {}) {
  const mod = lib.behavior(partId);
  const declared = lib.meta(partId).options || {};
  const options = { ...Object.fromEntries(Object.entries(declared).map(([k, o]) => [k, o.default])), ...optionsOf(id) };
  const key = JSON.stringify([partId, options, def.params || {}]);
  const old = sim.parts[id];
  if (old && old.key === key) return old;
  if (!mod) { if (old) sim.remove(id); return null; }
  const inst = mod.create({ id, part: partId, options, params: def.params || {}, sim, label: def.label ?? lib.meta(partId).name, comp: () => comps[id] });
  if (!inst) { if (old) sim.remove(id); return null; }
  inst.key = key;
  sim.add(id, inst);
  return inst;
}
// the project's parts, at their home position
function addPart(id, def) {
  if (!lib.parts[def.part]) throw new Error(`unknown part ${def.part} (see ink.library())`);
  const h = homeOf(def.home);
  const opts = buildOptions(id, def.part);
  const inst = attachBehavior(id, def.part, def);
  const c = addComp(id, lib.build(def.part, { ...(def.params || {}), ...opts, ...(inst?.texture ? { texture: inst.texture } : {}) }), {
    pos: [h.x, h.z], ry: h.ry, label: def.label ?? lib.meta(def.part).name, labelY: def.labelY ?? 20,
  });
  for (const k of Object.keys(c.options || {})) delete opts[k];
  c.builtWith = JSON.stringify(opts); // the build-time options, to know when to build again
  if (def.home?.p?.[1]) c.group.position.y = def.home.p[1];
  c.home.y = c.group.position.y;
  c.part = def.part;
  // reference objects (a mug…) give a sense of scale: not counted in the measures
  c.reference = lib.meta(def.part).category === 'reference';
  placeInView(c);
  return c;
}
function removePart(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  unpick(id);
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  c.labelEl?.remove();
  disposeTree(c.group);
  delete comps[id];
  delete partOptions[id];
  sim.remove(id);
  panel?.build();
}
// the same part built again (an option changed), where it stands
function rebuildPart(id) {
  const old = comps[id];
  const was = pickedRoots().includes(old);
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
  panel?.build();
  if (was) select(picked);
}
for (const [id, def] of Object.entries(project.parts)) if (id !== BOARD_ID) addPart(id, def);
applyPartOptions();
SIM = Object.keys(sim.parts).length > 0 || !!firmwareFactory;
document.body.classList.toggle('nosim', !SIM);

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
  if (w.kind !== 'usb') w.mesh.visible = showWires && wireInView(w); // the USB cable shows while it is plugged in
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
    h.visible = h.userData.needed && showWires && wireInView(w);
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
// the wires that carry the current: on the battery's + (it flows back while
// charging) and through a switch (the rail), six sparks each, made when needed
const sparksByWire = new Map();
function flowOf(w) {
  const ends = [w.from, w.to].filter(Boolean);
  if (ends.some(([id, pin]) => sim.parts[id]?.role === 'battery' && pin === '+')) return 'battery';
  if (ends.some(([id]) => sim.parts[id]?.role === 'switch')) return 'rail';
  return null;
}
function sparksOf(w) {
  const k = JSON.stringify([w.from, w.to]);
  if (!sparksByWire.has(k)) {
    const sparks = [];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(sparkGeo, sparkMat);
      s.userData.u = i / 6;
      s.visible = false;
      scene.add(s);
      sparks.push(s);
    }
    sparksByWire.set(k, sparks);
  }
  return sparksByWire.get(k);
}

// =====================================================================
// Selection footprint and layout persistence
// =====================================================================
// the selection, in both modes: corner brackets around it, drawn over
// everything; a selected volume also lights up its edges (shapes.js)
const bracketMat = new LineMaterial({ color: 0xff7a5c, linewidth: 3, depthTest: false, transparent: true });
bracketMat.resolution.set(innerWidth, innerHeight);
addEventListener('resize', () => bracketMat.resolution.set(innerWidth, innerHeight));
const brackets = new LineSegments2(new LineSegmentsGeometry(), bracketMat);
brackets.renderOrder = 20;
brackets.visible = false;
scene.add(brackets);
let litShapes = new Set();
function bracketPoints(box, pts) {
  box.expandByScalar(3);
  const size = box.getSize(new THREE.Vector3());
  const len = [size.x, size.y, size.z].map((v) => Math.min(Math.max(v * 0.3, 5), v / 2, 22));
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const sx = x === box.min.x ? 1 : -1, sy = y === box.min.y ? 1 : -1, sz = z === box.min.z ? 1 : -1;
    pts.push(x, y, z, x + sx * len[0], y, z, x, y, z, x, y + sy * len[1], z, x, y, z, x, y, z + sz * len[2]);
  }
}
function updateFootprint() {
  const lit = new Set(pickedRoots().filter((c) => c.shape));
  for (const c of litShapes) if (!lit.has(c)) c.setSelected?.(false);
  for (const c of lit) if (!litShapes.has(c)) c.setSelected?.(true);
  litShapes = lit;
  const pts = []; // one set of brackets for each thing, one for a whole group
  for (const u of picked) {
    const box = comps[u] ? new THREE.Box3().setFromObject(comps[u].group) : boxOf(pickedRoots([u]));
    if (!box.isEmpty()) bracketPoints(box, pts);
  }
  brackets.visible = pts.length > 0;
  if (pts.length) {
    brackets.geometry.dispose();
    brackets.geometry = new LineSegmentsGeometry().setPositions(pts);
  }
  if (tc?.object === pivot && !tc.dragging) placePivot();
  updatePose();
}

const LAYOUT_KEY = skey('layout-v1');
function saveLayout() {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutData()));
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(partOptions));
  recordHistory();
}
function layoutData() {
  const data = {};
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape) {
    const g = c.group;
    const { y, r } = c.id === BOARD_ID && flipPose ? flipPose : { y: g.position.y, r: g.rotation }; // not the pose of the underside view
    data[c.id] = { p: [g.position.x, y, g.position.z], r: [r.x, r.y, r.z] };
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
let hadScene = false; // a scene was there before this visit (this browser, or the live sync)
try {
  const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
  hadScene = !!saved;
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
const adds = (e) => mode === 'design' && (e.shiftKey || e.ctrlKey || e.metaKey); // adds to what is picked
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || sheet?.open) return;
  if (tc.object && tc.axis !== null) { controls.enabled = false; drag = { gizmo: true }; return; }
  const hit = pick(e);
  if (!hit) {
    drag = { empty: true, x: e.clientX, y: e.clientY, add: adds(e) };
    if (mode === 'design' && e.shiftKey) { drag.box = true; controls.enabled = false; canvas.setPointerCapture(e.pointerId); }
    return;
  }
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
  if (hit.wireId !== undefined) { drag = { wire: hit.wireId, x: e.clientX, y: e.clientY }; return; }
  const root = comps[comps[hit.compId].dragRoot], unit = unitOf(hit.compId);
  const many = picked.length > 1 && pickedRoots().includes(root);
  const blockId = hit.object.userData.blockId;
  if (mode === 'design' && blockId && flipT === 0 && !many && !isGroup(unit) && !adds(e)) {
    const lp = boardPoint(e);
    const [hi, hj] = lp ? PB.holeAt(layout, lp.x, lp.z) : layout.items[blockId].at;
    const [bi, bj] = layout.items[blockId].at;
    drag = { block: blockId, grab: [hi - bi, hj - bj], hit, x: e.clientX, y: e.clientY, moved: false };
    return;
  }
  // everything that is picked moves together, and so does a group
  const roots = many ? pickedRoots() : pickedRoots([unit]);
  const home = roots.map((c) => c.group.position.clone());
  const room = (k, max) => [Math.max(...home.map((h) => -max - h[k])), Math.min(...home.map((h) => max - h[k]))];
  drag = {
    hit, roots, home, add: adds(e), x: e.clientX, y: e.clientY, moved: false,
    from: (floorPoint(e) || hit.point).clone(), dx: room('x', DESK_X), dz: room('z', DESK_Z),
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
  if (drag && drag.roots) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    const fp = floorPoint(e);
    if (!fp) return;
    const dx = THREE.MathUtils.clamp(fp.x - drag.from.x, ...drag.dx), dz = THREE.MathUtils.clamp(fp.z - drag.from.z, ...drag.dz);
    drag.roots.forEach((c, i) => { c.group.position.x = drag.home[i].x + dx; c.group.position.z = drag.home[i].z + dz; });
    rebuildWiresFor(drag.roots.length === 1 ? drag.roots[0].id : null);
    updateFootprint();
    if (mode === 'design') updateDesignUi();
    return;
  }
  if (drag?.box) { drawBox(drag, e); return; }
  if (drag) return;
  const hit = pick(e);
  canvas.style.cursor = !hit ? (sheet?.hit(raycaster) ? 'pointer' : 'default')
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
  $('marquee').hidden = true;
  if (d.empty) {
    if (d.box && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) { pickBox(d, e); return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) return;
    pick(e);
    if (sheet?.hit(raycaster)) sheet.setOpen(true); else if (!d.add) select(null);
    return;
  }
  if (d.wire !== undefined) { selectWire(d.wire); return; }
  if (d.block && d.moved) { saveBoard(); return; }
  if (d.moved) { saveMoved(d.roots); return; }
  if (d.hit.object.userData.underside) { selectUnderside(d.hit.object); return; }
  const id = d.hit.compId;
  clickThing(id, d.add);
  if (mode === 'design' || !SIM) return;
  sim.parts[id]?.click?.(sim);
});

canvas.addEventListener('dblclick', (e) => {
  if (mode !== 'design' || sheet?.open) return;
  const hit = pick(e);
  if (hit?.compId) openFrom(hit.compId);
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
// several things, or a group: the handle holds a pivot at their common centre,
// and they follow it
let hold = null; // where everything was when the handle was grabbed
const setPose = (c, m) => m.decompose(c.group.position, c.group.quaternion, new THREE.Vector3());
function placePivot() {
  boxOf(pickedRoots()).getCenter(pivot.position).round(); // whole mm: the 1 mm steps stay 1 mm
  pivot.rotation.set(0, 0, 0);
  pivot.updateMatrixWorld();
}
scene.add(pivot);
tc.addEventListener('mouseDown', () => {
  if (tc.object !== pivot) return;
  pivot.updateMatrix();
  hold = { inv: pivot.matrix.clone().invert(), from: pickedRoots().map((c) => { c.group.updateMatrix(); return [c, c.group.matrix.clone()]; }) };
});
function gizmoRoot() { return Object.values(comps).find((c) => c.group === tc.object); }
tc.addEventListener('objectChange', () => {
  if (tc.object === pivot) {
    if (!hold) return;
    pivot.updateMatrix();
    const by = pivot.matrix.clone().multiply(hold.inv);
    for (const [c, m] of hold.from) setPose(c, by.clone().multiply(m));
    rebuildWiresFor(null);
    updateFootprint();
    updateDesignUi();
    return;
  }
  const root = gizmoRoot();
  if (!root) return;
  if (root.shape) root.live();
  rebuildWiresFor(root.id);
  updateFootprint();
  updateDesignUi();
});
tc.addEventListener('mouseUp', () => {
  if (tc.object === pivot && hold) {
    const roots = hold.from.map(([c]) => c);
    hold = null;
    settle(roots);
    return;
  }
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
let speed = 60;
const logItems = [];

function simClock(t, withDate = true) {
  const d = new Date(t * 1000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return withDate ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}` : hm;
}
function log(msg, kind = '') {
  logItems.unshift({ t: sim.t, msg, kind });
  if (logItems.length > 60) logItems.pop();
  $('log-list').innerHTML = logItems
    .map((i) => `<li class="${i.kind}"><span class="mono">${simClock(i.t)}</span>${i.msg}</li>`)
    .join('');
  // the latest message, shown while the log is folded
  const tmp = document.createElement('div');
  tmp.innerHTML = msg;
  $('log-last').textContent = tmp.textContent;
}

// =====================================================================
// UI panels
// =====================================================================
// the speed of the clock while running (simulated seconds per second); 0 = paused
const SPEEDS = [[1, '×1', 'Real time'], [60, '1 min/s', 'One minute per second'], [3600, '1 h/s', 'One hour per second'], [86400, '1 day/s', 'One day per second']];
$('speed').innerHTML = SPEEDS.map(([s, l, t]) => `<option value="${s}" title="${t}">${l}</option>`).join('');
let lastSpeed = 60; // the speed a pause comes back to
function setSpeed(s) {
  speed = s;
  sim.speed = s;
  if (s) lastSpeed = s;
  if (mode !== 'design') $('speed').value = lastSpeed;
  const paused = s === 0;
  $('sim-pause').disabled = mode === 'design';
  $('sim-pause').classList.toggle('on', paused && mode !== 'design');
  $('sim-pause').title = paused ? 'Resume (Space)' : 'Pause (Space)';
  $('sim-pause').setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  document.body.classList.toggle('paused', paused && mode !== 'design');
  savePrefs();
}
// while building, the speed is the one the next Run starts at
$('speed').addEventListener('change', (e) => {
  const s = Number(e.target.value);
  if (mode === 'design') { speedBeforeDesign = lastSpeed = s; savePrefs(); } else setSpeed(s);
  e.target.blur(); // Space pauses again
});
$('sim-pause').addEventListener('click', () => setSpeed(speed === 0 ? lastSpeed : 0));
setSpeed(0); // building: the clock waits for Run

// ---------- properties panel (right): the selection, else the overview ----------
// what the panel shows: a part, a volume, a wire, a perfboard wire, or nothing (overview)
function showProperties(what) {
  $('overview').hidden = what !== 'overview';
  $('board-card').hidden = !(what === 'part' && selected === BOARD_ID && BOARD_ID);
  if (what !== 'part') inspector = null;
  if (what === 'overview') $('info-body').innerHTML = '';
  $('info-scroll').scrollTop = 0;
  renderPartList();
}
// Selection. A click in the scene picks the whole group a thing is in; from
// the inside (the group is open) or from the lists, it picks the thing itself.
const isGroup = (id) => !!id && !comps[id] && !!G.find(groups, id);
function leavesOf(u) { return comps[u] ? [comps[u].dragRoot] : G.leaves(groups, u).filter((id) => comps[id]); }
function pickedRoots(units = picked) { return [...new Set(units.flatMap(leavesOf))].map((id) => comps[id]); }
function boxOf(roots) {
  const b = new THREE.Box3();
  for (const c of roots) b.expandByObject(c.group);
  return b;
}
const nameOf = (u) => (isGroup(u) ? G.find(groups, u).name : comps[u]?.shape ? comps[u].shape.name : partLabel(u));
function unitOf(id) {
  if (mode !== 'design') return id;
  const root = comps[id].dragRoot, u = G.topOf(groups, root, openId);
  return u === root ? id : u;
}
function select(what) {
  let list = [...new Set([].concat(what ?? []))].filter((u) => comps[u] || isGroup(u)); // ids that are not in the scene: left out
  if (list.length > 1) {
    list = [...new Set(list.map((u) => comps[u]?.dragRoot ?? u))]; // what sits on the board goes with it
    list = list.filter((u) => !G.pathTo(groups, G.parentOf(groups, u)?.id).some((g) => list.includes(g.id))); // a group brings its members
  }
  if (list.length) $('toast').classList.add('hide');
  picked = list;
  selected = list.length === 1 && comps[list[0]] ? list[0] : null;
  markLabels();
  updateFootprint();
  attachGizmo();
  renderShapeList();
  if (!list.length) { showProperties('overview'); return; }
  if (!selected) { showProperties('many'); renderMany(); return; }
  if (comps[selected].shape) { showProperties('shape'); shapeEditor(selected); return; }
  showProperties('part');
  renderInspector(selected);
}
function markLabels() {
  const on = new Set([...picked, ...picked.filter(isGroup).flatMap(leavesOf)]);
  for (const c of Object.values(comps)) c.labelEl?.classList.toggle('sel', on.has(c.id));
}
function unpick(id) { if (picked.includes(id)) select(picked.filter((u) => u !== id)); }
function clickThing(id, add = false) { if (add) toggle(unitOf(id)); else select(unitOf(id)); }
function toggle(u) {
  const id = comps[u]?.dragRoot ?? u;
  const now = picked.map((x) => comps[x]?.dragRoot ?? x);
  select(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
}
// Shift + drag on empty space: everything that is entirely inside the rectangle
function drawBox(d, e) {
  const m = $('marquee');
  m.hidden = false;
  Object.assign(m.style, { left: `${Math.min(d.x, e.clientX)}px`, top: `${Math.min(d.y, e.clientY)}px`, width: `${Math.abs(e.clientX - d.x)}px`, height: `${Math.abs(e.clientY - d.y)}px` });
}
function pickBox(d, e) {
  const [x0, x1] = [d.x, e.clientX].sort((a, b) => a - b), [y0, y1] = [d.y, e.clientY].sort((a, b) => a - b);
  const inside = (c) => {
    const b = boxOf([c]), p = new THREE.Vector3();
    if (b.isEmpty() || !c.group.visible) return false;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      p.set(x, y, z).project(camera);
      const px = (p.x + 1) / 2 * innerWidth, py = (1 - p.y) / 2 * innerHeight;
      if (p.z > 1 || px < x0 || px > x1 || py < y0 || py > y1) return false;
    }
    return true;
  };
  const got = new Set(Object.values(comps).filter((c) => c.dragRoot === c.id && inside(c)).map((c) => c.id));
  const units = [...new Set([...got].map(unitOf))].filter((u) => leavesOf(u).every((id) => got.has(id)));
  if (units.length) select([...picked, ...units]);
}

// ---- several things, or a group ----
function renderMany() {
  const g = picked.length === 1 ? G.find(groups, picked[0]) : null;
  const roots = pickedRoots(), volumes = roots.filter((c) => c.shape).length;
  const count = G.countText(roots.length - volumes, volumes);
  const size = boxOf(roots).getSize(new THREE.Vector3());
  const ico = (u) => (isGroup(u) ? 'group' : comps[u]?.shape ? 'cube' : CATEGORY_ICON[(comps[u]?.part && lib.meta(comps[u].part).category) || 'prototyping'] || 'chip');
  const rows = (g ? g.members : picked).filter((u) => comps[u] || isGroup(u)).map((u) => `<li data-pick="${esc(u)}" tabindex="0"><svg class="ico"><use href="#i-${ico(u)}"/></svg><span>${esc(nameOf(u))}</span>
      <button class="del" data-out="${esc(u)}" title="${g ? 'Take it out of the group (it stays where it is)' : 'Leave it out of the selection'}" aria-label="Leave out ${esc(nameOf(u))}"><svg class="ico"><use href="#i-close"/></svg></button></li>`);
  const act = (a, icon, text, title, key = '') => `<button data-act="${a}" title="${title}"><svg class="ico"><use href="#i-${icon}"/></svg><span>${text}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  const host = picked.filter(isGroup);
  $('info-body').innerHTML = `
    <header class="insp-head">
      <span class="sec-ico groups"><svg class="ico"><use href="#i-group"/></svg></span>
      <div>${g ? `<input class="title-input" data-group-name value="${esc(g.name)}" aria-label="Name of the group" spellcheck="false">` : `<h2>${picked.length} things</h2>`}
        <p class="sub">${g ? 'Group of ' : ''}${count}</p></div>
    </header>
    <ul class="tree many">${rows.join('')}</ul>
    <dl><dt>Size together (W × D × H)</dt><dd class="num-t">${mm(size.x)} × ${mm(size.z)} × ${mm(size.y)} mm</dd></dl>
    <div class="actions">${g ? act('open', 'eye', 'Open', 'Alone on screen, to work on what is inside (Enter, or a double-click)', 'Enter')
      : act('group', 'group', 'Group', 'Make them one thing, with a name', 'Ctrl+G')}
      ${!g && host.length === 1 ? act('add-to', 'plus', `Add to ${esc(nameOf(host[0]))}`, 'Put the others in this group') : ''}
      ${act('rotate', 'reset', 'Turn 90°', 'Turn them together, a quarter turn')}
      ${act('duplicate', 'copy', 'Duplicate', 'A copy beside it, without its connections (Ctrl+D)')}
      ${g ? act('ungroup', 'ungroup', 'Ungroup', 'Its members stay where they are (Ctrl+Shift+G)') : ''}
      ${act('remove', 'close', 'Remove', 'Take them out of the project (Delete)')}</div>`;
}
const taken = (id) => !!comps[id] || !!project.parts[id] || !!G.find(groups, id);
const GROUPS_KEY = skey('groups-v1');
function setGroups(next) { putGroups(next); recordHistory(); }
function putGroups(next) { // checks them too: a part or a volume may be gone
  groups = G.clean(next, (id) => !!comps[id]);
  localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  if (openId && openId !== BOARD_ID && !G.find(groups, openId)) openThing(null);
  refreshView();
  renderCrumb();
  renderPartList();
}
function makeGroup(units = picked, name = null) {
  units = [...new Set(units.map((u) => comps[u]?.dragRoot ?? u))];
  if (units.length < 2) throw new Error('pick at least two things first: Shift + click them, or Shift + drag around them');
  let n = 1;
  while (taken(`group-${n}`) || groups.some((g) => g.name === `Group ${n}`)) n++;
  const id = G.freshId(name || `Group ${n}`, taken);
  setGroups(G.make(groups, id, name || `Group ${n}`, units));
  select(id);
  return id;
}
function groupPicked() {
  try { makeGroup(); } catch (err) { flash(`${err.message[0].toUpperCase()}${err.message.slice(1)}.`); return; }
  $('info-body').querySelector('[data-group-name]')?.select(); // the name can be typed at once
}
function ungroup(ids = picked.filter(isGroup)) {
  if (!ids.length) return;
  const members = ids.flatMap((id) => G.find(groups, id).members);
  setGroups(ids.reduce((l, id) => G.ungroup(l, id), groups));
  select(members);
}

// ---- opening: a group, or the perfboard, alone on screen. Only a way to look:
// nothing moves, nothing is saved, the checks still see the whole scene ----
let openBack = null; // the camera to come back to
function inView(c) { return flipPose ? c.dragRoot === BOARD_ID : !openIds || openIds.has(c.dragRoot); }
function wireInView(w) { return !flipPose && (!openIds || [...wireRoots(w)].every((id) => openIds.has(id))); }
function placeInView(c) {
  if (c.dragRoot !== c.id) return;
  const wanted = !c.reference || showRefs || !!openIds?.has(c.id), on = inView(c);
  c.group.visible = wanted && on;
  c.group.userData.viewOff = wanted && !on; // hidden by the view only: still there for the checks (js/agent.js)
}
function refreshView() {
  openIds = openId ? new Set(leavesOf(openId)) : null;
  for (const c of Object.values(comps)) placeInView(c);
  const desk = !flipPose && !openIds;
  deskClock.group.visible = desk && showRefs;
  if (sheet) sheet.group.visible = desk;
  for (const w of wires) {
    const on = showWires && wireInView(w);
    if (w.kind !== 'usb') w.mesh.visible = on;
    for (const h of w.housings) if (h) h.visible = on && !!h.userData.needed;
  }
}
function openThing(id, { fly = true } = {}) {
  id = id || null;
  if (id && !isGroup(id) && id !== BOARD_ID) throw new Error(`${id} is not a group (nor the perfboard)`);
  if (id === openId) return;
  if (flipPose) endUnderside();
  if (id && !openId) openBack = { pos: camera.position.clone(), target: controls.target.clone() };
  const left = openId;
  openId = id;
  refreshView();
  renderCrumb();
  select(!id && left && mode === 'design' ? unitOfLeft(left) : null); // back outside: what was open is picked
  updateDesignUi();
  if (id) { if (fly) goView(frameOf(pickedRoots([id]))); }
  else if (openBack) {
    if (fly) goView(openBack); else { camAnim = null; camera.position.copy(openBack.pos); controls.target.copy(openBack.target); controls.update(); }
    openBack = null;
  }
}
const unitOfLeft = (id) => (comps[id] || isGroup(id) ? G.topOf(groups, id) : null);
const goUp = () => openThing(G.parentOf(groups, openId)?.id); // one level out
function openFrom(id) {
  const u = unitOf(id);
  if (isGroup(u)) openThing(u);
  else if (BOARD_ID && comps[id].dragRoot === BOARD_ID) openThing(BOARD_ID);
}
// a new part or volume goes in the group that is open
function joinOpen(id) {
  if (openId === BOARD_ID) openThing(null);
  else if (openId) setGroups(G.moveTo(groups, openId, [id]));
}
function frameOf(roots, dir = camera.position.clone().sub(controls.target)) {
  const ball = boxOf(roots).getBoundingSphere(new THREE.Sphere());
  const d = THREE.MathUtils.clamp((ball.radius * 1.5) / Math.sin(camera.fov * D2R / 2), controls.minDistance, controls.maxDistance);
  return { target: ball.center, pos: ball.center.clone().addScaledVector(dir.normalize(), d) };
}
function renderCrumb() {
  document.body.classList.toggle('opened', !!openId);
  $('crumb').hidden = !openId;
  if (!openId) return;
  const path = isGroup(openId) ? G.pathTo(groups, openId) : [...G.pathTo(groups, G.parentOf(groups, openId)?.id), { id: openId, name: partLabel(openId) }];
  const chev = '<svg class="ico"><use href="#i-chev-down"/></svg>';
  $('crumb').innerHTML = `<button data-open="" title="Back to the whole scene">${esc(project.name)}</button>${
    path.map((g, i) => chev + (i < path.length - 1 ? `<button data-open="${esc(g.id)}">${esc(g.name)}</button>` : `<b>${esc(g.name)}</b>`)).join('')
  }<button class="cap-icon" data-open="${esc(path.at(-2)?.id || '')}" title="Close it (Esc)" aria-label="Close"><svg class="ico"><use href="#i-close"/></svg></button>`;
}
$('crumb').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) openThing(b.dataset.open); });

// ---- one or several things: turn, copy, remove ----
function saveMoved(roots) {
  if (roots.some((c) => !c.shape)) saveLayout();
  if (roots.some((c) => c.shape)) saveShapes();
}
function settle(roots) { // things have moved: everything follows
  rebuildWiresFor(roots.length === 1 ? roots[0].id : null);
  updateFootprint();
  updateDesignUi();
  saveMoved(roots);
}
function turnAround(roots, axis, angle) { // around their common centre
  const c = boxOf(roots).getCenter(new THREE.Vector3()).round();
  const by = new THREE.Matrix4().makeTranslation(c).multiply(new THREE.Matrix4().makeRotationAxis(axis, angle)).multiply(new THREE.Matrix4().makeTranslation(c.clone().negate()));
  for (const r of roots) { r.group.updateMatrix(); setPose(r, by.clone().multiply(r.group.matrix)); }
  settle(roots);
}
async function removeThings(units = picked) {
  const roots = pickedRoots(units);
  const parts = roots.filter((c) => !c.shape && c.id !== BOARD_ID).map((c) => c.id), volumes = roots.filter((c) => c.shape).map((c) => c.id);
  if (!parts.length && !volumes.length) { if (roots.length) flash('The perfboard stays: it can only be taken out of dryfit.json by hand.'); return; }
  const what = units.length === 1 ? nameOf(units[0]) : `${parts.length + volumes.length} things`;
  const drop = () => { volumes.forEach(dropShape); setGroups(groups); if (volumes.length) saveShapes(); };
  select(null);
  try {
    if (parts.length) await editProject((pr) => { for (const id of parts) { disconnectPart(pr, wiringEnv(), id); delete pr.parts[id]; } }, drop);
    else drop();
  } catch (err) { flash(`Cannot remove ${what}: ${err.message}.`); return; }
  const one = parts.length + volumes.length === 1;
  flash(`${what} removed${roots.some((c) => c.id === BOARD_ID) ? ' (not the perfboard)' : ''}. Ctrl+Z brings ${one ? 'it' : 'them'} back.`, 'ok');
}
async function duplicateThings(units = picked) {
  const roots = pickedRoots(units).filter((c) => c.id !== BOARD_ID);
  if (!roots.length) { if (units.length) flash('A project has one perfboard at most: it cannot be duplicated.'); return []; }
  const ids = new Map(), used = new Set(), labels = new Set(Object.keys(project.parts).map(partLabel));
  const parts = roots.filter((c) => !c.shape), volumes = roots.filter((c) => c.shape), by = [15, 0, 15];
  for (const c of parts) {
    const base = c.id.replace(/-\d+$/, '');
    let n = 2;
    while (taken(`${base}-${n}`) || used.has(`${base}-${n}`)) n++;
    ids.set(c.id, `${base}-${n}`);
    used.add(`${base}-${n}`);
  }
  const nextLabel = (id) => {
    const base = partLabel(id).replace(/ \d+$/, '');
    let n = 2;
    while (labels.has(`${base} ${n}`)) n++;
    labels.add(`${base} ${n}`);
    return `${base} ${n}`;
  };
  const place = () => {
    for (const c of parts) if (partOptions[c.id]) partOptions[ids.get(c.id)] = structuredClone(partOptions[c.id]);
    applyPartOptions();
    for (const c of parts) {
      const g = comps[ids.get(c.id)].group;
      g.position.copy(c.group.position).add(new THREE.Vector3(...by));
      g.quaternion.copy(c.group.quaternion);
    }
    const all = shapesData();
    for (const c of volumes) {
      const { id, ...def } = structuredClone(all.find((d) => d.id === c.id));
      ids.set(id, addShape({ ...def, name: `${def.name} (copy)`, p: def.p.map((v, i) => v + by[i]) }).id);
    }
    let next = groups;
    for (const u of units) {
      if (isGroup(u)) next = G.duplicate(next, u, ids, taken);
      const parent = G.parentOf(groups, comps[u]?.dragRoot ?? u);
      const copy = ids.get(comps[u]?.dragRoot ?? u);
      if (parent && copy) next = G.moveTo(next, parent.id, [copy]);
    }
    setGroups(next);
    if (volumes.length) saveShapes();
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  try {
    if (parts.length) {
      await editProject((pr) => {
        for (const c of parts) {
          const g = c.group;
          pr.parts[ids.get(c.id)] = { ...structuredClone(pr.parts[c.id]), label: nextLabel(c.id),
            home: { p: g.position.toArray().map((v, i) => r1(v + by[i])), r: toDeg([g.rotation.x, g.rotation.y, g.rotation.z]).map(r1) } };
        }
      }, () => { place(); select(units.map((u) => ids.get(comps[u]?.dragRoot ?? u))); });
    } else { place(); select(units.map((u) => ids.get(u))); }
  } catch (err) { flash(`Cannot duplicate: ${err.message}.`); return []; }
  log(`${picked.map((u) => esc(nameOf(u))).join(', ')} added${parts.length ? ', without connections' : ''}.`, 'ok');
  return picked;
}

// ---- the pose, typed: millimetres and degrees, on the axes of the handle ----
function poseHtml(id) {
  if (mode !== 'design' || comps[id].dragRoot !== id || flipPose) return '';
  const row = (k, name, step, unit) => `<span>${name}</span>${['x', 'y', 'z'].map((a) => `<input type="number" step="${step}" data-pose="${k}${a}" aria-label="${name} ${a.toUpperCase()}, in ${unit}">`).join('')}`;
  return `<section class="insp-sec pose"><h3 title="Y is up, the mat is at 0. The point measured is the origin of the part, not always its centre.">Pose <small>mm and degrees</small></h3>
    <div class="pose-grid"><span></span><b class="ax-x">X</b><b class="ax-y">Y</b><b class="ax-z">Z</b>${row('p', 'Position', 1, 'mm')}${row('r', 'Angle', 15, 'degrees')}</div></section>`;
}
function updatePose() {
  const g = selected && comps[selected]?.group;
  if (!g || flipPose) return;
  for (const i of $('info-body').querySelectorAll('[data-pose]')) {
    if (i === document.activeElement && tc && !tc.dragging && !drag) continue; // being typed
    const [k, a] = i.dataset.pose;
    i.value = +(k === 'p' ? g.position[a] : g.rotation[a] / D2R).toFixed(1) + 0;
  }
}
$('info').addEventListener('change', (e) => {
  const [k, a] = e.target.dataset?.pose || [];
  if (!k || !selected) return;
  const c = comps[selected], v = parseFloat(e.target.value);
  if (Number.isFinite(v)) {
    if (k === 'p') c.group.position[a] = v; else c.group.rotation[a] = v * D2R;
    settle([c]);
  } else { e.target.blur(); updatePose(); }
});
// which group it is in, for a single part or volume
function groupLine(id) {
  const g = mode === 'design' && G.parentOf(groups, id);
  return g ? `<p class="in-group"><svg class="ico"><use href="#i-group"/></svg><button class="link" data-act="pick-group" title="Pick the whole group">${esc(g.name)}</button><button class="link" data-act="leave" title="It stays where it is">Take it out</button></p>` : '';
}

// The inspector (right): what the part is, then what can be changed on it:
// its options (how the real part is made or mounted, saved with the variant)
// and its simulation (what happens to it: the mug's drink, the USB cable, a
// switch; readouts live), then the actions; the details fold under About.
const CATEGORY_ICON = { boards: 'chip', displays: 'screen', sensors: 'gauge', power: 'battery', switches: 'switch', reference: 'mug', prototyping: 'board' };
let inspector = null; // the simulation block of the inspector, refreshed with the clock
let aboutOpen = false;
function renderInspector(id) {
  inspector = null;
  const inf = projectInfo(id) || genericInfo(id);
  const meta = (comps[id].part && lib.meta(comps[id].part)) || {};
  const icon = CATEGORY_ICON[meta.category] || (id === BOARD_ID ? 'board' : 'chip');
  const actions = [];
  if (comps[id].dragRoot === id) actions.push('<button data-act="rotate" title="Turn it a quarter turn (R)"><svg class="ico"><use href="#i-reset"/></svg><span>Turn 90°</span></button>');
  if (project.parts[id] && id !== BOARD_ID && store.server && mode === 'design') actions.push('<button data-act="duplicate" title="A copy beside it, without its connections (Ctrl+D)"><svg class="ico"><use href="#i-copy"/></svg><span>Duplicate</span></button>');
  if (id === BOARD_ID && mode === 'design' && openId !== BOARD_ID) actions.push('<button data-act="open" title="Alone on screen, to work on its blocks (a double-click)"><svg class="ico"><use href="#i-eye"/></svg><span>Open</span></button>');
  if (project.parts[id] && id !== BOARD_ID && store.server) actions.push('<button data-act="remove-part" title="Take this part out of the project (dryfit.json), with its wires"><svg class="ico"><use href="#i-close"/></svg><span>Remove</span></button>');
  const declared = meta.options || {};
  const eff = optionsOf(id);
  const optsHtml = Object.entries(declared).map(([k, o]) => `
    <label class="part-opt"><span title="${esc(o.help || '')}">${esc(k.charAt(0).toUpperCase() + k.slice(1))}</span>
      <select data-opt="${esc(k)}">${(o.values || []).map((v) => `<option value="${esc(v)}" ${v === (eff[k] ?? o.default) ? 'selected' : ''}>${esc(o.labels?.[v] || v)}</option>`).join('')}</select></label>`).join('');
  const inst = sim.parts[id];
  // the e-paper's picture stays in the live readouts (a canvas is in one place only)
  const simulated = inst && (inst.controls?.length || (inst.readouts?.(sim) || []).some((r) => !r.canvas));
  const rows = inf.rows || [];
  $('info-body').innerHTML = `
    <header class="insp-head">
      <span class="sec-ico parts"><svg class="ico"><use href="#i-${icon}"/></svg></span>
      <div><h2>${inf.title}</h2><p class="sub">${inf.sub}</p></div>
    </header>
    ${groupLine(id)}
    ${optsHtml ? `<section class="insp-sec"><h3 title="How the real part is made or mounted. Saved with the variant; the project's choice is the default.">Options</h3>${optsHtml}</section>` : ''}
    ${simulated ? `<section class="insp-sec"><h3 title="What happens to the part in the simulation">Simulation ${mode === 'design' ? '<small>paused, press Run</small>' : '<small class="live">live</small>'}</h3><div class="insp-sim"></div></section>` : ''}
    ${poseHtml(id)}
    ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    ${inf.tip ? `<p class="hint-line"><svg class="ico"><use href="#i-bulb"/></svg><span>${inf.tip}</span></p>` : ''}
    ${rows.length ? `<details class="insp-about" ${aboutOpen ? 'open' : ''}><summary><span>About this part</span><svg class="ico chev"><use href="#i-chev-down"/></svg></summary>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></details>` : ''}`;
  if (simulated) inspector = mountPart($('info-body').querySelector('.insp-sim'), inst, sim, { canvas: false });
  $('info-body').querySelector('.insp-about')?.addEventListener('toggle', (e) => { aboutOpen = e.target.open; });
  updatePose();
}
// what the project says about a part or a board item (dryfit.json "info")
function projectInfo(id) {
  return project.parts[id]?.info || BOARD_DEF?.items?.[id]?.info || null;
}
// how a wire is made, as the info panel says it
const WIRE_KIND = {
  ribbon: 'Screen ribbon: locking JST on the screen side, female Dupont on the board side.',
  dupont: 'Female-female Dupont wire: plugs onto a 2.54 mm male pin, no soldering.',
  solder: 'Flexible wire soldered at both ends: solid, it does not come loose.',
  usb: 'USB-C cable: powers the charger, which charges the cell.',
  ribbonAngle: 'Screen ribbon: JST on the screen side, female Dupont on the board side on a 90° header (the plugs lie flat).',
  ribbonSolder: 'Screen ribbon: JST on the screen side, wires soldered straight into the board (the lowest, but harder to take apart).',
  dupontAngle: 'Female-female Dupont wire on a 90° header: the plugs lie flat at the edge of the board.',
};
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
  showProperties('wire');
  const w = wires[i];
  const hex = `#${w.color.toString(16).padStart(6, '0')}`;
  const kind = wireRealisation(w);
  let label = w.label || `${w.from.join('.')} → ${w.to ? w.to.join('.') : ''}`;
  if (kind === 'solder') label = label.replace('Dupont F-F', 'Soldered wire');
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${esc(label)}</h2>
    <p class="sub">${WIRE_KIND[kind] || kind}</p>
    <dl><dt>From</dt><dd class="mono">${esc(w.from.join('.'))}</dd><dt>To</dt><dd class="mono">${esc(w.to ? w.to.join('.') : '—')}</dd>
    ${w.curve ? `<dt>Length</dt><dd class="mono">${fr(w.curve.getLength() / 10)} cm</dd>` : ''}</dl>`;
}
function selectUnderside(o) {
  select(null);
  showProperties('wire');
  const nc = BOARD_DEF.netColors[o.userData.net];
  const hex = typeof nc === 'string' ? nc : `#${nc.toString(16).padStart(6, '0')}`;
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${o.userData.underside}</h2>
    <p class="sub">${o.userData.bare
      ? 'Bare tinned wire under the board: short and straight, it crosses no other pad.'
      : 'Thin insulated wire under the board: it can cross the others without a short.'}</p>`;
}
$('info').addEventListener('change', (e) => {
  const k = e.target.closest('#info-body [data-opt]')?.dataset.opt;
  if (!k || !selected) return;
  const id = selected;
  setPartOptions(id, { [k]: e.target.value });
  liveBus.publishConfig();
  updateDesignUi();
  log(`${id}: ${k} = ${e.target.value}.`, '');
});
$('info').addEventListener('click', (e) => {
  const out = e.target.closest('[data-out]')?.dataset.out;
  if (out) {
    if (picked.length === 1) { const g = picked[0]; setGroups(G.moveTo(groups, G.parentOf(groups, g)?.id ?? null, [out])); select(isGroup(g) ? g : out); }
    else select(picked.filter((u) => u !== out));
    return;
  }
  const row = e.target.closest('[data-pick]')?.dataset.pick;
  if (row) { select(row); return; }
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'rotate') rotateSelected();
  if (act === 'remove-part' || act === 'remove') removeThings();
  if (act === 'duplicate') duplicateThings();
  if (act === 'group') groupPicked();
  if (act === 'ungroup') ungroup();
  if (act === 'open') openThing(picked[0]);
  if (act === 'add-to') { const g = picked.find(isGroup); setGroups(G.moveTo(groups, g, picked.filter((u) => u !== g))); select(g); }
  if (act === 'pick-group') select(G.parentOf(groups, selected).id);
  if (act === 'leave') { const id = selected; setGroups(G.moveTo(groups, G.parentOf(groups, G.parentOf(groups, id).id)?.id ?? null, [id])); select(comps[id] && !openIds ? id : null); }
});
$('info').addEventListener('change', (e) => {
  if (e.target.dataset.groupName === undefined || !isGroup(picked[0])) return;
  const name = e.target.value.trim();
  if (name) setGroups(G.rename(groups, picked[0], name)); else e.target.value = nameOf(picked[0]);
  attachGizmo(); // its name, on the handle's bar
});
$('info').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input')) { if (e.target.dataset.pose === undefined) e.target.blur(); }
  if (e.key === 'Escape' && e.target.matches('input')) e.target.blur();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-pick]')) { e.preventDefault(); e.stopPropagation(); select(e.target.dataset.pick); }
});
function rotateSelected() {
  if (!picked.length) return;
  if (!selected) { turnAround(pickedRoots(), new THREE.Vector3(0, 1, 0), Math.PI / 2); return; }
  const root = comps[comps[selected].dragRoot];
  root.group.rotation.y += Math.PI / 2;
  settle([root]);
}

// ---------- toolbar ----------
let camAnim = null;
// the camera turns around its target on the way (no swing near the top view),
// and the free part of the window it is centred on slides along
function goView(v, done = null) {
  const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const s1 = new THREE.Spherical().setFromVector3(v.pos.clone().sub(v.target));
  const turn = Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta));
  camAnim = { t0: performance.now(), s0, s1, turn, q0: controls.target.clone(), shift: { ...shift }, v, done };
  frameView();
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
  if (a === 'undo' || a === 'redo') return;
  const alone = openId && !flipPose && pickedRoots([openId]);
  if (a === 'view3d') goView(alone ? frameOf(alone, VIEW_3D.pos.clone().sub(VIEW_3D.target)) : VIEW_3D);
  if (a === 'top') goView(alone ? frameOf(alone, VIEW_TOP.pos.clone()) : VIEW_TOP);
  if ((a === 'xray' || a === 'flip') && !board) return;
  if (a === 'xray') {
    xray = !xray;
    b.classList.toggle('on', xray);
    board.setXray(xray);
    savePrefs();
    if (xray) log('X-ray: the wiring under the board is drawn over everything. Click a wire to see what it joins.', '');
  }
  if (a === 'flip') {
    flipTarget = flipTarget ? 0 : 1;
    b.classList.toggle('on', !!flipTarget);
    const bp = board.group.position;
    if (flipTarget) {
      if (!flipPose) startUnderside();
      goView({ pos: new THREE.Vector3(bp.x + 10, 190, bp.z + 150), target: new THREE.Vector3(bp.x, 35, bp.z) });
      log('The solder side of the board, on its own: the other parts are hidden, nothing moves in the layout. Seen from below everything is mirrored.', '');
    } else if (flipView) goView(flipView);
  }
  if (a === 'labels') setLabels(!labels);
  if (a === 'wires') setShowWires(!showWires);
  if (a === 'refs') showReference(!showRefs);
  if (a === 'reset') resetLayout();
});

// ---------- help (the ? button, the ? key) ----------
function toggleHelp(open = !$('help').open) {
  if (open && !$('help').open) $('help').showModal();
  if (!open && $('help').open) $('help').close();
}
$('help-btn').addEventListener('click', () => toggleHelp(true));
$('help').addEventListener('click', (e) => { if (e.target === $('help') || e.target.closest('[data-close]')) toggleHelp(false); });
document.addEventListener('click', (e) => { if (e.target.closest('#overview [data-act="help"]')) toggleHelp(true); });

// ---------- a message over the scene, for a few seconds (the toast) ----------
let flashTimer = 0;
function flash(msg, kind = 'warn') {
  const t = $('toast');
  t.textContent = msg;
  t.className = `msg-${kind}`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => t.classList.add('hide'), 6000);
  log(esc(msg), kind);
}

// ---------- the log (bottom right), folded by default ----------
function setLogOpen(open) {
  $('log').classList.toggle('collapsed', !open);
  $('log-head').setAttribute('aria-expanded', String(open));
  savePrefs();
}
$('log-head').addEventListener('click', () => setLogOpen($('log').classList.contains('collapsed')));

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if ($('help').open) return; // the dialog closes itself on Escape
  if (sheet?.key(e)) return;
  const k = e.key.toLowerCase();
  if (e.key === '?') { e.preventDefault(); toggleHelp(true); return; }
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    if (k === 's') { e.preventDefault(); saveNamedConfig(); }
    if (mode === 'design' && 'gda'.includes(k)) {
      e.preventDefault();
      if (k === 'g') { if (e.shiftKey) ungroup(); else groupPicked(); }
      if (k === 'd') duplicateThings();
      if (k === 'a') select([...new Set(Object.values(comps).filter((c) => c.dragRoot === c.id && c.group.visible && !c.reference).map((c) => unitOf(c.id)))]);
    }
    return;
  }
  if (mode === 'design') {
    if (k === 't') setGizmo('translate');
    if (k === 'r') setGizmo('rotate');
    if (k === 's') setGizmo('scale');
    if (k === 'l') toggleSpace();
    if ((e.key === 'Delete' || e.key === 'Backspace') && picked.length) removeThings();
    if (e.key === 'Enter' && isGroup(picked[0]) && picked.length === 1 && !e.target.closest('button, li, summary')) openThing(picked[0]);
  } else if (k === 'r') rotateSelected();
  if (k === 'a' && mode === 'design') setLibraryOpen(!libOpen);
  if (k === 'w') sheet.setOpen(true);
  if (e.key === ' ' && mode !== 'design' && SIM && !e.target.closest('button')) { e.preventDefault(); setSpeed(speed === 0 ? lastSpeed : 0); }
  if (e.key === 'Escape') { if (libOpen && !picked.length) setLibraryOpen(false); else if (picked.length || !openId) select(null); else goUp(); }
});

// Keep the workbench centred in the free space between the side panels (and
// below the top bar); the toolbar and the gizmo bar sit in its middle (--cx).
const shift = { x: 0, y: 0 }, shiftTo = { x: 0, y: 0 }; // the centre of the view, off the middle of the window (px)
let sheet = null; // the wiring sheet (js/sheet.js), once the scene is there
function frameView() {
  camera.aspect = innerWidth / innerHeight;
  const vis = (el) => el && getComputedStyle(el).display !== 'none';
  // the library drawer, while open, takes its share of the left side
  const left = Math.max(...['left', 'library'].map((id) => (vis($(id)) ? $(id).getBoundingClientRect().right : 0)));
  const right = vis($('info')) ? $('info').getBoundingClientRect().left : innerWidth;
  const top = vis($('topbar')) ? $('topbar').getBoundingClientRect().bottom : 0;
  const dx = (left + right) / 2 - innerWidth / 2;
  document.documentElement.style.setProperty('--cx', `${(left + right) / 2}px`);
  shiftTo.x = -dx;
  shiftTo.y = -top / 2;
  if (sheet?.open) { const c = sheet.centre(); shiftTo.x = innerWidth / 2 - c.x; shiftTo.y = innerHeight / 2 - c.y; }
  if (!camAnim) setShift(shiftTo.x, shiftTo.y);
  camera.updateProjectionMatrix();
}
function setShift(x, y) {
  shift.x = x;
  shift.y = y;
  camera.setViewOffset(innerWidth, innerHeight, x, y, innerWidth, innerHeight);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
  frameView();
  sheet?.resize();
});
frameView();

// ---------- live readouts ----------
function updateUi() {
  const d = new Date(sim.t * 1000);
  $('clk-time').textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  $('clk-date').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  panel?.update();
  inspector?.update();
}

// =====================================================================
// Design mode: board size, mounting options, measurements
// =====================================================================

// The underside view: the board alone, lifted and turned solder side up. It is
// only a way to look at it: the rest of the scene is hidden meanwhile, and the
// board comes back to its own pose, whatever that is (tilted, upside down…).
let flipT = 0, flipTarget = 0;
let flipView = null; // the camera to come back to
const SOLDER_UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
function startUnderside() {
  const g = board.group;
  flipPose = { y: g.position.y, r: g.rotation.clone(), q: g.quaternion.clone() };
  flipView = { pos: camera.position.clone(), target: controls.target.clone() };
  tc.detach();
  $('gizmo-bar').classList.remove('show');
  refreshView();
}
function endUnderside() { // at once, back to the layout
  flipT = flipTarget = 0;
  document.querySelector('#toolbar [data-act="flip"]').classList.remove('on');
  if (!flipPose) return;
  board.group.position.y = flipPose.y;
  board.group.rotation.copy(flipPose.r);
  flipPose = null;
  refreshView();
}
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
  renderer.toneMappingExposure = m === 'design' ? 1 : 0.88; // running: the room dims a little, the screens and LEDs stand out
  const run = $('run-btn'), running = m !== 'design';
  run.innerHTML = `<svg class="ico"><use href="#i-${running ? 'stop' : 'play'}"/></svg><span>${running ? 'Stop' : 'Run'}</span>`;
  run.title = running ? 'Stop: the clock stops, back to building'
    : 'Power the bench: the clock and the firmware run, a click on a switch or a button uses it';
  run.setAttribute('aria-pressed', String(running));
  if (m === 'design') {
    speedBeforeDesign = speed || lastSpeed;
    setSpeed(0);
    log('Stopped: back to building. Click a part for its 3D handle, drag the blocks of the board, add volumes.', '');
    window.ink?.refreshCables?.();
  } else {
    if (openId) openThing(null);
    if (!selected) select(null);
    setLibraryOpen(false);
    setSpeed(speedBeforeDesign);
    setShowWires(true);
  }
  attachGizmo();
  updateFootprint();
  updateDesignUi();
  if (selected && comps[selected] && !comps[selected].shape) renderInspector(selected); // its simulation: paused or live
  frameView();
  savePrefs();
}
$('run-btn').addEventListener('click', () => setMode(mode === 'design' ? 'proto' : 'design'));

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
const CONN_NAME = { dupont: 'Dupont plugs', angle: 'right-angle plugs' };
const itemName = (id) => BOARD_DEF.items[id]?.label || BOARD_DEF.items[id]?.name || id;

// the mounting options of the board items, generated from the project:
// a module sits on female headers or is soldered, a header takes straight
// Dupont plugs, a right-angle header or soldered wires
const ITEM_OPTIONS = {
  module: ['mount', [['socket', 'on female headers'], ['solder', 'soldered on']]],
  header: ['conn', [['dupont', 'straight Dupont'], ['angle', '90° header'], ['solder', 'soldered wires']]],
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

// the overview (properties panel, nothing selected): the project and what it holds
function renderOverview() {
  const n = Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape).length;
  const nShapes = Object.values(comps).filter((c) => c.shape).length;
  $('ov-title').textContent = project.name;
  $('ov-sub').textContent = [`${n} part${n === 1 ? '' : 's'}`, `${wires.length} wire${wires.length === 1 ? '' : 's'}`,
    nShapes ? `${nShapes} volume${nShapes === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
}
function updateDesignUi() {
  sheet?.schedule();
  renderOverview();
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
  $('v-cols').textContent = `${l.cols} holes, ${mm(r.w)} mm`;
  $('v-rows').textContent = `${l.rows} holes, ${mm(r.d)} mm`;
  for (const sel of document.querySelectorAll('#item-opts select')) {
    const [opt, values] = ITEM_OPTIONS[BOARD_DEF.items[sel.dataset.item].kind];
    sel.value = l.items[sel.dataset.item]?.[opt] ?? values[0][0];
  }
  $('warnings').innerHTML = r.warnings.length
    ? r.warnings.map((w) => `<li>${w}</li>`).join('')
    : '<li class="ok">Everything fits on the board, nothing overlaps.</li>';
  $('v-under').textContent = `~${fr(r.wireLen / 10, 0)} cm of wire`;

  const show = mode === 'design' && flipT === 0 && inView(comps[BOARD_ID]);
  dimHelper.visible = dimLabel.visible = show;
  if (flipT > 0) { $('v-box').textContent = 'the solder side'; $('v-tallest').textContent = ''; return; }

  board.group.updateMatrixWorld(true);
  dimBox.setFromObject(board.group);
  const hs = boardEndHousings();
  for (const list of hs.values()) list.forEach((h) => dimBox.expandByObject(h));
  const size = dimBox.getSize(new THREE.Vector3());
  // the highest thing on the board: a module, a passive block, or the plugs of a header
  const tops = [['the board', dimBox.isEmpty() ? 0 : topOf(board.group)]];
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) tops.push([itemName(id), topOf(board.modules[id].group)]);
    else if (it.kind === 'passives' && board.blocks[id]) tops.push([itemName(id), topOf(board.blocks[id])]);
  }
  for (const [id, list] of hs) tops.push([`${CONN_NAME[l.items[id]?.conn] || 'plugs'} of ${itemName(id)}`, Math.max(...list.map(topOf))]);
  const tallest = tops.sort((a, b) => b[1] - a[1])[0];
  const dims = `${mm(size.x)} × ${mm(size.z)} × ${mm(dimBox.max.y)} mm`;
  $('v-box').textContent = dims;
  $('v-tallest').textContent = `Tallest: ${tallest[0]}, ${mm(tallest[1])} mm above the mat (with the ${l.standoff?.len ?? PB.BOARD_LIFT} mm standoffs)`;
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
  log(preset.name || 'Layout loaded.', 'ok');
});
renderBoardPanel();

// ---------- gizmo bar ----------
function attachGizmo() {
  if (mode !== 'design' || !picked.length || flipT > 0) { tc.detach(); $('gizmo-bar').classList.remove('show'); return; }
  const root = selected && comps[comps[selected].dragRoot];
  if (root) tc.attach(root.group); else { placePivot(); tc.attach(pivot); }
  $('g-name').textContent = !root ? (picked.length === 1 ? nameOf(picked[0]) : `${picked.length} things`)
    : root.shape ? root.shape.name : (root.labelEl?.textContent || root.id);
  if (tc.mode === 'scale' && !root?.shape) setGizmo('translate');
  $('g-scale').hidden = !root?.shape; // only volumes stretch
  $('gizmo-bar').querySelector('[data-g="level"]').hidden = !root; // one thing at a time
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
    ? 'Part axes: the arrows follow its orientation (L for the world axes)'
    : 'World axes (L for the part axes)';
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
$('gizmo-bar').addEventListener('click', (e) => {
  const g = e.target.closest('button')?.dataset.g;
  const root = gizmoRoot();
  if (!g) return;
  if (['translate', 'rotate', 'scale'].includes(g)) setGizmo(g);
  if (g === 'space') toggleSpace();
  if (g === 'snap') toggleSnap();
  if (g === 'close') { select(null); return; }
  if (g === 'floor') {
    const roots = pickedRoots(), low = boxOf(roots).min.y;
    for (const c of roots) c.group.position.y -= low;
    settle(roots);
  }
  if (!root) return;
  if (g === 'level') {
    root.group.rotation.x = 0;
    root.group.rotation.z = 0;
    settle([root]);
  }
});

// ---------- show / hide (toolbar): the cables, the reference objects ----------
function setShowWires(v) {
  showWires = v;
  document.querySelector('#toolbar [data-act="wires"]').classList.toggle('on', v);
  refreshView();
  savePrefs();
}
function showReference(on) {
  showRefs = on;
  document.querySelector('#toolbar [data-act="refs"]').classList.toggle('on', on);
  refreshView();
  savePrefs();
}

// ---------- volumes ----------
const SHAPES_KEY = skey('shapes-v1');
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
function dropShape(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  disposeTree(c.group);
  delete comps[id];
  unpick(id);
}
function removeShape(id) {
  if (!comps[id]) return;
  dropShape(id);
  if (groups.length) setGroups(groups);
  saveShapes();
}
function newShape(type, extra = {}) {
  const t = controls.target;
  const c = addShape({
    type, color: SHAPE_COLORS[shapeSeq % SHAPE_COLORS.length], opacity: 0.22,
    dims: type === 'cylinder' ? { x: 60, y: 40, z: 60 } : { x: 100, y: 40, z: 60 },
    p: [Math.round(t.x), 0, Math.round(t.z)], ...extra,
  });
  joinOpen(c.id);
  saveShapes();
  select(c.id);
  return c;
}
function boxAroundAll() {
  const b = boxOf(Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape && !c.reference && inView(c))); // of the open group, if one is
  if (b.isEmpty()) { flash('There is no part to put a box around yet.'); return; }
  const m = 3; // clearance on each side
  const size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
  newShape('box', {
    name: 'Box around all', color: 0xffc857, opacity: 0.16,
    dims: { x: Math.ceil(size.x + 2 * m), y: Math.ceil(size.y + m), z: Math.ceil(size.z + 2 * m) },
    p: [center.x, Math.max(0, b.min.y), center.z],
  });
  log(`Box around all: ${dimsText(comps[selected].shape)} (3 mm clearance; cables that stick out are not counted)`, 'ok');
}
$('btn-box').addEventListener('click', () => newShape('box'));
$('btn-cyl').addEventListener('click', () => newShape('cylinder'));
$('btn-around').addEventListener('click', boxAroundAll);

function renderShapeList() {
  const list = Object.values(comps).filter((c) => c.shape);
  $('shape-count').textContent = list.length || '';
  $('shape-list').innerHTML = list.length
    ? list.map((c) => `<li data-id="${c.id}" class="${picked.includes(c.id) ? 'sel' : ''}${openIds && !openIds.has(c.id) ? ' off' : ''}" tabindex="0">
        <i style="background:#${c.shape.color.toString(16).padStart(6, '0')}"></i>
        <span class="nm" title="${esc(c.shape.name)}">${esc(c.shape.name)}</span><span class="dims">${dimsText(c.shape)}</span>
        <button class="del" data-del="${c.id}" title="Delete (Delete)" aria-label="Delete ${esc(c.shape.name)}"><svg class="ico"><use href="#i-close"/></svg></button></li>`).join('')
    : '<li class="empty">No volume yet: add a box to try the shape of the enclosure.</li>';
}
$('shape-list').addEventListener('click', (e) => {
  const del = e.target.closest('[data-del]')?.dataset.del;
  if (del) { removeShape(del); return; }
  pickFromList(e);
});

function shapeEditor(id) {
  const c = comps[id], d = c.shape;
  const cyl = d.type === 'cylinder';
  const num = (key, label) =>
    `<label class="num"><span>${label}</span><input type="number" min="1" max="600" step="1" data-dim="${key}" value="${Math.round(d.dims[key])}"><em>mm</em></label>`;
  $('info-body').innerHTML = `
    <h2><input class="title-input" data-field="name" value="${esc(d.name)}"></h2>
    ${groupLine(id)}
    <p class="sub">A volume to try the shape of the object. Stretch it with the handle (S) or type its sizes.</p>
    <div class="row"><span>Shape</span>
      <select data-field="type">${Object.entries(SHAPE_TYPES).map(([k, v]) => `<option value="${k}" ${k === d.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="nums">${cyl ? num('x', 'Diameter') + num('y', 'Height') : num('x', 'Width (X)') + num('z', 'Depth (Z)') + num('y', 'Height (Y)')}
      <label class="num"><span>Wall (0 = solid)</span><input type="number" min="0" max="20" step="0.5" data-field="wall" value="${d.wall ?? 0}"><em>mm</em></label>
      ${d.type === 'rbox' ? `<label class="num"><span>Edge radius</span><input type="number" min="0" max="100" step="0.5" data-field="radius" value="${d.radius ?? 4}"><em>mm</em></label>` : ''}</div>
    ${d.type === 'extrude' ? `<p class="sub">A side profile (${(d.profile || DESK_PROFILE).length} points) stretched to these sizes. Claude can draw others.</p>` : ''}
    <div class="row"><span>Opacity</span><input type="range" min="0.05" max="0.8" step="0.05" data-field="opacity" value="${d.opacity}"></div>
    <div class="swatches">${SHAPE_COLORS.map((col) => `<button data-color="${col}" aria-label="Colour #${col.toString(16).padStart(6, '0')}" style="background:#${col.toString(16).padStart(6, '0')}" class="${col === d.color ? 'on' : ''}"></button>`).join('')}</div>
    ${poseHtml(id)}
    <div class="actions"><button data-act="duplicate" title="A copy beside it (Ctrl+D)"><svg class="ico"><use href="#i-copy"/></svg><span>Duplicate</span></button><button data-act="remove" title="Delete it (Delete)"><svg class="ico"><use href="#i-close"/></svg><span>Delete</span></button></div>`;
  updatePose();
  renderShapeList();
}
function selectedShape() { return selected && comps[selected]?.shape ? comps[selected] : null; }
$('info').addEventListener('input', (e) => {
  const c = selectedShape();
  if (!c || e.target.dataset.pose) return;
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
});
try {
  for (const def of JSON.parse(localStorage.getItem(SHAPES_KEY) || '[]')) addShape(def);
} catch { /* ignore */ }
try { groups = G.clean(JSON.parse(localStorage.getItem(GROUPS_KEY) || '[]'), (id) => !!comps[id]); } catch { /* ignore */ }
renderShapeList();

// =====================================================================
// Configurations: save / load / export / import, undo / redo
// =====================================================================
const CONFIGS_KEY = skey('configs-v1');
// The variant the scene comes from (top bar): remembered with the scene, shared
// by the live sync. savedVariant is what its file holds, to tell when the scene
// has changes that are not saved.
const VARIANT_KEY = skey('variant');
let currentVariant = localStorage.getItem(VARIANT_KEY) || null;
let savedVariant = null;
const variantEntry = (name) => projectConfigs.find((c) => c.name === name);
async function readSaved(name) {
  const entry = variantEntry(name);
  const cfg = entry ? await store.readVariant(entry.file) : localConfigs().find((c) => c.name === name);
  return cfg ? migrateConfig(cfg) : null;
}
// cfg: what is saved under that name, read from its file when not given
function setVariant(name, cfg = null) {
  currentVariant = name || null;
  savedVariant = cfg && migrateConfig(cfg);
  if (currentVariant) localStorage.setItem(VARIANT_KEY, currentVariant); else localStorage.removeItem(VARIANT_KEY);
  sheet?.schedule();
  updateVariantUi();
  if (currentVariant && !cfg) {
    readSaved(name).then((c) => { if (currentVariant === name) { savedVariant = c; updateVariantUi(); } }, () => {});
  }
}
// every value of a is in b (numbers to 0.01)
function within(a, b) {
  if (typeof a === 'number') return typeof b === 'number' && Math.abs(a - b) < 0.01;
  if (a === null || typeof a !== 'object') return a === b;
  if (!b || typeof b !== 'object' || (Array.isArray(a) && a.length !== b.length)) return false;
  return Object.keys(a).every((k) => within(a[k], b[k]));
}
// is the scene what this saved variant holds?
function isScene(saved) {
  const now = getConfig('');
  const same = (a, b) => within(a, b) && within(b, a);
  if (layout && saved.board && !same(saved.board, now.board)) return false;
  for (const [id, v] of Object.entries(now.parts)) {
    const s = saved.parts?.[id];
    if (s ? !same(s, v) : !within({ x: v.p[0], z: v.p[2] }, comps[id].home)) return false;
  }
  const bare = (l) => (l || []).map(({ id, ...s }) => s);
  return same(bare(saved.shapes), bare(now.shapes)) && same(saved.groups || [], now.groups || []);
}
function updateVariantUi() {
  const edited = !!savedVariant && !isScene(savedVariant);
  $('var-name').textContent = currentVariant || 'New layout';
  $('var-name').classList.toggle('saved', !!currentVariant);
  $('var-btn').classList.toggle('edited', edited);
  $('var-btn').title = !currentVariant ? 'This layout has no name yet: Save keeps it as a variant of the project'
    : edited ? `“${currentVariant}”, with changes that are not saved (pick it again in the list to drop them)`
      : 'Variants: the saved layouts of this project';
}
// A project opens on a real layout: the scene of the last visit under its own
// name, else the project's default variant (dryfit.json), else its first one.
async function settleVariant() {
  if (currentVariant && (variantEntry(currentVariant) || localConfigs().some((c) => c.name === currentVariant))) { setVariant(currentVariant); return; }
  const before = snapshot();
  const all = [];
  for (const e of projectConfigs) try { all.push([e, migrateConfig(await store.readVariant(e.file))]); } catch { /* unreadable: not a candidate */ }
  if (snapshot() !== before) return; // the scene changed meanwhile: leave it
  const same = all.find(([, cfg]) => isScene(cfg));
  if (same) { setVariant(same[0].name, same[1]); renderConfigLists(); return; }
  const def = all.find(([e]) => e.file === `${project.defaultVariant}.json`) || all[0];
  if (!def) { setVariant(null); return; }
  if (hadScene) backupScene(`Unnamed layout (${new Date().toLocaleString('sv-SE').slice(0, 16)})`);
  loadConfig(def[1], def[0].file, def[0].name);
}
function backupScene(name) {
  const list = localConfigs();
  list.unshift(getConfig(name));
  localStorage.setItem(CONFIGS_KEY, JSON.stringify(list.slice(0, 30)));
  renderConfigLists();
  log(`The scene that was open is kept in this browser (variants menu): ${esc(name)}.`, '');
}
// the scene as a variant (see js/project.js); angles in degrees
function getConfig(name = $('cfg-name').value.trim() || currentVariant || 'Unnamed') {
  const parts = {};
  for (const [id, v] of Object.entries(layoutData())) parts[id] = { p: v.p, r: toDeg(v.r), ...(partOptions[id] || {}) };
  return {
    format: VARIANT_FORMAT, version: 1, name, savedAt: new Date().toISOString().slice(0, 10),
    ...(layout ? { board: PB.cloneLayout(layout) } : {}), parts, shapes: shapesData().map((s) => ({ ...s, r: toDeg(s.r) })),
    ...(groups.length ? { groups: structuredClone(groups) } : {}),
  };
}
// load a variant, or an old inkstation config (migrated on the fly)
function applyConfig(input, { fromHistory = false, keepSelection = false } = {}) {
  const cfg = migrateConfig(input);
  const keep = keepSelection ? picked : [];
  hist.restoring = true;
  try {
    select(null);
    endUnderside();
    if (BOARD_ID) layout = cfg.board?.items ? PB.cloneLayout(cfg.board) : defaultLayout();
    const pose = {};
    for (const k of Object.keys(partOptions)) delete partOptions[k];
    for (const [id, v] of Object.entries(cfg.parts || {})) {
      const { p, r, ...opts } = v;
      if (p) pose[id] = { p, r: toRad(r) };
      if (Object.keys(opts).length) partOptions[id] = opts;
    }
    mountBoard();
    for (const c of Object.values(comps)) if (c.shape) dropShape(c.id);
    shapeSeq = 0;
    for (const def of cfg.shapes || []) addShape({ ...structuredClone(def), r: toRad(def.r) });
    applyLayout(pose);
    applyPartOptions();
    saveBoard();
    saveLayout();
    saveShapes();
    setGroups(cfg.groups || []);
    if (!fromHistory && cfg.name) $('cfg-name').value = cfg.name;
    updateDesignUi();
  } finally {
    hist.restoring = false;
  }
  if (keep.length) select(keep);
  if (!fromHistory) recordHistory(true);
}

// ---- the project itself (parts and wires): edited through window.ink ----
// The scene follows the new project: parts gone are removed, new ones are
// added at their home position, every wire is rebuilt, and so is the perfboard
// when its items or its nets changed.
function syncProject(next) {
  const prev = project;
  for (const id of Object.keys(prev.parts)) {
    if (id === BOARD_ID) continue;
    const n = next.parts[id];
    if (!n || n.part !== prev.parts[id].part || JSON.stringify(n.params) !== JSON.stringify(prev.parts[id].params)) removePart(id);
  }
  project = next;
  clearWires();
  if (BOARD_ID) {
    BOARD_DEF = next.parts[BOARD_ID];
    const what = ({ items, nets, netColors }) => JSON.stringify([items, nets, netColors]);
    if (what(BOARD_DEF) !== what(prev.parts[BOARD_ID])) {
      for (const id of Object.keys(prev.parts[BOARD_ID].items)) if (!BOARD_DEF.items[id]) delete layout.items[id];
      endUnderside();
      renderBoardPanel();
      mountBoard();
    }
  }
  for (const [id, def] of Object.entries(next.parts)) if (id !== BOARD_ID && !comps[id]) addPart(id, def);
  for (const [id, def] of Object.entries(next.parts)) {
    const lab = comps[id]?.labelEl;
    if (lab && def.label && def.label !== prev.parts[id]?.label) lab.textContent = def.label;
  }
  addProjectWires();
  applyPartOptions();
  rebuildWiresFor(null);
  updateFootprint();
  updateDesignUi();
  SIM = Object.keys(sim.parts).length > 0 || !!sim.firmware;
  document.body.classList.toggle('nosim', !SIM);
  if (!SIM && mode !== 'design') setMode('design');
  panel?.build();
  putGroups(groups);
}
// fn changes a copy of the project; checked, applied to the scene (after: what
// follows there, in the same step), then saved
// to <project>/dryfit.json through dryfit.py and shared with the other browsers
async function editProject(fn, after = null) {
  flushHistory();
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
  after?.(); // the rest of the same step: where the new parts go, their group
  saveBoard();
  saveLayout();
  recordHistory(true);
  await writeProject();
  return result;
}
// one write at a time, in order: undo can follow an edit at once
let writing = Promise.resolve();
function writeProject() {
  const data = project;
  writing = writing.then(async () => {
    const saved = await store.writeProject(data).then(() => true, (err) => { console.warn(err); return false; });
    liveBus.publish({ project: { dir: PROJECT_DIR, rev: Date.now() } });
    liveBus.publishConfig();
    if (!saved) log(`Cannot write ${esc(inProject('dryfit.json'))}: the change is only in this page.`, 'warn');
  });
  return writing;
}
// connections, pin to pin (js/wiring.js): the cable, the connector on the board
// and the wire under it follow. Pins as 'screen.BUSY', 'esp.GPIO10'.
const connectPins = (a, b) => editProject((pr) => {
  const env = wiringEnv();
  return connect(pr, env, resolvePin(pr, env, a), resolvePin(pr, env, b));
});
const disconnectPin = (a) => editProject((pr) => {
  const env = wiringEnv();
  return disconnect(pr, env, resolvePin(pr, env, a));
});
// another browser changed the project file: load it again. → true if it was
// different; the shared scene is applied next, and both make one step
async function reloadProject(v) {
  if (!v || !store.sameProject(v.dir)) return false;
  const next = await store.readProject();
  if (JSON.stringify(next) === JSON.stringify(project)) return false;
  flushHistory();
  hist.restoring = true;
  try { syncProject(next); } finally { hist.restoring = false; }
  return true;
}

// ---- history: one snapshot after each change; rapid changes (typing a size) are merged ----
// A step holds the scene and the project (parts, wires, nets): adding a part or
// a connection is undone like a move.
function snapshot() {
  const c = getConfig('');
  delete c.savedAt;
  delete c.name;
  // always in the same order: a part that comes back is the last one built
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  c.parts = sorted(c.parts);
  if (c.board?.items) c.board = { ...c.board, items: sorted(c.board.items) };
  return JSON.stringify(c);
}
function recordHistory(now = false) {
  if (hist.restoring || !ready) return;
  clearTimeout(hist.timer);
  hist.timer = 0;
  const push = () => {
    hist.timer = 0;
    const snap = { scene: snapshot(), project: JSON.stringify(project) };
    const last = hist.list[hist.idx];
    if (last && last.scene === snap.scene && last.project === snap.project) return;
    if (last?.project === snap.project) snap.project = last.project; // one copy in memory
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
  if (hist.idx <= 0) { log('Nothing to undo.', ''); return; }
  goToStep(hist.idx - 1);
}
function goToStep(idx) {
  hist.idx = idx;
  const step = hist.list[idx];
  const edited = step.project !== JSON.stringify(project);
  if (edited) {
    hist.restoring = true;
    try { select(null); syncProject(JSON.parse(step.project)); } finally { hist.restoring = false; }
  }
  applyConfig(JSON.parse(step.scene), { fromHistory: true });
  updateHistoryUi();
  if (edited) writeProject(); else liveBus.publishConfig();
}
function redo() {
  flushHistory();
  if (hist.idx >= hist.list.length - 1) return;
  goToStep(hist.idx + 1);
}
function updateHistoryUi() {
  $('cfg-undo').disabled = hist.idx <= 0;
  $('cfg-redo').disabled = hist.idx >= hist.list.length - 1;
  for (const h of ['undo', 'redo']) document.querySelector(`#sheet-bar [data-hist="${h}"]`).disabled = $(`cfg-${h}`).disabled;
  updateVariantUi();
}
$('cfg-undo').addEventListener('click', undo);
$('cfg-redo').addEventListener('click', redo);
$('sheet-bar').addEventListener('click', (e) => { const h = e.target.closest('[data-hist]')?.dataset.hist; if (h) sheet.cancel(); if (h === 'undo') undo(); if (h === 'redo') redo(); });

// ---- named configs kept in this browser ----
function localConfigs() {
  try { return JSON.parse(localStorage.getItem(CONFIGS_KEY) || '[]'); } catch { return []; }
}
async function saveNamedConfig() {
  const name = $('cfg-name').value.trim() || `Layout ${new Date().toLocaleDateString('sv-SE')}`;
  $('cfg-name').value = name;
  if (store.server) {
    try {
      const file = await store.writeVariant(getConfig(name));
      await loadVariantList();
      setVariant(name, getConfig(name));
      renderConfigLists();
      liveBus.publishConfig();
      log(`Variant “${name}” saved: ${inProject(`variants/${file}`)}.`, 'ok');
      return;
    } catch (err) {
      log(`The server could not write it (${err.message}): the variant is kept in this browser.`, 'warn');
    }
  }
  const list = localConfigs().filter((c) => c.name !== name);
  list.unshift(getConfig(name));
  localStorage.setItem(CONFIGS_KEY, JSON.stringify(list));
  setVariant(name, getConfig(name));
  renderConfigLists();
  log(`Variant “${name}” kept in this browser. “Download .json” keeps a file of it.`, 'ok');
}
$('cfg-save').addEventListener('click', () => {
  // nothing named yet: ask for a name first, in the variants menu
  if (!currentVariant && !$('cfg-name').value.trim()) { toggleVariantMenu(true); $('cfg-name').focus(); return; }
  saveNamedConfig();
});
$('cfg-save2').addEventListener('click', () => { saveNamedConfig(); toggleVariantMenu(false); });
$('cfg-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveNamedConfig(); toggleVariantMenu(false); } });
// the variants menu (top bar): the layouts of the project, the browser backups, files
function toggleVariantMenu(open = $('var-menu').hidden) {
  $('var-menu').hidden = !open;
  $('var-btn').setAttribute('aria-expanded', String(open));
  if (open) {
    const r = $('var-btn').getBoundingClientRect();
    $('var-menu').style.left = `${Math.max(8, r.left)}px`;
  }
}
$('var-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleProjectMenu(false); toggleVariantMenu(); });
addEventListener('click', (e) => { if (!e.target.closest('#var-menu, #var-btn, #cfg-save')) toggleVariantMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleVariantMenu(false); });
function loadConfig(cfg, from, name = cfg.name) {
  try {
    applyConfig(cfg);
    setVariant(name, cfg);
    liveBus.publishConfig();
    toggleVariantMenu(false);
    renderConfigLists();
    log(`Variant “${cfg.name || 'unnamed'}” loaded (${from}). Ctrl+Z goes back.`, 'ok');
  } catch (err) {
    log(`Cannot load this variant: ${err.message}.`, 'warn');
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
function renderConfigLists() {
  const loc = localConfigs();
  updateVariantUi();
  if (currentVariant && document.activeElement !== $('cfg-name')) $('cfg-name').value = currentVariant;
  const cur = (n) => (n === currentVariant ? ' class="current" aria-current="true"' : '');
  $('cfg-project').innerHTML = projectConfigs.length
    ? projectConfigs.map((c, i) => `<li data-project="${i}"${cur(c.name)} title="Load ${esc(c.file)}"><span>${esc(c.name)}</span></li>`).join('')
    : `<li class="empty">${store.server ? 'No variant yet: name this layout above and save it.' : 'No variant in this project.'}</li>`;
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
    loadConfig(await store.readVariant(entry.file), entry.file, entry.name);
  } catch { log(`Cannot read ${inProject(`variants/${entry.file}`)}.`, 'warn'); }
});
async function loadVariantList() { try { projectConfigs = await store.listVariants(); } catch { /* none */ } }
await loadVariantList();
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
  if (open) $('prj-menu').style.left = `${Math.max(8, $('prj-btn').getBoundingClientRect().left)}px`;
}
$('prj-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleVariantMenu(false); toggleProjectMenu(); });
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

// ---- the parts library: a drawer beside the left panel (Add a part, or A), while building ----
let libView = null;
let libOpen = false;
function setLibraryOpen(open) {
  if (open && mode !== 'design') return;
  libOpen = open;
  $('library').hidden = !open;
  $('lib-btn').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('lib-open', open);
  if (!open) closePartSheet();
  frameView();
  if (open && !libView) {
    libView = libraryView($('lib-grid'), lib, { pxPerMm: 2, onOpen: (id) => openPartSheet(lib, id, sheetOptions(id)) });
    for (const b of $('lib-grid').querySelectorAll('.lib-part')) {
      b.draggable = true;
      // a part that cannot be added says so on its card, before anyone tries
      const blocked = sheetOptions(b.dataset.id).addBlocked;
      if (blocked) {
        b.classList.add('blocked');
        b.title = blocked;
        b.querySelector('.lib-name').insertAdjacentHTML('afterend', `<span class="lib-badge">${BOARD_ID ? 'Already in' : 'Not yet'}</span>`);
      }
    }
  }
  savePrefs();
}
$('lib-btn').addEventListener('click', () => { setLibraryOpen(!libOpen); if (libOpen) $('lib-search').focus(); });
$('lib-close').addEventListener('click', () => setLibraryOpen(false));

// ---- the parts tree (Project tab): every part, the board items under the board ----
function partLabel(id) {
  const c = comps[id];
  return c?.labelEl?.textContent || project.parts[id]?.label || BOARD_DEF?.items?.[id]?.label || BOARD_DEF?.items?.[id]?.name || id;
}
function renderPartList() {
  if (!$('part-list')) return;
  const roots = Object.keys(comps).filter((id) => comps[id].dragRoot === id && !comps[id].shape);
  // a board item: a module mounted on the board is a part of its own (selected as
  // such); a header, passives or pads select the board. Item ids may be part ids
  // too (the screen's connector is 'screen'), so items carry data-item.
  const off = (id) => (openIds && !leavesOf(id).every((x) => openIds.has(x)) ? ' off' : '');
  const row = (id, depth = 0, item = false) => {
    const it = item && BOARD_DEF.items[id];
    const c = item ? (comps[id]?.dragRoot === BOARD_ID ? comps[id] : null) : comps[id];
    const label = it ? it.label || it.name || id : partLabel(id);
    const meta = (c?.part && lib.meta(c.part)) || (it?.part && lib.meta(it.part)) || null;
    const sub = meta?.name && meta.name !== label ? meta.name : (it ? it.kind || '' : '');
    const target = c ? id : BOARD_ID;
    return `<li data-id="${esc(target)}" tabindex="0" style="--d:${depth}" class="${depth ? 'child' : ''}${c && picked.includes(id) ? ' sel' : ''}${off(target)}">
      <span>${esc(label)}</span><span class="muted">${esc(sub)}</span></li>`;
  };
  const html = [], done = new Set();
  const add = (id, depth) => {
    done.add(id);
    const g = !comps[id] && G.find(groups, id);
    if (g) {
      const shut = folded.has(id), n = leavesOf(id).length;
      html.push(`<li data-id="${esc(id)}" tabindex="0" style="--d:${depth}" class="group${depth ? ' child' : ''}${picked.includes(id) ? ' sel' : ''}${off(id)}">
        <svg class="ico"><use href="#i-group"/></svg><span>${esc(g.name)}</span><span class="muted">${n} thing${n > 1 ? 's' : ''}</span>
        <button class="fold${shut ? '' : ' open'}" data-fold="${esc(id)}" title="${shut ? 'Show' : 'Hide'} what is in it" aria-expanded="${!shut}"><svg class="ico"><use href="#i-chev-down"/></svg></button></li>`);
      if (!shut) for (const m of g.members) if (comps[m] || isGroup(m)) add(m, depth + 1);
      return;
    }
    const s = comps[id].shape;
    if (s) {
      html.push(`<li data-id="${esc(id)}" tabindex="0" style="--d:${depth}" class="child${picked.includes(id) ? ' sel' : ''}${off(id)}">
        <i style="background:#${s.color.toString(16).padStart(6, '0')}"></i><span>${esc(s.name)}</span><span class="muted">volume</span></li>`);
      return;
    }
    html.push(row(id, depth));
    if (id === BOARD_ID) for (const it of Object.keys(BOARD_DEF.items || {})) html.push(row(it, depth + 1, true));
  };
  for (const id of [...roots, ...groups.map((g) => g.id)]) { const u = G.topOf(groups, id); if (!done.has(u)) add(u, 0); }
  $('part-list').innerHTML = html.join('') || '<li class="empty">No part yet: Add a part, below.</li>';
  $('parts-count').textContent = roots.length || '';
}
const folded = new Set(); // the groups whose members are hidden in the list
// a click in a list picks the thing itself, even inside a group
function pickFromList(e) {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  const fold = e.target.closest('[data-fold]')?.dataset.fold;
  if (fold) { if (!folded.delete(fold)) folded.add(fold); renderPartList(); return; }
  if (e.target.closest('button')) return;
  const id = li.dataset.id;
  if (!comps[id] && !isGroup(id)) return;
  if (openIds && !leavesOf(id).every((x) => openIds.has(x))) openThing(null); // it is outside
  if (adds(e)) toggle(id);
  else if (e.detail === 2 && mode === 'design' && (isGroup(id) || id === BOARD_ID)) openThing(id); // the list is drawn again at each click: no dblclick here
  else select(id);
}
$('part-list').addEventListener('click', pickFromList);
for (const el of [$('part-list'), $('shape-list')]) {
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-id]')) { e.preventDefault(); e.target.click(); }
  });
}
renderPartList();
function sheetOptions(partId) {
  const m = lib.meta(partId);
  return {
    onAdd: addFromLibrary,
    addBlocked: m.category !== 'prototyping' ? (!store.server ? 'Read-only: start dryfit with python dryfit.py to change the project.' : null)
      : BOARD_ID ? 'This project already has its perfboard, and a project has one at most. Select it on the mat to change its size and how its parts are mounted.'
      : 'A perfboard cannot be dropped in yet: its modules, headers and nets are written in dryfit.json. Ask your AI agent to set one up (docs/agent.md).',
  };
}
// a free spot on the mat: the first one, from the front left, whose footprint
// does not overlap a part already there
function freeSpot(partId) {
  const probe = lib.build(partId);
  const size = new THREE.Box3().setFromObject(probe.group).getSize(new THREE.Vector3());
  const taken = Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape && (c.group.visible || c.group.userData.viewOff))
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
  while (taken(id)) id = `${base}-${n++}`;
  try {
    await window.ink.add(id, partId, { p: at || freeSpot(partId), label: m.name });
    select(id);
    log(`${m.name} added as “${id}”. Drag it into place; it is saved in dryfit.json.`, 'ok');
  } catch (err) {
    log(`Cannot add ${m.name}: ${err.message}.`, 'warn');
  }
}
// drag a part from the drawer and drop it on the scene: it lands where it is dropped
const DND_TYPE = 'application/x-dryfit-part';
$('lib-grid').addEventListener('dragstart', (e) => {
  const b = e.target.closest('.lib-part');
  if (!b) return;
  const blocked = sheetOptions(b.dataset.id).addBlocked;
  if (blocked) { e.preventDefault(); flash(blocked); return; }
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
  return [THREE.MathUtils.clamp(p.x, -DESK_X, DESK_X), 0, THREE.MathUtils.clamp(p.z, -DESK_Z, DESK_Z)].map((v) => Math.round(v));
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
  if (blocked) { flash(blocked); return; }
  const at = dropPoint(e);
  if (at) addFromLibrary(partId, at);
});
$('lib-search').addEventListener('input', (e) => libView?.filter(e.target.value));
for (const b of document.querySelectorAll('[data-open-sheet]')) b.addEventListener('click', () => sheet.setOpen(true));
$('prj-recent').addEventListener('click', (e) => { const p = e.target.closest('[data-path]')?.dataset.path; if (p) goToProject(p); });

// =====================================================================
// Main loop
// =====================================================================
const clock = new THREE.Clock();
// the simulation, once per frame
const _wp = new THREE.Vector3();
function simFrame(now, dt) {
  for (const id of Object.keys(sim.parts)) {
    const c = comps[id];
    if (!c) continue;
    c.group.getWorldPosition(_wp);
    sim.positions[id] = [_wp.x, _wp.z];
  }
  sim.step(dt * speed);
  sim.frame(now);

  // sparks: speed grows with the current, direction flips while charging
  const rail = sim.supplied ? sim.load() : 0;
  const charge = sim.chargeI;
  const lit = new Set();
  for (const w of wires) {
    const kind = flowOf(w);
    if (!kind || !w.curve) continue;
    const sparks = sparksOf(w);
    const I = kind === 'battery' ? rail - charge : rail;
    const mag = Math.abs(I);
    const v = mag < 0.01 ? 0 : THREE.MathUtils.clamp(Math.log10(1 + mag) * 0.22, 0.03, 0.75);
    const dir = I >= 0 ? 1 : -1;
    for (const s of sparks) {
      s.visible = showWires && wireInView(w) && mag > 0.01;
      if (s.visible) lit.add(s);
      if (!s.visible) continue;
      s.userData.u = (s.userData.u + dir * v * dt + 1) % 1;
      w.curve.getPointAt(s.userData.u, s.position);
    }
  }
  for (const sparks of sparksByWire.values()) for (const s of sparks) if (!lit.has(s)) s.visible = false;
  sparkMat.opacity = 0.35 + Math.min(0.65, Math.log10(1 + rail + charge) * 0.3);
  // a USB cable shows while its charger is plugged in
  for (const w of wires) if (w.kind === 'usb') w.mesh.visible = usbPlug.visible = !!sim.parts[w.from[0]]?.usb && showWires && wireInView(w);
}

function frame(now) {
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;

  if (SIM) simFrame(now, dt);
  if (deskClock.group.visible) deskClock.update(SIM ? new Date(sim.t * 1000) : new Date(), SIM ? mode !== 'design' && speed > 0 : true);

  if (flipT !== flipTarget) {
    flipT = flipTarget > flipT ? Math.min(flipTarget, flipT + dt / 0.9) : Math.max(flipTarget, flipT - dt / 0.9);
    const e = flipT < 0.5 ? 4 * flipT ** 3 : 1 - Math.pow(-2 * flipT + 2, 3) / 2;
    board.group.quaternion.slerpQuaternions(flipPose.q, SOLDER_UP, e);
    board.group.position.y = flipPose.y + (PB.BOARD_LIFT + 40 - flipPose.y) * e;
    if (flipT === 0) { endUnderside(); attachGizmo(); }
    updateFootprint();
    updateDesignUi();
  }
  for (const c of Object.values(comps)) if (c.update && !c.shape) c.update(dt, time); // animated parts (the mug's steam)

  const arrived = camAnim && now - camAnim.t0 >= 900 ? camAnim : null;
  if (camAnim) {
    const f = Math.min(1, (now - camAnim.t0) / 900);
    const e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
    const { s0, s1, turn, q0, v, done } = camAnim, mix = THREE.MathUtils.lerp;
    controls.target.lerpVectors(q0, v.target, e);
    camera.position.setFromSphericalCoords(mix(s0.radius, s1.radius, e), mix(s0.phi, s1.phi, e), s0.theta + turn * e).add(controls.target);
    setShift(mix(camAnim.shift.x, shiftTo.x, e), mix(camAnim.shift.y, shiftTo.y, e));
    if (f >= 1) { camera.position.copy(v.pos); camAnim = null; }
  }
  controls.update();
  if (arrived) { arrived.done?.(); savePrefs(); }
  if (SIM) updateUi(now);
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}

if (firmwareFactory) {
  try { sim.setFirmware(firmwareFactory(sim)); } catch (err) { console.warn(err); log(`The firmware stub does not start: ${esc(err.message)}`, 'warn'); }
}
sheet = wiringSheet({
  $, scene, camera, boardId: BOARD_ID, anisotropy: renderer.capabilities.getMaxAnisotropy(),
  project: () => project, env: wiringEnv, variant: () => currentVariant,
  boardText: () => (layout ? `${BOARD_DEF.label || 'Perfboard'}, ${layout.cols} × ${layout.rows} holes` : ''),
  cables() { if (!window.ink) return []; window.ink.route(); return window.ink.cables({ detail: true }); }, // new cables find their way first
  edit: (fn) => editProject((pr) => fn(pr, wiringEnv())),
  flash, log: (t) => log(`${esc(t)}.`, 'ok'),
  target: () => controls.target,
  beforeOpen() { // the desk as it is: no underside view, no drawer, nothing selected
    if (flipPose) { const v = flipView; endUnderside(); if (v) { camera.position.copy(v.pos); controls.target.copy(v.target); } }
    if (openId) openThing(null, { fly: false });
    setLibraryOpen(false);
    select(null);
    if (!$('toast').className.startsWith('msg-')) $('toast').classList.add('hide');
  },
  fly(v, done) { controls.enabled = !sheet.open; goView(v, done); },
  jump(v) { camAnim = null; camera.position.copy(v.pos); controls.target.copy(v.target); controls.update(); frameView(); },
});
const simLabel = (id) => project.parts[id]?.label ?? BOARD_DEF?.items?.[id]?.label ?? (comps[id]?.part && lib.meta(comps[id].part).name) ?? id;
panel = simPanel($('sim-panel'), sim, { labelOf: simLabel });
updateDesignUi();

function savePrefs() {
  if (!prefsReady) return;
  const open = {};
  document.querySelectorAll('#left details[data-sec]').forEach((d) => { open[d.dataset.sec] = d.open; });
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    mode, wires: showWires, mug: showRefs, labels, xray, log: !$('log').classList.contains('collapsed'),
    lib: libOpen,
    speed: mode === 'design' ? speedBeforeDesign : speed, open,
    camera: ((c) => ({ pos: c.pos.toArray(), target: c.target.toArray() }))(sheet?.back || openBack || { pos: camera.position, target: controls.target }),
  }));
}
(function restorePrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); } catch { /* ignore */ }
  if (p) {
    if (p.open) document.querySelectorAll('#left details[data-sec]').forEach((d) => { if (d.dataset.sec in p.open) d.open = p.open[d.dataset.sec]; });
    if (p.mode === 'proto' && SIM) setMode('proto');
    if (p.speed !== undefined) { if (mode === 'design') { speedBeforeDesign = lastSpeed = p.speed || 60; $('speed').value = lastSpeed; } else setSpeed(p.speed); }
    if (p.lib || p.tab === 'library') setLibraryOpen(true);
    if (p.wires !== undefined) setShowWires(p.wires);
    if (p.mug !== undefined) showReference(p.mug);
    if (p.log !== undefined) setLogOpen(p.log);
    if (p.labels !== undefined) setLabels(p.labels);
    if (p.xray && board) { xray = true; document.querySelector('#toolbar [data-act="xray"]').classList.add('on'); board.setXray(true); }
    if (p.camera) { camAnim = null; camera.position.fromArray(p.camera.pos); controls.target.fromArray(p.camera.target); controls.update(); }
  }
  prefsReady = true;
})();
$('left').addEventListener('toggle', (e) => { if (e.target.tagName === 'DETAILS') savePrefs(); }, true);
controls.addEventListener('end', savePrefs);
requestAnimationFrame(frame);
setTimeout(() => $('toast').classList.add('hide'), 9000);
window.__sim = { sim, comps, wires };
window.ink = installAgent({
  scene, camera, controls, comps, $, live: liveBus, renderer, wireMeshes: () => wires.map((w) => w.mesh),
  wires, lib, sim, getProject: () => project, editProject, connectPins, disconnectPin,
  sheet: (what, theme) => (what === 'svg' ? sheet.svg(theme ? { theme } : {}) : sheet.setOpen(!!what)), disconnectPart: (pr, id) => disconnectPart(pr, wiringEnv(), id), getNetlist: () => netlist(project, wiringEnv()), boardId: BOARD_ID, projectDir: PROJECT_DIR, store, setPartOptions, getLayout: () => layout, changeLayout, setWireGuard, boardReport: () => board?.report,
  getConfig, applyConfig, addShape, removeShape, saveShapes, saveLayout, rebuildWiresFor, updateFootprint, updateDesignUi,
  select, isGroup, leavesOf, makeGroup, ungroup, openThing, joinOpen, turnAround, settle, removeThings, duplicateThings, getGroups: () => groups, getPicked: () => picked, taken,
  setMode, setShowWires, log, undo, redo, setLabels, frameView, refsShown: () => showRefs,
  setCamera(pos, target) { camAnim = null; camera.position.copy(pos); controls.target.copy(target); controls.update(); savePrefs(); },
});
window.ink.live = installLive({
  $, bus: liveBus, ink: window.ink, getConfig, log, projectDir: PROJECT_DIR, reloadProject,
  // scenes published before projects were named match no project
  sameProject: (dir) => store.sameProject(dir),
  isBusy: () => !!drag || tc.dragging,
  getVariant: () => currentVariant,
  onReady: settleVariant, // once the shared scene is there, or there is no server
  applyRemoteConfig({ variant, ...cfg }) {
    hadScene = true;
    applyConfig(cfg, { fromHistory: true, keepSelection: true });
    if (variant && variant !== currentVariant) {
      currentVariant = variant;
      loadVariantList().then(() => { setVariant(variant); renderConfigLists(); });
    }
    recordHistory(true);
  },
  backupLocal: backupScene,
  setCamera(pos, target) {
    if (!sheet.open) goView({ pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) });
  },
}); // handy for poking around in the console
sheet.refresh();
window.ink.refreshCables?.(); // the Wiring list, now that the agent API exists
