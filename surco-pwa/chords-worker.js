// Acordes a partir del audio (mono, 11025 Hz). Mismo método que en el móvil.
const RATE = 11025, FRAME = 4096, HOP = 2048;
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
function vnorm(v) { let l = 0; for (const x of v) l += x * x; l = Math.sqrt(l); return l > 0 ? v.map(x => x / l) : v.slice(); }

function analyze(x) {
  const n = FRAME, half = n / 2;
  const win = new Float64Array(n);
  for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
  const m0 = 36, m1 = 96, semis = [];
  for (let j = m0; j < m1; j++) semis.push([]);
  for (let k = 1; k < half; k++) {
    const f = k * RATE / n, midi = 69 + 12 * Math.log2(f / 440), m = Math.round(midi);
    if (m >= m0 && m < m1 && Math.abs(midi - m) < 0.5) semis[m - m0].push(k);
  }
  const chroma = [], bass = [], energy = [];
  const re = new Float64Array(n), im = new Float64Array(n);
  const sp = new Float64Array(m1 - m0), white = new Float64Array(m1 - m0);
  for (let i = 0; i + n <= x.length; i += HOP) {
    for (let k = 0; k < n; k++) { re[k] = x[i + k] * win[k]; im[k] = 0; }
    fft(re, im);
    let e = 0, mx = 0;
    for (let j = 0; j < sp.length; j++) {
      let v = 0;
      for (const k of semis[j]) { const mg = Math.hypot(re[k], im[k]); if (mg > v) v = mg; }
      sp[j] = v; e += v; if (v > mx) mx = v;
    }
    if (mx > 0) for (let j = 0; j < sp.length; j++) sp[j] = Math.log1p(20 * sp[j] / mx);
    for (let j = 0; j < sp.length; j++) {
      const a = Math.max(0, j - 6), z = Math.min(sp.length - 1, j + 6);
      let s = 0; for (let u = a; u <= z; u++) s += sp[u];
      white[j] = Math.max(0, sp[j] - s / (z - a + 1));
    }
    const c = new Array(12).fill(0), b = new Array(12).fill(0);
    for (let j = 0; j < white.length; j++) { const m = j + m0; if (m < 56) b[m % 12] += white[j]; if (m >= 48) c[m % 12] += white[j]; }
    chroma.push(c); bass.push(b); energy.push(e);
    if (typeof document === 'undefined' && (i / HOP) % 200 === 0) postMessage({ progress: i / x.length });
  }
  const T = chroma.length;
  if (T <= 20) return null;
  const C = [], B = [];
  for (let t = 0; t < T; t++) {
    const s = new Array(12).fill(0), sb = new Array(12).fill(0);
    for (let u = Math.max(0, t - 2); u <= Math.min(T - 1, t + 2); u++) for (let p = 0; p < 12; p++) { s[p] += chroma[u][p]; sb[p] += bass[u][p]; }
    C.push(vnorm(s));
    const m = Math.max(...sb); B.push(m > 0 ? sb.map(v => v / m) : sb);
  }
  const maj = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const mean = new Array(12).fill(0);
  for (const v of chroma) for (let p = 0; p < 12; p++) mean[p] += v[p];
  let key = 0, bc = -Infinity;
  for (let k = 0; k < 12; k++) { let s = 0; for (let p = 0; p < 12; p++) s += mean[(p + k) % 12] * maj[p]; if (s > bc) { bc = s; key = k; } }
  const dia = new Set([[0, 0], [2, 1], [4, 1], [5, 0], [7, 0], [9, 1]].map(([iv, mi]) => ((key + iv) % 12) * 2 + mi));
  const templ = [];
  for (let r = 0; r < 12; r++) for (let mi = 0; mi < 2; mi++) {
    const t = new Array(12).fill(0); t[r] = 1.15; t[(r + (mi ? 3 : 4)) % 12] = 1; t[(r + 7) % 12] = 0.95; templ.push(vnorm(t));
  }
  const maxE = Math.max(...energy), S = 25;
  const score = [];
  for (let t = 0; t < T; t++) {
    const quiet = energy[t] < maxE * 0.08, row = new Float64Array(S);
    for (let s = 0; s < 24; s++) {
      let v = 0; for (let p = 0; p < 12; p++) v += C[t][p] * templ[s][p];
      v += 0.18 * B[t][s >> 1]; if (dia.has(s)) v += 0.05;
      row[s] = quiet ? v * 0.5 : v;
    }
    row[24] = quiet ? 0.9 : 0.2;
    score.push(row);
  }
  const pen = 0.6;
  let dp = Float64Array.from(score[0]);
  const back = [new Int8Array(S)];
  for (let t = 1; t < T; t++) {
    let bp = 0; for (let s = 1; s < S; s++) if (dp[s] > dp[bp]) bp = s;
    const nd = new Float64Array(S), bk = new Int8Array(S);
    for (let s = 0; s < S; s++) {
      const stay = dp[s], jump = dp[bp] - pen;
      if (stay >= jump) { nd[s] = stay + score[t][s]; bk[s] = s; } else { nd[s] = jump + score[t][s]; bk[s] = bp; }
    }
    dp = nd; back.push(bk);
  }
  const path = new Array(T);
  let last = 0; for (let s = 1; s < S; s++) if (dp[s] > dp[last]) last = s;
  path[T - 1] = last;
  for (let t = T - 1; t > 0; t--) path[t - 1] = back[t][path[t]];
  const dt = HOP / RATE, off = FRAME / RATE / 2 + 0.1;
  const segs = [];
  let a = 0;
  for (let t = 1; t <= T; t++) {
    if (t === T || path[t] !== path[a]) {
      const s = path[a];
      if (s < 24) segs.push({ start: a * dt + off, end: t * dt + off, root: s >> 1, minor: s % 2 === 1 });
      a = t;
    }
  }
  const out = [];
  for (const s of segs) {
    const l = out[out.length - 1];
    if (l && ((l.root === s.root && l.minor === s.minor) || s.end - s.start < 0.6)) { l.end = s.end; continue; }
    out.push(s);
  }
  return out;
}
if (typeof document === 'undefined') onmessage = (e) => { try { postMessage({ result: analyze(e.data) }); } catch (err) { postMessage({ result: null, error: String(err) }); } };
