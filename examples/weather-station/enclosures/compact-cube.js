// Compact cube: 60° bevel, two sub-assemblies.
//   BODY (printed in one piece, open at the bottom): the screen screwed in the
//   bevel, the cell holder screwed to the ceiling, the switch in the left side,
//   the button in the top, the sensor slid against the vents of the right side.
//   BOTTOM (a plate screwed from below into 4 corner bosses of the body, with M3
//   inserts): the board on its standoffs, the TP4056 lying flat (USB-C through a
//   notch in the left side).
// Run:  await ink.run('enclosures/compact-cube.js', { D: 53, H: 52 })
// mm; x = width, y = height, z+ = toward the front.
// The names below are for its card in the app (Volumes section):
// @arg W Width
// @arg D Depth
// @arg H Height
// @arg t Wall thickness
// @arg ang Angle of the bevel (°)
// @arg Ls Length of the bevel
const P = {
  // 53 × 52: below 52 mm of height the screen touches the bosses and the screen
  // plug loses its 20 mm; below 53 of depth the flat TP4056 touches the board
  t: 2.5, W: 98, D: 53, H: 52, ang: 60, Ls: 46,
  // off-the-shelf 3 × 7 cm perfboard: 24 × 10 holes
  board: {
    cols: 24, rows: 10, mm: [70, 30], standoff: { len: 4, side: 'under' },
    items: {
      esp: { at: [0, 2], mount: 'solder' }, screen: { at: [9, 0], conn: 'dupont' }, divider: { at: [9, 3] },
      power: { at: [9, 7] }, button: { at: [12, 7] }, sensor: { at: [23, 3], conn: 'solder' },
    },
  },
  boardShift: 8.5, swY: 24, swZ: 4, btnInset: 5.5,
  ...args,
};
const { t, W, D, H, ang, Ls } = P;
const Zf = D / 2;
const rad = (ang * Math.PI) / 180, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), hf = H - rise;
const back = Zf - D + t, front = Zf - t, left = -W / 2 + t, right = W / 2 - t, floor = t, ceil = H - t;
const PRINT = '#c9b6ff', HOLE = '#ff6b5e';

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Shell', color: '#a98bff', opacity: 0.14, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});

// ---- body: screen, screwed by its corner holes (no bench standoffs)
const ny = Math.cos(rad), nz = Math.sin(rad);
const mz = Zf - run / 2, my = hf + rise / 2; // middle of the slope (outside)
const gz = mz - nz * (t + 0.3), gy = my - ny * (t + 0.3);
ink.set('screen', { p: [0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0], mount: 'screws' });
// window: active area (66.9 × 29.1, offset 3.5 mm to the left on the board) + 1.5 mm margin
ink.shape({ type: 'box', name: 'Window · screen', color: HOLE, opacity: 0.5, dims: [70, t + 0.6, 32], p: [-3.5, my - ny * (t + 0.3), mz - nz * (t + 0.3)], r: [ang, 0, 0] }); // base on the inner face, thickness outward

// ---- body: cell under the top, opening downward.
// The holder is screwed through the hole in its bottom: cell removed, the
// screwdriver goes in from below (the body is open) and screws upward into a
// threaded M3 insert sunk in a boss of the ceiling. Two ribs stop it turning.
const bossTop = 3; // height of the boss under the ceiling
const batTop = ceil - bossTop, batBot = batTop - 19.5, batX = left + 2 + 39.3, batZ = back + 0.5 + 10.5;
ink.set('battery', { p: [batX, batTop, batZ], r: [180, 0, 0] });
ink.shape({ type: 'cylinder', name: 'Ceiling boss (M3 insert) · cell holder screw', color: PRINT, opacity: 0.7, dims: [7, bossTop, 7], p: [batX, batTop, batZ] });
for (const dx of [-40.3, 40.3]) ink.shape({ type: 'box', name: 'Rib · holder anti-rotation', color: PRINT, opacity: 0.55, dims: [1.6, bossTop + 4, 21], p: [batX + dx, batTop - 4, batZ] });

// ---- body: sensor slid into a rail moulded on the right side, no screws.
// It goes in from below (bottom removed), chips toward the vents, pins at the
// top; a stop at the top, the bottom plate holds it at the bottom. Two 1.4 mm
// grooves hold the edges of the PCB (14 × 14); the chips stay 1 mm from the slots.
const sY = floor + 7.3, sZ = back + 16, gx = right - 2; // gx: chip face of the PCB
ink.set('sensor', { p: [gx + 1, sY, sZ], r: [-90, 0, 90] });
for (const s of [-1, 1]) {
  const ez = sZ + s * 7; // PCB edge
  ink.shape({ type: 'box', name: 'Sensor rail · cheek', color: PRINT, opacity: 0.6, dims: [4.6, 14.6, 1.6], p: [right - 2.3, sY - 7.3, ez + s * 0.8] });
  ink.shape({ type: 'box', name: 'Sensor rail · back rest', color: PRINT, opacity: 0.6, dims: [2, 14.6, 1.2], p: [right - 1, sY - 7.3, ez - s * 0.6] });
  ink.shape({ type: 'box', name: 'Sensor rail · lip', color: PRINT, opacity: 0.6, dims: [1.2, 14.6, 1], p: [right - 4, sY - 7.3, ez - s * 0.5] });
}
ink.shape({ type: 'box', name: 'Sensor rail · top stop', color: PRINT, opacity: 0.6, dims: [2, 1.2, 17.2], p: [right - 1, sY + 7.3, sZ] });

