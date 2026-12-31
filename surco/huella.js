// Surco web — la huella de lo que suena: de unos segundos de sonido salen los picos más claros de cada franja de notas, que es lo único que se manda para reconocer la canción. El sonido no sale del aparato.
'use strict';
const Huella = (() => {
  const HZ = 16000, N = 2048, PASO = 128, BINS = 1025;
  const ven = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 1) / (N + 1)));
  const giro = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 11; b++) r |= (i >> b & 1) << (10 - b); return r; });
  const cs = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), sn = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
  const re = new Float64Array(N), im = new Float64Array(N);
  /** Fuerza de cada nota en un trozo de 2048 muestras que acaba en «fin» */
  function espectro(x, fin) {
    for (let i = 0; i < N; i++) { const k = fin - N + i; re[giro[i]] = k < 0 ? 0 : x[k] * ven[i]; } im.fill(0);
    for (let t = 2; t <= N; t <<= 1) for (let m = t >> 1, s = N / t, i = 0; i < N; i += t) for (let j = 0; j < m; j++) { const a = i + j, b = a + m, c = cs[j * s], d = sn[j * s], p = re[b] * c - im[b] * d, q = re[b] * d + im[b] * c; re[b] = re[a] - p; im[b] = im[a] - q; re[a] += p; im[a] += q; }
    const o = new Float64Array(BINS); for (let i = 0; i < BINS; i++) o[i] = Math.max((re[i] * re[i] + im[i] * im[i]) / 131072, 1e-10); return o;
  }
  const CERCA = [-10, -7, -4, -3, 1, 2, 5, 8], LEJOS = [-53, -45, 165, 172, 179, 186, 193, 200, 214, 221, 228, 235, 242, 249];
  /** Picos por franja: [franja 0-3] → [[momento, fuerza, nota]] */
  function picos(x) {
    const F = Array(256).fill(0).map(() => new Float64Array(BINS)), G = Array(256).fill(0).map(() => new Float64Array(BINS)), out = [[], [], [], []], at = (A, i) => A[((i % 256) + 256) % 256], ln = v => Math.log(Math.max(1 / 64, v)) * 1477.3 + 6144;
    for (let n = 0; (n + 1) * PASO <= x.length; n++) {
      const f = F[n % 256] = espectro(x, (n + 1) * PASO), g = Float64Array.from(f);
      for (let i = 0; i < BINS - 2; i++) g[i] = Math.max(g[i], g[i + 1], g[i + 2]);
      for (let i = 0; i < BINS; i++) { let m = g[i]; for (const d of [1, 3, 6]) { const h = at(G, n - d); h[i] = m = Math.max(h[i], m); } }
      G[n % 256] = g; const w = n + 1; if (w < 46) continue;
      const a = at(F, w - 46), b = at(G, w - 49);
      for (let i = 10; i < 1015; i++) {
        const v = a[i]; if (v < 1 / 64 || v < b[i - 1]) continue;
        let m = 0; for (const d of CERCA) m = Math.max(m, b[i + d] || 0); if (v <= m) continue;
        for (const d of LEJOS) m = Math.max(m, at(G, w + d)[i - 1]); if (v <= m) continue;
        const p = ln(a[i - 1]), c = ln(v), q = ln(a[i + 1]), k = i * 64 + (q - p) * 32 / (c * 2 - p - q), hz = k * HZ / 2 / 1024 / 64, z = hz < 250 ? -1 : hz < 520 ? 0 : hz < 1450 ? 1 : hz < 3500 ? 2 : hz <= 5500 ? 3 : -1;
        if (z >= 0) out[z].push([w - 46, Math.trunc(c), Math.trunc(k)]);
      }
    }
    return out;
  }
  const TAB = Uint32Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xEDB88320 ^ i >>> 1 : i >>> 1; return i >>> 0; });
  function crc(b) { let c = ~0; for (const x of b) c = TAB[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; }
  function empaqueta(z, muestras) {
    const o = [], u32 = v => o.push(v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255);
    z.forEach((l, i) => {
      if (!l.length) return; const b = []; let t = 0;
      for (const [n, f, k] of l) { if (n - t >= 255) { b.push(255, n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255); t = n; } b.push(n - t, f & 255, f >>> 8 & 255, k & 255, k >>> 8 & 255); t = n; }
      u32(0x60030040 + i); u32(b.length); o.push(...b); while (o.length % 4) o.push(0);
    });
    const h = new Uint8Array(56 + o.length), d = new DataView(h.buffer), p = (i, v) => d.setUint32(i, v >>> 0, true);
    p(0, 0xCAFE2580); p(8, o.length + 8); p(12, 0x94119C00); p(28, 3 << 27); p(40, Math.trunc(muestras + HZ * 0.24)); p(44, 0x7C0000); p(48, 0x40000000); p(52, o.length + 8); h.set(o, 56); p(4, crc(h.subarray(8))); return h;
  }
  /** «x»: sonido a 16 kHz en una sola voz, con valores de -32768 a 32767 */
  function de(x) { const z = picos(x), h = empaqueta(z, x.length); let s = ''; for (const c of h) s += String.fromCharCode(c); return { huella: btoa(s), ms: Math.round(x.length / HZ * 1000), picos: z.reduce((n, l) => n + l.length, 0) }; }
  return { HZ, de };
})();
/** De lo que da el micrófono (44,1 o 48 kHz) a 16 kHz, quitando antes los agudos que ya no caben */
Huella.baja = (x, hz) => {
  const r = hz / Huella.HZ, M = 10 * r, F = 64, T = Float64Array.from({ length: Math.ceil(M * F) + 2 }, (_, i) => { const d = i / F / r * 0.94; return i / F >= M ? 0 : (d ? Math.sin(Math.PI * d) / (Math.PI * d) : 1) * (0.5 + 0.5 * Math.cos(Math.PI * i / F / M)) / r * 0.94; }), n = Math.floor(x.length / r), o = new Float32Array(n);
  let pico = 0; for (let i = 0; i < n; i++) { const c = i * r, a = Math.max(0, Math.ceil(c - M)), b = Math.min(x.length - 1, Math.floor(c + M)); let s = 0; for (let j = a; j <= b; j++) s += x[j] * T[Math.round(Math.abs(j - c) * F)]; o[i] = s; if (s > pico) pico = s; else if (-s > pico) pico = -s; }
  const g = pico ? Math.min(40, 0.6 / pico) * 32767 : 0; for (let i = 0; i < n; i++) o[i] = Math.round(o[i] * g); return o;   // lo que llega flojo se sube
};
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => self.postMessage(Huella.de(Huella.baja(e.data.x, e.data.hz)));
if (typeof module !== 'undefined') module.exports = Huella;
