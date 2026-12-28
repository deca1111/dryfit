// The small dialogs that pick a project folder, shared by the home screen and
// the workspace, and the question asked before something is lost.
//
//   await confirmDialog({ title, text, actions: [{ id, label, primary }] }) → id | null
//   await chooseFolder(title, initial) → path | null   (system dialog, else typed)
//   await projectDialog({ title, action, name, location, about, submit }) → result | null
//      asks a name and a location, and with about: true what is being built;
//      submit(folder, name, description) creates the project
//      and returns what the dialog resolves with; an error it throws is shown.
import { pickFolder, projectFolder } from './storage.js';
import { esc } from './library-ui.js';
import { tr } from './i18n.js';

let noPicker = false; // tkinter missing: the paths are typed

// a folder chosen in the system dialog, or typed when there is none
export async function chooseFolder(title, initial) {
  if (!noPicker) {
    try { return await pickFolder(title, initial); } catch { noPicker = true; }
  }
  const typed = prompt(`${title}\n${tr('(full path of the folder)')}`, initial || '');
  return typed?.trim() || null;
}

// a question with its answers as buttons; Cancel is always there → id, or null
export function confirmDialog({ title, text, actions }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'panel project-dialog confirm';
    dlg.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p>
      <div class="dlg-actions"><button data-id="">${tr('Cancel')}</button>${actions.map((a) => `<button data-id="${esc(a.id)}"${a.primary ? ' class="primary" autofocus' : ''}>${esc(a.label)}</button>`).join('')}</div>`;
    document.body.appendChild(dlg);
    const done = (id) => { dlg.close(); dlg.remove(); resolve(id || null); };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) done(b.dataset.id); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    dlg.showModal();
  });
}

export function projectDialog({ title, action, name = '', location = '', about = false, submit }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'panel project-dialog';
    dlg.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        <label>${tr('Name')}<input name="name" class="text" required spellcheck="false" value="${esc(name)}"${about ? ` placeholder="${tr('Rocket')}"` : ''}></label>
        ${about ? `<label>${tr('What are you building?')} <small>${tr('optional, it also tells Claude')}</small><textarea name="about" class="text" rows="3" placeholder="${tr('A model rocket that logs its altitude, and beeps until I find it')}"></textarea></label>` : ''}
        <label>${tr('Location')}
          <span class="loc"><input name="location" class="text mono" required spellcheck="false" value="${esc(location)}"><button type="button" class="pick">${tr('Choose…')}</button></span>
        </label>
        <p class="where muted"></p>
        <p class="error" hidden></p>
        <div class="dlg-actions"><button type="button" class="cancel">${tr('Cancel')}</button><button class="primary" type="submit">${esc(action)}</button></div>
      </form>`;
    document.body.appendChild(dlg);
    const f = dlg.querySelector('form');
    const folder = () => projectFolder(f.location.value.trim(), f.name.value.trim());
    const update = () => {
      const ok = f.name.value.trim() && f.location.value.trim();
      dlg.querySelector('.where').innerHTML = ok ? tr('Creates the folder {folder}', { folder: `<b class="mono">${esc(folder())}</b>` }) : '';
    };
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    f.addEventListener('input', update);
    dlg.querySelector('.cancel').addEventListener('click', () => done(null));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    dlg.querySelector('.pick').addEventListener('click', async () => {
      const p = await chooseFolder(tr('Where to put the project folder'), f.location.value.trim());
      if (p) { f.location.value = p; update(); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = dlg.querySelector('.error');
      err.hidden = true;
      try {
        done(await submit(folder(), f.name.value.trim(), f.about?.value.trim()));
      } catch (x) {
        err.textContent = x.message;
        err.hidden = false;
      }
    });
    update();
    dlg.showModal();
    f.name.focus();
  });
}
