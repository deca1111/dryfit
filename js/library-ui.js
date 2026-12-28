// The parts library on screen, shared by the home screen and the workspace:
// a grid of thumbnails at true relative scale, grouped by category, and the
// sheet of one part (3D view you can turn, size, pins, references).
//
//   const view = libraryView(element, lib, { pxPerMm: 3, save, onOpen: (id) => … });
//   view.filter('sensor', (id) => true) · await view.redraw()   (draws every thumbnail again)
//   view.rebuild()   the list of parts has changed
//   openPartSheet(lib, id, { onAdd: (id) => …, addLabel, addBlocked })
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { thumbnail, renderThumb, partSize, THUMB_PX_PER_MM } from './thumbs.js';
import { tr } from './i18n.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CATEGORIES = {
  boards: tr('Boards'), displays: tr('Displays'), sensors: tr('Sensors'), power: tr('Power'), switches: tr('Switches'),
  prototyping: tr('Prototyping'), components: tr('Components (they go on a perfboard)'), reference: tr('Size references'), own: tr('Stand-ins of this project'),
};
const ORDER = ['own', ...Object.keys(CATEGORIES).filter((c) => c !== 'own')];
const categoryName = (c) => CATEGORIES[c] || c.charAt(0).toUpperCase() + c.slice(1);
// width × depth × height, as you would measure it on the mat
export const sizeText = (mm) => `${fmt(mm[0])} × ${fmt(mm[2])} × ${fmt(mm[1])} mm`;
const fmt = (v) => (Math.round(v * 10) / 10).toString();

export function libraryView(root, lib, { pxPerMm = 3, save, onOpen } = {}) {
  const thumbs = {};
  let ids = [], ready = null;
  root.classList.add('lib-view');
  function build() {
    ids = [...lib.ids].sort((a, b) => {
      const ca = ORDER.indexOf(lib.meta(a).category), cb = ORDER.indexOf(lib.meta(b).category);
      return (ca < 0 ? 99 : ca) - (cb < 0 ? 99 : cb) || lib.meta(a).name.localeCompare(lib.meta(b).name);
    });
    const groups = [];
    for (const id of ids) {
      const c = lib.meta(id).category;
      if (!groups.length || groups.at(-1).c !== c) groups.push({ c, ids: [] });
      groups.at(-1).ids.push(id);
    }
    root.innerHTML = groups.map((g) => `
      <section class="lib-group" data-cat="${esc(g.c)}">
        <h3>${esc(categoryName(g.c))}</h3>
        <div class="lib-parts">${g.ids.map((id) => `
          <button class="lib-part" data-id="${esc(id)}" title="${esc(lib.meta(id).description || lib.meta(id).name)}">
            <span class="lib-img"></span>
            <span class="lib-name">${esc(lib.meta(id).name)}</span>
            <span class="lib-size"></span>
          </button>`).join('')}
        </div>
      </section>`).join('') + `<p class="lib-none" hidden>${tr('No part matches.')}</p>`;
    ready = Promise.all(ids.map(async (id) => {
      try { show(id, await thumbnail(lib, id, { save })); } catch (err) { console.warn(`thumbnail ${id}`, err); }
    }));
  }
  const el = (id) => root.querySelector(`.lib-part[data-id="${CSS.escape(id)}"]`);
  function show(id, t) {
    thumbs[id] = t;
    const b = el(id);
    if (!b) return; // gone meanwhile
    const scale = pxPerMm / THUMB_PX_PER_MM;
    b.querySelector('.lib-img').innerHTML = `<img src="${t.url}" alt="" width="${Math.round(t.w * scale)}" height="${Math.round(t.h * scale)}">`;
    b.querySelector('.lib-size').textContent = sizeText(t.mm);
  }
  root.addEventListener('click', (e) => {
    const id = e.target.closest('.lib-part')?.dataset.id;
    if (id && onOpen) onOpen(id);
  });
  build();
  return {
    get ready() { return ready; },
    rebuild: build,
    filter(text, keep = null) { // keep: only these parts
      const q = text.trim().toLowerCase();
      let any = false;
      for (const b of root.querySelectorAll('.lib-part')) {
        const m = lib.meta(b.dataset.id);
        const hay = [m.name, m.english, m.id, m.category, m.description, ...(m.tags || []), ...Object.keys(m.pins || {})].join(' ').toLowerCase();
        b.hidden = (!!q && !hay.includes(q)) || (!!keep && !keep(m.id || b.dataset.id));
        any ||= !b.hidden;
      }
      for (const s of root.querySelectorAll('.lib-group')) s.hidden = ![...s.querySelectorAll('.lib-part')].some((b) => !b.hidden);
      root.querySelector('.lib-none').hidden = any;
    },
    // draw every picture again (after a model changed) and save it when possible
    async redraw() {
      for (const id of ids) {
        const t = renderThumb(lib, id);
        if (save) await save(id, t.url);
        show(id, t);
      }
    },
  };
}

