// Brain anatomy, in units where the brain is about 2 long. x = right, y = up, z = front.
// Used by index.html (pasted in by build.mjs) and by grow-folds.mjs.
function ico(n) {
  const t = (1 + Math.sqrt(5)) / 2, v = [], cache = new Map();
  const add = (x, y, z) => { const l = Math.hypot(x, y, z); v.push(x / l, y / l, z / l); return v.length / 3 - 1; };
  [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].forEach(p => add(...p));
  let f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const mid = (a, b) => {
    const k = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (!cache.has(k)) cache.set(k, add(v[a * 3] + v[b * 3], v[a * 3 + 1] + v[b * 3 + 1], v[a * 3 + 2] + v[b * 3 + 2]));
    return cache.get(k);
  };
  while (n--) {
    const g = [];
    for (let i = 0; i < f.length; i += 3) {
      const [a, b, c] = [f[i], f[i + 1], f[i + 2]], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      g.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    f = g;
  }
  return { v: Float32Array.from(v), f: Uint32Array.from(f) };
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, a, b, c) => { const k = Math.hypot(x / a, y / b, z / c); return k * (k - 1) / (Math.hypot(x / a / a, y / b / b, z / c / c) || 1); };
// Right half of the cerebrum: a clipped dome plus a temporal lobe. The seam between them is the Sylvian fissure.
function hemi(x, y, z) {
  const w = 1 - 0.13 * z;
  let d = ell(x / w, y - 0.12 + 0.10 * z * z * (z < 0 ? 1 : 0.55), z, 0.78, 0.72, 1.02);
  d = smax(d, -(y + 0.34 + 0.16 * Math.max(-z, 0)), 0.16);
  const ty = y + 0.36 - 0.10 * (0.15 - z);
  d = smin(d, ell(x - 0.47, ty, z - 0.08, 0.27, 0.25, 0.64), 0.035);
  return smax(d, 0.018 - x, 0.05);
}
const HC = [0.36, 0.02, -0.02];
function hemiMesh(n) {
  const { v, f } = ico(n), p = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    let a = v[i] * 0.46, b = v[i + 1] * 0.68, c = v[i + 2]; const l = Math.hypot(a, b, c); a /= l; b /= l; c /= l;
    let r = 1.4; while (r > 0.05 && hemi(HC[0] + a * r, HC[1] + b * r, HC[2] + c * r) > 0) r -= 0.02;
    let lo = r, hi = r + 0.02;
    for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; hemi(HC[0] + a * m, HC[1] + b * m, HC[2] + c * m) > 0 ? hi = m : lo = m; }
    p[i] = HC[0] + a * lo; p[i + 1] = HC[1] + b * lo; p[i + 2] = HC[2] + c * lo;
  }
  return { p, f };
}
function normals(p, f) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < f.length; i += 3) {
    const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
