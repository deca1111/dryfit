// Bevelled cube: a nearly cubic box (depth ≈ height) whose top front edge is
// cut at an angle to carry the screen.
// Run in the page:  await ink.run('projects/inkstation/enclosures/bevelled-cube.js', { ang: 45 })
// mm; x = width, y = height, z+ = toward the front.
//
// How it is packed (with the cables in mind):
//   - bottom front left: the board, components up, on 4 standoffs screwed
//     into the bottom. The ESP's USB-C comes against the left side: a hole is
//     enough to reprogram it without opening the box.
//   - bottom back: the cell, holder opening toward the back hatch (weight low).
//   - left side: the TP4056 above the cell (charging USB-C) and the switch:
//     the whole "power" part is on the same side.
//   - bottom front right: the sensor against the right side, behind low vents,
//     away from the ESP and the charger.
//   - top: the wake button.
const P = {
  t: 2.5, W: 100, D: 60, H: 60, ang: 45, Ls: 50, Zf: 30,
  board: {
    cols: 18, rows: 11, standoff: { len: 6, side: 'under' },
    items: { esp: { mount: 'solder' }, screen: { conn: 'dupont' }, sensor: { conn: 'solder' } },
  },
  ...args,
};
const { t, W, D, H, ang, Zf } = P;
const rad = (ang * Math.PI) / 180;
// bevel: Ls = length of the slope (the screen board is 40 mm tall)
const Ls = P.Ls ?? 50, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), hf = H - rise;
const back = Zf - D + t, front = Zf - t, left = -W / 2 + t, right = W / 2 - t, floor = t;

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Shell', color: '#a98bff', opacity: 0.16, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});

// screen: glass against the inside of the bevel, centred on the slope
const ny = Math.cos(rad), nz = Math.sin(rad);
const gz = Zf - run / 2 - nz * (t + 0.3), gy = hf + rise / 2 - ny * (t + 0.3);
ink.set('screen', { p: [P.screenX ?? 0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0] });

// board
ink.board(P.board);
const bd = ink.board();
const [bw, bdp] = bd.size.split('×').map((v) => parseFloat(v));
const so = bd.standoff.len;
ink.set('board', { p: [left + 0.5 + bw / 2, floor + so, front - 0.5 - bdp / 2], r: [0, 0, 0] });

// cell at the bottom back, shifted right to free the left corner
ink.set('battery', { p: [right - 3 - 39.3, floor + 0.5 + 10.5, back + 0.5 + 19.5], r: [-90, 0, 0] });
// TP4056 above the cell, USB-C in the left side
ink.set('tp', { p: [left + 14.7, floor + 0.5 + 21 + 2, back + 0.5 + 8.5], r: [0, 0, 0] });
// switch in the left side, between the board and the charger
ink.set('switch', { p: [left + 15, P.swY ?? 30, P.swZ ?? (back + 30)], r: [0, 0, 90] });
// sensor against the right side, low at the front
ink.set('sensor', { p: [right - 0.5, floor + 9, front - 12], r: [0, 0, 90] });
// button in the middle of the flat top
ink.set('button', { p: [P.btnX ?? -30, H - t - 11.6, Zf - D + (D - run) / 2], r: [0, 0, 0] });

const shell = ink.state().shapes[0];
return {
  size: `${W} × ${D} × ${H} mm (W × D × H)`,
  bevel: `${ang}° · ${Ls.toFixed(0)} mm slope · front face ${hf.toFixed(0)} mm · top ${(D - run).toFixed(0)} mm`,
  collisions: ink.collisions({ show: false }).map((c) => `${c.names.join(' ↔ ')}: ${c.depth} mm`),
  outside: ink.fits(shell.id).filter((f) => !f.fits).map((f) => f.name),
  routes: ink.route(),
  cables: ink.cables().filter((c) => !c.ok).map((c) => `${c.cable}: ${c.problemes.join('; ')}`),
};
