// The bubble that says what the mouse can do with the thing under it:
//   hint.show({ title: 'Light, 75 %', lines: ['<b>Click</b>: a notch less', …] }, { x, y })
//   hint.hide()
// { x, y }: the point of the window it stands above. The lines are texts of the
// interface (tr), the title is plain text. For what does not look like a button:
// the objects of the desk, the switches while the bench runs.
export function hintBubble(el) {
  let shown = '';
  return {
    show({ title, lines = [] }, { x, y }) {
      const key = `${title}\n${lines.join('\n')}`;
      if (key !== shown) {
        shown = key;
        el.innerHTML = `<b class="what"></b>${lines.map((l) => `<span>${l}</span>`).join('')}`;
        el.firstChild.textContent = title;
      }
      el.hidden = false;
      // above the point; under it when the top bar is in the way
      const w = el.offsetWidth / 2 + 8, up = y - el.offsetHeight - 14, below = up < 70;
      el.style.left = `${Math.min(innerWidth - w, Math.max(w, x))}px`;
      el.style.top = `${below ? y + 26 : up}px`;
    },
    hide() { if (!el.hidden) el.hidden = true; },
  };
}

// The gestures one already knows are not explained again: each is counted, and after
// `ENOUGH` uses its line is gone for good, in every project of this browser.
const KEY = 'dryfit-gestures', ENOUGH = 2;
export function knownGestures(storage) {
  let used = {};
  try { used = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* none yet */ }
  return {
    knows: (gesture) => (used[gesture] || 0) >= ENOUGH,
    did(gesture) {
      if (this.knows(gesture)) return;
      used[gesture] = (used[gesture] || 0) + 1;
      storage.setItem(KEY, JSON.stringify(used));
    },
  };
}
