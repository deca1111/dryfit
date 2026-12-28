// How a control moves when it is worked: it resists, snaps over, bounces and settles.
// Each way of moving is a list of [ms, how far: 0 where it was, 1 where it goes]; it lands
// when the main stroke of its sound falls (js/sounds.js, tests/sounds.test.mjs).
//
//   const at = mover(0);          // where it is: 0 off, 1 on (or more places: -1, 0, 1)
//   at.to(1, MOVES.toggle);       // it starts
//   at.now()                      // every frame: where it is now
export const MOVES = {
  rocker: [[0, 0], [12, 0.15], [22, 1.1], [40, 0.97], [55, 1]],
  toggle: [[0, 0], [28, 0.25], [40, 1.14], [54, 0.93], [70, 1.03], [85, 1]],
  key: [[0, 0], [100, 0.72], [120, 1.05], [150, 1]],
  latch: [[0, 0], [30, 1.4], [55, 1.4], [78, 0.95], [95, 1]], // an emergency stop: too far, then held
  release: [[0, 0], [130, 0.08], [142, 1.25], [175, 0.92], [205, 1]], // turned, then thrown back
  press: [[0, 0], [14, 1.1], [40, 1], [168, 1], [184, -0.12], [205, 0]], // down, held, up
  plunge: [[0, 0], [24, 1.12], [50, 1], [172, 1], [196, -0.15], [230, 0]],
};

export function mover(start = 0) {
  let from = start, goal = start, keys = null, t0 = 0;
  const at = {
    to(v, move) { from = at.now(); goal = v; keys = move; t0 = performance.now(); },
    // a press comes back by itself
    press(move) { from = 0; goal = 1; keys = move; t0 = performance.now(); },
    get part() { return keys ? Math.min(1, (performance.now() - t0) / keys.at(-1)[0]) : 1; }, // of the time it takes
    now() {
      if (!keys) return goal;
      const t = performance.now() - t0, k = keys.findIndex(([ms]) => ms > t);
      if (k < 0) { goal = from + (goal - from) * keys.at(-1)[1]; from = goal; keys = null; return goal; }
      const [t1, a] = keys[k - 1], [t2, b] = keys[k];
      return from + (goal - from) * (a + (b - a) * (t - t1) / (t2 - t1));
    },
  };
  return at;
}
