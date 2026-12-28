// The search of the cable router: the shortest free path between two cells of a grid.
// Pure logic, no scene: js/agent.js builds the grid and straightens the path.
//
// grid: { n: [nx, ny, nz], free: Uint8Array (1 = free, index (i * ny + j) * nz + k) }

const R2 = Math.SQRT2, R3 = Math.sqrt(3);
// the length of the shortest path when nothing is in the way: one step goes to any of
// the 26 neighbours
function openLength(a, b, c) {
  const hi = Math.max(a, b, c), lo = Math.min(a, b, c), mid = a + b + c - hi - lo;
  return lo * R3 + (mid - lo) * R2 + (hi - mid);
}

// → the cells [i, j, k] from start to goal, null when there is no way
export function findPath({ n: [nx, ny, nz], free }, start, goal) {
  const id = (i, j, k) => (i * ny + j) * nz + k;
  const s = id(...start), g = id(...goal);
  // costs in double precision, like the sums they are compared with: rounded to
  // single precision, a cell looks improvable for ever and the search never ends
  const cost = new Float64Array(nx * ny * nz).fill(Infinity), from = new Int32Array(nx * ny * nz).fill(-1);
  const done = new Uint8Array(nx * ny * nz);
  const left = (i, j, k) => openLength(Math.abs(i - goal[0]), Math.abs(j - goal[1]), Math.abs(k - goal[2]));
  // a binary heap of cells, the most promising first
  const cells = [], ranks = [];
  const swap = (a, b) => { [cells[a], cells[b]] = [cells[b], cells[a]]; [ranks[a], ranks[b]] = [ranks[b], ranks[a]]; };
  const push = (c, rank) => {
    let i = cells.push(c) - 1;
    ranks.push(rank);
    while (i > 0) { const p = (i - 1) >> 1; if (ranks[p] <= ranks[i]) break; swap(p, i); i = p; }
  };
  const pop = () => {
    swap(0, cells.length - 1);
    const top = cells.pop();
    ranks.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < cells.length && ranks[l] < ranks[m]) m = l;
      if (r < cells.length && ranks[r] < ranks[m]) m = r;
      if (m === i) return top;
      swap(m, i);
      i = m;
    }
  };
  cost[s] = 0;
  push(s, left(...start));
  while (cells.length) {
    const c = pop();
    if (c === g) break;
    if (done[c]) continue; // a longer way to a cell that is settled
    done[c] = 1;
    const k = c % nz, j = ((c - k) / nz) % ny, i = (c - k - j * nz) / (nz * ny);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
      const a = i + di, b = j + dj, e = k + dk;
      if (a < 0 || b < 0 || e < 0 || a >= nx || b >= ny || e >= nz) continue;
      const to = id(a, b, e);
      if (!free[to] || done[to]) continue;
      const steps = Math.abs(di) + Math.abs(dj) + Math.abs(dk);
      const nd = cost[c] + (steps === 1 ? 1 : steps === 2 ? R2 : R3);
      if (nd < cost[to]) { cost[to] = nd; from[to] = c; push(to, nd + left(a, b, e)); }
    }
  }
  if (from[g] < 0 && s !== g) return null;
  const path = [];
  for (let c = g; c >= 0; c = from[c]) {
    const k = c % nz, j = ((c - k) / nz) % ny;
    path.push([(c - k - j * nz) / (nz * ny), j, k]);
    if (c === s) break;
  }
  return path.reverse();
}
