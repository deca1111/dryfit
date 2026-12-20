// Desk: a sloped-desk enclosure after Léo's sketch (front, side, back).
// Run in the page:  await ink.run('projects/inkstation/enclosures/desk.js', { D: 40 })
// All sizes in mm; x = width, y = height, z+ = toward the front.
//
//   t     wall                                W     width (92 mm screen board + clearance)
//   ang   slope of the face (° from horizontal)   Ls  length of the slope
//   hf    height of the vertical front part   D     total depth
//   Zf    position of the front face          batY  height of the cell's centre
const P = { t: 2.5, W: 100, ang: 60, Ls: 48, hf: 20, Zf: 25, D: 40, batY: 28, boardX: 8, ...args };
const { t, W, ang, Ls, hf, Zf, D } = P;
const rad = (ang * Math.PI) / 180, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), H = hf + rise;
const back = Zf - D + t; // inner face of the back

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Shell', color: '#a98bff', opacity: 0.16, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});
// screen: glass against the inside of the slope, halfway up the slope
const ny = Math.cos(rad), nz = Math.sin(rad);
const gz = Zf - run / 2 - nz * (t + 0.3), gy = hf + rise / 2 - ny * (t + 0.3);
ink.set('screen', { p: [0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0] });
// cell behind the screen, holder opening toward the back hatch
ink.set('battery', { p: [0, P.batY, back + 0.5 + 19.5], r: [-90, 0, 0] });
// board at the bottom, components toward the screwed bottom (ESP USB-C reachable by opening it)
ink.set('board', { p: [P.boardX, 14, Zf - 18], r: [180, 0, 0] });
// left side: TP4056 USB-C (low, back) and switch (low, front)
ink.set('tp', { p: [-W / 2 + t + 15.1, 3, back + 9], r: [0, 0, 0] });
ink.set('switch', { p: [-W / 2 + t + 15, 10, Zf - t - 8], r: [0, 0, 90] });
// right side: sensor behind vents, far from the charger
ink.set('sensor', { p: [W / 2 - t - 0.5, 12, back + 12], r: [0, 0, 90] });
// top: wake button, in the middle of the flat top
ink.set('button', { p: [-30, H - t - 11.6, Zf - D / 2 - run / 2], r: [0, 0, 0] });

const shell = ink.state().shapes[0];
return {
  size: `${W} × ${D} × ${H.toFixed(1)} mm (W × D × H)`,
  collisions: ink.collisions({ show: false }).map((c) => `${c.names.join(' ↔ ')}: ${c.depth} mm`),
  outside: ink.fits(shell.id).filter((f) => !f.fits).map((f) => f.name),
};
