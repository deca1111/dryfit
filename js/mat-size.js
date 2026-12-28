// The size of the cutting mat: `mat` in dryfit.json, in mm; missing when it is the
// usual one. Either [width, depth], centred on the origin of the scene, or where each
// side is: [left, back, right, front], as x, z, x, z. Every side is on a multiple of
// 5 cm, so the lines of the grid stay where they are when a side moves.
export const MAT_LIMITS = { sides: [-200, -150, 200, 150], step: 50, least: 100, most: [600, 450] }; // least, most: from the origin to a side

const near = (v, i) => {
  const out = i < 2 ? -1 : 1; // which way is outside
  return out * Math.min(MAT_LIMITS.most[i % 2], Math.max(MAT_LIMITS.least, Math.round((out * v) / MAT_LIMITS.step) * MAT_LIMITS.step));
};
// the sides the mat can have, the nearest to these
export function fitMat(mat) {
  if (!Array.isArray(mat)) return [...MAT_LIMITS.sides];
  const [a, b, c, d] = mat.map((v) => (typeof v === 'number' ? v : NaN));
  const sides = mat.length === 4 ? [a, b, c, d] : [-a / 2, -b / 2, a / 2, b / 2];
  return MAT_LIMITS.sides.map((d, i) => (Number.isFinite(sides[i]) ? near(sides[i], i) : d));
}
export const sizeOf = ([left, back, right, front]) => [right - left, front - back];
export const matOf = (project) => fitMat(project.mat);
export function setMat(project, mat) {
  const next = fitMat(mat);
  const usual = next.every((v, i) => v === MAT_LIMITS.sides[i]), centred = next[0] === -next[2] && next[1] === -next[3];
  if (usual) delete project.mat; else project.mat = centred ? sizeOf(next) : next;
  return next;
}
