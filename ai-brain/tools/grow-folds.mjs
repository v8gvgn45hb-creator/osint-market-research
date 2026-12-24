// Grows the folds of the cortex with a Swift-Hohenberg simulation on the brain surface (the same
// kind of pattern formation that makes labyrinths) and writes folds.b64: one byte of height per vertex.
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const { hemiMesh } = new Function(readFileSync(new URL('shape.js', here), 'utf8') + ';return {hemiMesh}')();
const { p, f } = hemiMesh(6), n = p.length / 3, WAVE = 0.15, k2 = (2 * Math.PI / WAVE) ** 2;
const nb = Array.from({ length: n }, () => new Set());
for (let i = 0; i < f.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { nb[f[i + a]].add(f[i + b]); nb[f[i + b]].add(f[i + a]); }
const st = new Uint32Array(n + 1), to = [], w = [], sum = new Float64Array(n);
let worst = 0;
nb.forEach((s, i) => {
  const e = [...s].map(j => Math.max(0.024, Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2])));
  [...s].forEach((j, k) => { const x = 4 / (e.length * e[k] ** 2) / k2; to.push(j); w.push(x); sum[i] += x; });
  st[i + 1] = to.length; worst = Math.max(worst, sum[i]);
});
const T = Uint32Array.from(to), W = Float64Array.from(w), dt = 1.6 / (2 * worst) ** 2, steps = Math.min(20000, Math.ceil(18 / dt));
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let u = Float64Array.from({ length: n }, () => (rnd() - 0.5) * 0.6), a = new Float64Array(n), b = new Float64Array(n);
const lap = (src, out) => { for (let i = 0; i < n; i++) { let s = src[i] * (1 - sum[i]); for (let k = st[i]; k < st[i + 1]; k++) s += W[k] * src[T[k]]; out[i] = s; } };
const t0 = Date.now(); let s = 0;
for (; s < steps && Date.now() - t0 < 45000; s++) { lap(u, a); lap(a, b); for (let i = 0; i < n; i++) u[i] += dt * (0.7 * u[i] - b[i] - u[i] ** 3); }
const sorted = Float64Array.from(u).sort(), lo = sorted[n * 0.02 | 0], hi = sorted[n * 0.98 | 0];
writeFileSync(new URL('folds.b64', here), Buffer.from(Uint8Array.from(u, x => Math.round(255 * Math.min(1, Math.max(0, (x - lo) / (hi - lo)))))).toString('base64'));
console.log({ vertices: n, dt, steps: s, simulated: +(s * dt).toFixed(1), seconds: (Date.now() - t0) / 1000 });
