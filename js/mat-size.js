// The size of the cutting mat: `mat` in dryfit.json, [width, depth] in mm; missing
// when it is the usual one. Steps of 10 cm keep the grid of the mat on the same
// lines, whatever its size: it stays centred on the origin of the scene.
export const MAT = { size: [400, 300], min: [200, 200], max: [1200, 900], step: 100 };

const usual = (size) => size.every((v, i) => v === MAT.size[i]);

// the nearest size the mat can have
export function fitMat(size) {
  return MAT.size.map((d, i) => {
    const v = Number(size?.[i]);
    if (!(v > 0)) return d;
    return Math.min(MAT.max[i], Math.max(MAT.min[i], Math.round(v / MAT.step) * MAT.step));
  });
}
export const matOf = (project) => fitMat(project.mat);
export function setMat(project, size) {
  const next = fitMat(size);
  if (usual(next)) delete project.mat; else project.mat = next;
  return next;
}