// ---- body: switch (left side) and button (top, right of the cell)
ink.set('switch', { p: [left + 15, P.swY, P.swZ], r: [0, 0, 90] });
const topMid = Zf - D + (D - run) / 2;
ink.set('button', { p: [right - P.btnInset, ceil - 11.6, topMid], r: [0, 0, 0] });

// ---- bottom: screw bosses, board
// (the back left corner is taken by the TP4056: that boss moves forward along
// the left side, out of the cell's path)
for (const [x, z] of [[left + 3.5, front - 3.5], [right - 3.5, front - 3.5], [left + 3.5, back + 21.5], [right - 3.5, back + 3.5]]) {
  ink.shape({ type: 'cylinder', name: 'Body corner boss (M3 insert) · bottom screw', color: PRINT, opacity: 0.55, dims: [7, 9, 7], p: [x, floor, z] });
}
ink.board(P.board);
const bd = ink.board();
const [bw, bdp] = bd.size.split('×').map((v) => parseFloat(v));
ink.set('board', { p: [left + 0.5 + P.boardShift + bw / 2, floor + bd.standoff.len, front - 0.5 - bdp / 2], r: [0, 0, 0] });
// TP4056 flat in a recess of the bottom, back left: its USB-C comes out through
// a notch open at the bottom of the left side, closed by the bottom plate. With
// the bottom removed, the underside of the cell holder is clear to slide the cell in.
const tpZ = back + 0.3 + 8.5;
ink.set('tp', { p: [left + 14.7, floor, tpZ], r: [0, 0, 0] });
ink.shape({ type: 'box', name: 'Recess · TP4056 stop', color: PRINT, opacity: 0.6, dims: [2, 4, 17], p: [left + 29.8, floor, tpZ] });

// ---- openings
ink.shape({ type: 'box', name: 'Notch · charging USB-C (bottom of the left side, closed by the bottom plate)', color: HOLE, opacity: 0.6, dims: [t + 0.6, floor + 2.8 + 3.6, 12], p: [-W / 2 + t / 2, 0, tpZ] });
ink.shape({ type: 'box', name: 'Hole · switch', color: HOLE, opacity: 0.6, dims: [t + 0.6, 13, 8.6], p: [-W / 2 + t / 2, P.swY - 6.5, P.swZ] });
ink.shape({ type: 'cylinder', name: 'Hole · button', color: HOLE, opacity: 0.6, dims: [7.5, t + 0.6, 7.5], p: [right - P.btnInset, H - t - 0.3, topMid] });
ink.shape({ type: 'box', name: 'Vents · sensor (slots)', color: HOLE, opacity: 0.6, dims: [t + 0.6, 6, 10], p: [W / 2 - t / 2, sY - 6.6, sZ] }); // facing the chips, near the bottom

// ---- the cell's path, bottom removed: the cell (Ø 18.5 × 65) goes straight up
// into the holder. Volume swept over 35 mm of travel, checked against everything left in the body.
const cellY = batTop - 1.5 - 9.25;
ink.shape({ type: 'box', name: 'Cell path (bottom removed)', color: '#ffb020', opacity: 0.35, dims: [66, 19 + 35, 19.5], p: [batX, cellY - 9.75 - 35, batZ] });
const sweepId = ink.state().shapes.find((x) => x.name.startsWith('Cell path')).id;
const onPlate = new Set(['board', 'tp']);
const OPEN = /^(Shell|Hole|Window|Vents|Notch)/; // openings and the shell itself
const cellBlocked = ink.collisions({ shapes: true, show: false })
  .filter((c) => c.a === sweepId || c.b === sweepId)
  .map((c) => (c.a === sweepId ? c.b : c.a))
  .filter((id) => !onPlate.has(id) && id !== 'battery')
  .map((id) => ink.describe(id).name)
  .filter((n) => !OPEN.test(n) && !/^(Recess|Rib)/.test(n));
if (!args.showCell) ink.remove(sweepId);

// ---- checks
const shell = ink.state().shapes.find((s) => s.name === 'Shell');
const solid = new Set(ink.state().shapes.filter((s) => !OPEN.test(s.name)).map((s) => s.id));
const bumps = ink.collisions({ shapes: true, show: false })
  .filter((c) => !OPEN.test(c.names[0]) && !OPEN.test(c.names[1]))
  .filter((c) => !(solid.has(c.a) && solid.has(c.b)));
const vol = (W * D * H - 0.5 * run * rise * W) / 1000;
return {
  size: `${W} × ${D} × ${H} mm (W × D × H) · ${vol.toFixed(0)} cm³`,
  bevel: `${ang}° · ${Ls} mm slope · front face ${hf.toFixed(1)} mm · top ${(D - run).toFixed(1)} mm`,
  collisions: bumps.map((c) => `${c.names.join(' ↔ ')}: ${c.depth} mm`),
  outside: ink.fits(shell.id).filter((f) => !f.fits).map((f) => f.name),
  cell: cellBlocked.length ? `blocked by: ${[...new Set(cellBlocked)].join(', ')}` : 'goes in freely (bottom removed)',
  routes: ink.route(),
  cables: ink.cables().filter((c) => !c.ok).map((c) => `${c.cable}: ${c.problems.join('; ')}`),
};
