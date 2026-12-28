// "My part is not here": the dialog that makes a stand-in (js/standin-plan.js),
// with its picture drawn as one types.
//
//   await standinDialog({ def, name, claude, listen }) → { def } | { claude: text } | null
//      def: a stand-in to change; name: what was searched for; claude: true
//      offers to ask Claude for the real model instead; listen(sound) plays one
import { checkStandin, PITCH } from './standin-plan.js';
import { buildStandin } from './standin.js';
import { renderGroup, THUMB_PX_PER_MM } from './thumbs.js';
import { KINDS } from './sounds.js';
import { esc } from './library-ui.js';
import { tr, listText } from './i18n.js';

export function standinDialog({ def = null, name = '', claude = false, listen = () => {} } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog'), [w, d, h] = def?.size || ['', '', ''], kind = def?.sound?.kind || def?.sound || '';
    dlg.className = 'panel project-dialog standin';
    const num = (k, label, v, hint) => `<label class="num"><span>${label}</span><input name="${k}" type="number" min="0.1" max="400" step="0.1" value="${v}" placeholder="${hint}" required><em>mm</em></label>`;
    dlg.innerHTML = `<form method="dialog">
        <h2>${def ? tr('Change this stand-in') : tr('A part that is not in the library')}</h2>
        <p class="muted lead">${tr('Measure it, and dryfit makes a block of that size with its pins: enough to connect it, route its cables and see whether it fits.')}</p>
        <div class="standin-cols"><div>
          <label>${tr('Name')}<input name="name" class="text" spellcheck="false" required value="${esc(def?.name || name)}" placeholder="${tr('MPU6050 accelerometer')}"></label>
          <div class="nums three">${num('w', tr('Width'), w, 21)}${num('d', tr('Depth'), d, 16)}${num('h', tr('Height'), h, 3.5)}</div>
          <label>${tr('Pins along the front, left to right')}<input name="pins" class="text" spellcheck="false" autocomplete="off" value="${esc((def?.pins || []).join(' '))}" placeholder="${tr('VCC GND SCL SDA')}"></label>
          <label>${tr('Pins along the back, if it has two rows')}<input name="pins2" class="text" spellcheck="false" autocomplete="off" value="${esc((def?.pins2 || []).join(' '))}"></label>
          <label class="check"><input type="checkbox" name="grid" ${def && !def.grid && def.pins.length ? '' : 'checked'}><span>${tr('Its pins fit the holes of a perfboard ({PITCH} mm apart)', { PITCH })}</span></label>
          <label>${tr('The sound it makes in the simulation')}<select name="sound"><option value="">${tr('None')}</option>${Object.entries(KINDS).map(([k, s]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${tr(s.label)}</option>`).join('')}</select></label>
        </div><div class="standin-pic" aria-hidden="true"></div></div>
        <p class="error" role="status"></p>
        <div class="dlg-actions">${claude ? `<button type="button" class="ask" title="${tr('Claude models the real part from its datasheet or your photos, for the library')}"><svg class="ico"><use href="#i-spark"/></svg><span>${tr('Ask Claude for the real one')}</span></button>` : ''}<button type="button" class="cancel">${tr('Cancel')}</button><button class="primary" type="submit">${def ? tr('Change it') : tr('Add it')}</button></div>
      </form>`;
    document.body.appendChild(dlg);
    const f = dlg.querySelector('form'), v = (k) => f.elements[k].value.trim(), pic = dlg.querySelector('.standin-pic'), err = dlg.querySelector('.error');
    const read = () => checkStandin({ name: v('name'), size: [v('w'), v('d'), v('h')], pins: v('pins'), pins2: v('pins2'), grid: f.elements.grid.checked, sound: v('sound') === kind ? def?.sound : v('sound') }); // kept as it was tuned
    const sized = () => v('w') && v('d') && v('h');
    const done = (r) => { dlg.close(); dlg.remove(); resolve(r); };
    function update() {
      const r = read();
      err.textContent = sized() && v('name') ? r.error || '' : '';
      if (!sized() || (r.error && v('name'))) { if (!sized()) pic.innerHTML = `<span class="muted">${tr('Its picture, once it has a size')}</span>`; return; }
      const t = renderGroup(buildStandin({ ...r.def, name: r.def.name || ' ' }).group), k = Math.min(4 / THUMB_PX_PER_MM, 200 / t.w, 190 / t.h);
      pic.innerHTML = `<img src="${t.url}" alt="" width="${Math.round(t.w * k)}">`;
    }
    f.addEventListener('input', update);
    f.elements.sound.addEventListener('change', () => listen(v('sound')));
    f.addEventListener('submit', (e) => { e.preventDefault(); const r = read(); if (r.error) err.textContent = r.error; else done({ def: r.def }); });
    dlg.querySelector('.cancel').addEventListener('click', () => done(null));
    dlg.querySelector('.ask')?.addEventListener('click', () => {
      const known = [v('name') || tr('a part I have'), sized() ? `${v('w')} × ${v('d')} × ${v('h')} mm` : '', v('pins') ? tr('pins {pins}', { pins: listText([v('pins'), v('pins2')].filter(Boolean)) }) : ''].filter(Boolean).join(', ');
      done({ claude: known });
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    update();
    dlg.showModal();
    f.elements[f.elements.name.value ? 'w' : 'name'].focus();
  });
}

// another part of the library in place of one: which part, and which of its pins
// take the connections. used: the connected pins; parts: what may be chosen (metas)
//   await swapDialog({ name, used, parts }) → { part, pins: { old: new } } | { claude: true } | null
export function swapDialog({ name, used, parts }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'panel project-dialog';
    const low = (p) => p.toLowerCase(), match = (m, p) => Object.keys(m.pins || {}).find((q) => q === p) || Object.keys(m.pins || {}).find((q) => low(q) === low(p));
    const fits = (m) => used.filter((p) => match(m, p)).length;
    const sorted = [...parts].sort((a, b) => fits(b) - fits(a) || a.name.localeCompare(b.name)); // the closest pins first
    dlg.innerHTML = `<form method="dialog">
        <h2>${tr('Replace {name}', { name: esc(name) })}</h2>
        <p class="muted lead">${tr('The part you choose takes its place, with the same connections.')}</p>
        <label>${tr('Part of the library')}<select name="part">${sorted.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></label>
        <div class="swap-pins"></div>
        <div class="dlg-actions"><button type="button" class="ask" title="${tr('Claude models the real part, for the library')}"><svg class="ico"><use href="#i-spark"/></svg><span>${tr('It is not there: ask Claude')}</span></button><button type="button" class="cancel">${tr('Cancel')}</button><button class="primary" type="submit">${tr('Replace it')}</button></div>
      </form>`;
    document.body.appendChild(dlg);
    const f = dlg.querySelector('form'), box = dlg.querySelector('.swap-pins'), done = (r) => { dlg.close(); dlg.remove(); resolve(r); };
    const draw = () => {
      const m = parts.find((x) => x.id === f.elements.part.value), pins = Object.keys(m.pins || {});
      box.innerHTML = used.map((p) => `<label class="part-opt"><span>${tr('{p} goes to', { p: esc(p) })}</span><select data-pin="${esc(p)}" required><option value="">${tr('Choose its pin')}</option>${pins.map((q) => `<option ${q === match(m, p) ? 'selected' : ''}>${esc(q)}</option>`).join('')}</select></label>`).join('');
    };
    f.elements.part.addEventListener('change', draw);
    f.addEventListener('submit', (e) => { e.preventDefault(); done({ part: f.elements.part.value, pins: Object.fromEntries([...box.querySelectorAll('select')].map((s) => [s.dataset.pin, s.value])) }); });
    dlg.querySelector('.cancel').addEventListener('click', () => done(null));
    dlg.querySelector('.ask').addEventListener('click', () => done({ claude: true }));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    draw();
    dlg.showModal();
  });
}