// ---------------------------------------------------------------- part sheet
let sheet = null;
function closeSheet() {
  if (!sheet) return;
  sheet.stop();
  sheet.el.remove();
  sheet = null;
}

// more: [{ icon, label, title, run }], other things to do with it
export function openPartSheet(lib, id, { onAdd, addLabel = tr('Add to the scene'), addBlocked, more = [] } = {}) {
  closeSheet();
  const m = lib.meta(id);
  const mm = partSize(lib, id);
  const pins = Object.entries(m.pins || {});
  const refs = (m.references || []).map((r) => (/^https?:/.test(r)
    ? `<li><a href="${esc(r)}" target="_blank" rel="noopener">${esc(r.replace(/^https?:\/\//, ''))}</a></li>`
    : `<li><a href="parts/${esc(id)}/${esc(r)}" target="_blank">${esc(r)}</a></li>`)).join('');
  const el = document.createElement('aside');
  el.className = 'panel part-sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', m.name);
  el.innerHTML = `
    <header><h2>${esc(m.name)}</h2><button class="icon close" title="${tr('Close (Esc)')}" aria-label="${tr('Close')}"><svg class="ico" viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button></header>
    <div class="sheet-view"></div>
    <p class="sheet-hint muted">${tr('Drag to turn it, scroll to zoom.')}</p>
    ${more.length ? `<div class="actions sheet-more">${more.map((a, k) => `<button data-more="${k}" title="${esc(a.title || '')}"><svg class="ico"><use href="#i-${a.icon}"/></svg><span>${esc(a.label)}</span></button>`).join('')}</div>` : ''}
    ${m.description ? `<p>${esc(m.description)}</p>` : ''}
    <dl class="sheet-facts">
      <dt>${tr('Size')}</dt><dd class="mono">${sizeText(mm)}</dd>
      <dt>${tr('Category')}</dt><dd>${esc(categoryName(m.category))}</dd>
      <dt>${tr('Library id')}</dt><dd class="mono">${esc(id)}</dd>
      ${m.license ? `<dt>${tr('License')}</dt><dd>${esc(m.license)}</dd>` : ''}
    </dl>
    ${Object.keys(m.options || {}).length ? `<h3>${tr('Options')}</h3><dl class="sheet-facts">${Object.entries(m.options).map(([k, o]) => `<dt>${esc(tr(k.charAt(0).toUpperCase() + k.slice(1)))}</dt><dd>${(o.values || []).map((v) => esc(tr(o.labels?.[v] || v))).join('<br>')}</dd>`).join('')}</dl>` : ''}
    ${pins.length ? `<h3>${tr('Pins')}</h3><table class="sheet-pins"><tbody>${pins.map(([p, v]) => `<tr><td class="mono">${esc(p)}</td><td>${esc(tr((v.role || '').replace(/-/g, ' ')))}</td></tr>`).join('')}</tbody></table>` : ''}
    ${m.tags?.length ? `<p class="sheet-tags">${m.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
    ${refs ? `<h3>${tr('References')}</h3><ul class="sheet-refs">${refs}</ul>` : ''}
    ${onAdd ? `<div class="sheet-actions">${addBlocked ? `<p class="sheet-blocked"><svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".5" fill="currentColor"/></svg><span>${esc(addBlocked)}</span></p>` : ''}<button class="primary add" ${addBlocked ? 'disabled' : ''}>${esc(addBlocked ? tr('Cannot be added from here') : addLabel)}</button></div>` : ''}`;
  document.body.appendChild(el);

  // the 3D view
  const view = el.querySelector('.sheet-view');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x30343a, 0.7));
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
  sun.position.set(-0.6, 1.4, 0.9);
  scene.add(sun);
  const { group } = lib.build(id, m.category === 'prototyping' ? { layout: { cols: 18, rows: 12, items: {} }, items: {}, nets: [] } : {});
  scene.add(group);
  const box = new THREE.Box3().setFromObject(group);
  const centre = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
  const camera = new THREE.PerspectiveCamera(30, 1, radius / 20, radius * 40);
  camera.position.copy(centre).add(new THREE.Vector3(0.9, 1.1, 1.5).normalize().multiplyScalar(radius * 3.4));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(centre);
  controls.enableDamping = true;
  controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotateSpeed = 1.2;
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  let raf = 0;
  const size = () => {
    const w = view.clientWidth, h = view.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size);
  ro.observe(view);
  const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
  loop();
  const onKey = (e) => { if (e.key === 'Escape') closeSheet(); };
  addEventListener('keydown', onKey);
  sheet = {
    el,
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener('keydown', onKey);
      controls.dispose();
      group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      pmrem.dispose();
      renderer.dispose();
    },
  };
  el.querySelector('.close').addEventListener('click', closeSheet);
  el.querySelector('.add')?.addEventListener('click', () => { onAdd(id); closeSheet(); });
  el.querySelector('.sheet-more')?.addEventListener('click', (e) => { const b = e.target.closest('[data-more]'); if (b) { closeSheet(); more[b.dataset.more].run(); } });
  el.querySelector('.close').focus();
}
export { closeSheet as closePartSheet };
