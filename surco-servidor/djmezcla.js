// Modo DJ: mezcla de verdad. Oye cada canción (pulso, compás, frases, tono y energía), decide en qué orden y por dónde se pasa de una a otra,
// y saca un solo audio con todo ya mezclado, así suena seguido también con la pantalla bloqueada. Va en un hilo aparte para no frenar al servidor.
//
// Las reglas son las de cabina: se entra y se sale en el principio de una frase; los golpes van clavados y al mismo tempo; nunca dos bajos a la vez
// (se cambian de golpe a mitad de la mezcla); tonos vecinos; y si dos canciones no casan, no se fuerzan: se sale con eco y entra la otra en el uno.
const { Worker, isMainThread, parentPort } = require('worker_threads');
const { spawn } = require('child_process');
const FS = 44100;

// ============================================================ sacar el sonido de un archivo
function pcm(file, fs, canales, filtro) {
  return new Promise((s, x) => {
    const p = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-vn', ...(filtro ? ['-af', filtro] : []), '-t', '480', '-ac', String(canales), '-ar', String(fs), '-f', 's16le', '-'], { windowsHide: true }), l = []; let n = 0;
    p.stdout.on('data', d => { l.push(d); n += d.length; }); p.on('error', x); p.stderr.resume();
    p.on('close', c => { if (c || n < 4000) return x(new Error('no se puede leer el audio')); const b = Buffer.concat(l, n), a = new ArrayBuffer(n & ~3); Buffer.from(a).set(b.subarray(0, n & ~3)); s(new Int16Array(a)); });
  });
}

// ============================================================ oírla
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l, wr = Math.cos(a), wi = Math.sin(a), h = l >> 1; for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const u = i + k, v = u + h, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
const mediana = a => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; }, media = a => { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : 0; };
const MAYOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function analiza(x, fs) {
  const N = 1024, H = 128, hz = fs / H, nf = Math.floor((x.length - N) / H), secs = x.length / fs, B = N / 2; if (nf < 2000) throw new Error('muy corta');
  const v = new Float64Array(N); for (let i = 0; i < N; i++) v[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N), ant = new Float32Array(B), flujo = new Float32Array(nf), bajo = new Float32Array(nf), ene = new Float32Array(nf), grave = new Float32Array(nf), kG = Math.round(160 * N / fs), croma = [], pc = new Int8Array(B).fill(-1);
  for (let k = 0; k < B; k++) { const f = k * fs / N; if (f > 110 && f < 2000) pc[k] = ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12; }
  for (let t = 0; t < nf; t++) {
    for (let i = 0, o = t * H; i < N; i++) { re[i] = x[o + i] / 32768 * v[i]; im[i] = 0; } fft(re, im);
    let f = 0, b = 0, e = 0, g = 0; const c = t % 8 ? null : new Float32Array(12);
    for (let k = 1; k < B; k++) { const m = Math.hypot(re[k], im[k]), l = Math.log1p(60 * m), d = l - ant[k]; ant[k] = l; if (d > 0) { f += d; if (k <= kG) b += d; } e += m * m; if (k <= kG) g += m * m; if (c && pc[k] >= 0) c[pc[k]] += Math.sqrt(m); }
    flujo[t] = f; bajo[t] = b * 4; ene[t] = e; grave[t] = g; if (c) croma.push(c);
  }
  // el pulso: se quita la tendencia, se busca cada cuánto se repite y luego se afina con toda la canción (la música de ahora va clavada a un metrónomo)
  const o = new Float32Array(nf), W = Math.round(hz * 0.4); { let s = 0; for (let t = 0; t < nf + W; t++) { if (t < nf) s += flujo[t] + bajo[t]; if (t >= 2 * W + 1) s -= flujo[t - 2 * W - 1] + bajo[t - 2 * W - 1]; const c = t - W; if (c >= 0 && c < nf) o[c] = Math.max(0, flujo[c] + bajo[c] - s / Math.min(2 * W + 1, t + 1)); } }
  const ac = l => { let s = 0; const a = Math.floor(l), r = l - a; for (let t = 0; t < nf - a - 1; t += 2) s += o[t] * (o[t + a] * (1 - r) + o[t + a + 1] * r); return s / (nf - a); }, cero = ac(0) || 1;
  let mejor = 0, bpm = 120; for (let q = 66; q < 184; q *= 1.004) { const l = 60 * hz / q, p = (ac(l) + 0.7 * ac(2 * l) + 0.5 * ac(4 * l) + 0.25 * ac(l / 2)) / cero * Math.exp(-0.5 * (Math.log2(q / 112) / 0.85) ** 2); if (p > mejor) { mejor = p; bpm = q; } }
  const rejilla = (per, a = 0, z = nf) => { let mx = -1, fa = 0; for (let f = 0; f < per; f += 1) { let s = 0, n = 0; for (let t = a + f; t < z - 1; t += per) { const i = t | 0, r = t - i; s += o[i] * (1 - r) + o[i + 1] * r; n++; } s /= n || 1; if (s > mx) { mx = s; fa = f; } } return [mx, (a + fa) % per]; };
  let per = 60 * hz / bpm, m0 = [-1, 0]; for (const paso of [0.002, 0.0004, 0.00008]) { const c = per; for (let k = -10; k <= 10; k++) { const p = c * (1 + k * paso), r = rejilla(p); if (r[0] > m0[0]) { m0 = r; per = p; } } }
  let fase = m0[1]; { let mx = -1, b = fase; for (let d = -1; d <= 1; d += 0.1) { let s = 0; for (let t = fase + d + per; t < nf - 2; t += per) { const i = t | 0, r = t - i; s += o[i] * (1 - r) + o[i + 1] * r; } if (s > mx) { mx = s; b = fase + d; } } fase = ((b % per) + per) % per; }
  bpm = 60 * hz / per; const nb = Math.floor((nf - 2 - fase) / per);
  // ¿va clavada de principio a fin? por trozos, los golpes tienen que caer en el mismo sitio
  let bien = 0, tot = 0; for (let a = 0; a + per * 16 < nf; a += Math.floor(per * 16)) { const [f1, f2] = rejilla(per, a, Math.floor(a + per * 16)); if (f1 < media(o) * 1.3) continue; tot++; let d = Math.abs(f2 - fase) % per; d = Math.min(d, per - d); if (d < Math.max(2.5, per * 0.07)) bien++; }
  const firme = (tot ? bien / tot : 0) * Math.min(1, m0[0] / (media(o) * 2.2)), golpe = k => fase + k * per, en = (a, i, j) => { let s = 0, n = 0; for (let t = Math.max(0, Math.round(i)); t < Math.min(nf, j); t++) { s += a[t]; n++; } return n ? s / n : 0; };
  // el uno del compás: donde pega el bombo y donde cambia la armonía
  const cg = []; for (let k = 0; k < nb; k++) { const c = new Float32Array(12); for (let q = Math.ceil(golpe(k) / 8); q < golpe(k + 1) / 8 && q < croma.length; q++) for (let i = 0; i < 12; i++) c[i] += croma[q][i]; const s = Math.hypot(...c) || 1; cg.push(c.map(y => y / s)); }
  const dc = (a, b) => { let s = 0; for (let i = 0; i < 12; i++) s += a[i] * b[i]; return 1 - s; }, uno = [0, 0, 0, 0], mb = media(bajo) || 1; let tc = 0; for (let k = 4; k < nb; k++) tc += dc(cg[k], cg[k - 1]); tc = tc / Math.max(1, nb - 4) || 1;
  for (let k = 4; k < nb; k++) uno[k % 4] += en(bajo, golpe(k) - 1, golpe(k) + 3) / mb * 0.35 + dc(cg[k], cg[k - 1]) / tc; const u = uno.indexOf(Math.max(...uno)), nc = Math.floor((nb - u) / 4), com = c => golpe(u + c * 4) / hz;
  // energía de cada compás y dónde cambia la canción de parte
  const E = [], G = [], C = []; for (let c = 0; c < nc; c++) { const a = golpe(u + c * 4), z = golpe(u + c * 4 + 4); E.push(Math.sqrt(en(ene, a, z))); G.push(Math.sqrt(en(grave, a, z))); const h = new Float32Array(12); for (let k = 0; k < 4; k++) if (cg[u + c * 4 + k]) for (let i = 0; i < 12; i++) h[i] += cg[u + c * 4 + k][i] / 4; C.push(h); }
  const alto = [...E].sort((a, b) => a - b)[Math.floor(nc * 0.8)] || 1, eg = [...G].sort((a, b) => a - b)[Math.floor(nc * 0.8)] || 1, e = E.map(y => y / alto), g = G.map(y => y / eg), nov = e.map((_, c) => { const a = Math.max(0, c - 4), z = Math.min(nc, c + 4); if (c < 1 || z - c < 2) return 0; const m = (v, i, j) => media(v.slice(i, j)), h = (i, j) => { const r = new Float32Array(12); for (let k = i; k < j; k++) for (let q = 0; q < 12; q++) r[q] += C[k][q]; const s = Math.hypot(...r) || 1; return r.map(y => y / s); }; return Math.abs(m(e, c, z) - m(e, a, c)) + 0.8 * Math.abs(m(g, c, z) - m(g, a, c)) + 1.5 * dc(h(a, c), h(c, z)); });
  const f8 = Array.from({ length: 8 }, (_, p) => { let s = 0; for (let c = p; c < nc; c += 8) s += nov[c] + 0.5 * (nov[c + 4] || 0); return s / Math.ceil((nc - p) / 8); }), frase = f8.indexOf(Math.max(...f8));
  // tono
  const T = new Float64Array(12); for (const c of croma) for (let i = 0; i < 12; i++) T[i] += c[i]; let tk = -9, tono = 0, menor = false; const mt = media(T), corr = (p, r) => { const mp = media(p); let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const q = T[(i + r) % 12] - mt, w = p[i] - mp; a += q * w; b += q * q; c += w * w; } return a / Math.sqrt(b * c || 1); };
  for (let r = 0; r < 12; r++) for (const [p, mn] of [[MAYOR, false], [MENOR, true]]) { const c = corr(p, r); if (c > tk) { tk = c; tono = r; menor = mn; } }
  const cam = ((menor ? (tono + 3) % 12 : tono) * 7 + 7) % 12 + 1;   // rueda de Camelot: 1–12, y la letra es mayor o menor
  // volumen medio de lo que suena fuerte, y dónde empieza y acaba de verdad
  const L = []; for (let t = 0; t + 34 < nf; t += 34) L.push(en(ene, t, t + 34)); const lm = mediana(L.filter(y => y > Math.max(...L) * 0.01)), vol = Math.sqrt(media(L.filter(y => y > lm * 0.3))); const um = lm * 0.004; let i0 = 0, i1 = L.length - 1; while (i0 < L.length && L[i0] < um) i0++; while (i1 > i0 && L[i1] < um * 2) i1--;
  return { secs, bpm, firme, per: per / hz, uno: com(0) + 0.055, nc, frase, e, g, nov, cam, menor, vol, ini: Math.max(0, i0 * 34 / hz - 0.05), fin: Math.min(secs, (i1 + 1) * 34 / hz) };
}
const compas = (a, c) => a.uno + c * 4 * a.per;

// ============================================================ decidir
const tonoLejos = (a, b) => { let d = Math.abs(a.cam - b.cam); d = Math.min(d, 12 - d); return d + (a.menor === b.menor ? 0 : d ? 1 : 0.3); };
/** Cuánto hay que acelerar o frenar b para que vaya con a (también vale al doble o a la mitad) */
function razon(a, b) { let m = 9, k = 1; for (const x of [1, 2, 0.5]) { const r = a.bpm / (b.bpm * x); if (Math.abs(Math.log(r)) < Math.abs(Math.log(m))) { m = r; k = x; } } return { r: m, k }; }
const energia = a => media(a.g) * 0.4 + media(a.e) * 0.2 + Math.min(1.5, a.bpm / 120) * 0.4;
function coste(a, b) { const { r, k } = razon(a, b), t = Math.abs(Math.log(r)) * 100; return Math.min(t, 18) * 0.5 + (k === 1 ? 0 : 1.5) + tonoLejos(a, b) * 0.8 + Math.abs(energia(a) - energia(b)) * 3 + (Math.min(a.firme, b.firme) < 0.45 ? 2 : 0); }
/** La primera se queda (es la que se presenta); las demás, en el orden que mejor enlace */
function ordena(as) {
  const n = as.length, r = as.map((_, i) => i); if (n < 4) return r; let m = 1e9, out = r;
  const prueba = (l, q, c) => { if (c >= m) return; if (!q.length) { m = c; out = l; return; } q.forEach((x, i) => prueba([...l, x], [...q.slice(0, i), ...q.slice(i + 1)], c + coste(as[l[l.length - 1]], as[x]))); };
  prueba([0], r.slice(1), 0); return out;
}
/** Por dónde entra: el primer compás con música, y el compás en el que arranca de verdad (la voz, el ritmo) */
function entrada(a) {
  let b0 = 0; while (b0 < a.nc && compas(a, b0) < a.ini - a.per * 0.5) b0++; let g = b0;
  for (let c = b0 + 1; c < Math.min(a.nc - 4, b0 + 33); c++) { const antes = media(a.e.slice(Math.max(b0, c - 4), c)), ga = media(a.g.slice(Math.max(b0, c - 4), c)); if ((a.e[c] > antes * 1.3 && a.e[c] > 0.6) || (a.g[c] > ga * 1.7 + 0.1 && a.g[c] > 0.55)) { g = c; break; } }
  return { b0, golpe: g };
}
/** Por dónde sale: en el cambio de frase que mejor pinta tiene del último tercio. No espera al final, pero tampoco la corta a medias */
function salida(a, desde) {
  let m = -1e9, x = null; const tope = Math.min(a.fin, a.secs), ideal = Math.min(tope * 0.84, desde + 215);
  for (let c = 0; c < a.nc; c++) {
    const t = compas(a, c); if (t < desde + Math.min(75, tope * 0.45) || t > tope + 0.3 || t < tope * 0.5) continue; const en = (c - a.frase + 80) % 8;
    const cae = media(a.e.slice(Math.max(0, c - 4), c)) - media(a.e.slice(c, c + 4)), p = (en === 0 ? 1.2 : en === 4 ? 0.5 : -1.5) + a.nov[c] * 1.6 + Math.max(0, cae) * 1.5 - Math.abs(t - ideal) / 28; if (p > m) { m = p; x = c; }
  }
  return x;
}
function enlace(a, b, desdeA) {
  const x = salida(a, desdeA), { r, k } = razon(a, b), en = entrada(b), firme = Math.min(a.firme, b.firme), salto = Math.abs(Math.log(r));
  if (x == null || firme < 0.3) { const f = x == null ? a.fin : compas(a, x); return { tipo: 'fundido', sale: Math.max(desdeA + 20, f), entra: b.ini }; }
  const lejos = tonoLejos(a, b), intro = en.golpe - en.b0;
  if (salto < 0.075 && firme > 0.62) {
    let L = intro >= 16 ? 16 : intro >= 8 ? 8 : 4; if (lejos > 2.5) L = Math.min(L, 4); if (salto > 0.045) L = Math.min(L, 8);
    const ca = k === 2 ? L * 0.5 : k === 0.5 ? L * 2 : L; while (L > 4 && compas(a, x - ca) < desdeA + 25) L >>= 1;
    const g = intro >= 4 ? en.golpe : en.b0 + L; return { tipo: 'mezcla', L, sale: compas(a, x), entra: compas(b, g - L), golpe: compas(b, g), r, k };
  }
  return { tipo: 'eco', sale: compas(a, x), entra: compas(b, intro >= 8 ? en.golpe - 4 : en.b0) };
}

// ============================================================ mezclar
/** Cambia el tempo sin cambiar el tono (trozos cortos que se solapan donde mejor encajan). v(t): velocidad en cada segundo de lo que sale */
function estira(x, ini, nOut, v) {
  const F = 2646, H = F / 2, B = 700, out = new Float32Array(nOut * 2), n = x.length / 2; let p = ini, prev = null;
  for (let o = 0; o < nOut; o += H) {
    let q = Math.round(p);
    if (prev != null) { let mj = -1e18, bq = q; for (const [paso, rad, c] of [[12, B, q], [2, 12, null]]) { const cc = c == null ? bq : c; for (let d = -rad; d <= rad; d += paso) { const s = cc + d; if (s < 0 || s + H >= n || prev + H >= n) continue; let a = 0, e = 1; for (let i = 0; i < H; i += 7) { const y = x[(s + i) * 2] + x[(s + i) * 2 + 1], z = x[(prev + i) * 2] + x[(prev + i) * 2 + 1]; a += y * z; e += y * y; } const m = a / Math.sqrt(e); if (m > mj) { mj = m; bq = s; } } } q = bq; }
    for (let i = 0; i < F && o + i < nOut; i++) { const s = q + i; if (s < 0 || s >= n) continue; const w = prev == null && i < H ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * (i < H ? i : F - i) / H); out[(o + i) * 2] += x[s * 2] * w; out[(o + i) * 2 + 1] += x[s * 2 + 1] * w; }
    prev = q + H; p += H * v(o / FS);
  }
  return { out, sigue: p };
}
/** Separa los graves del resto: es lo que se cambia de una a otra */
function graves(x, f = 190) {
  const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0, y = new Float32Array(x.length);
  for (let ch = 0; ch < 2; ch++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = ch; i < x.length; i += 2) { const v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } }
  return y;
}
const rampa = (p, a, b) => { const x = Math.max(0, Math.min(1, (p - a) / (b - a))); return x * x * (3 - 2 * x); };
const trozo = (x, a, n) => { const o = new Float32Array(n * 2), z = Math.min(x.length, (a + n) * 2); for (let i = Math.max(0, a * 2), j = i - a * 2; i < z; i++, j++) o[j] = x[i]; return o; };

async function monta({ canciones, voz, sale, sinOrden }, avisa) {
  // 1. oírlas todas
  const as = []; for (const c of canciones) { try { as.push({ ...analiza(await pcm(c.file, 11025, 1), 11025), c }); } catch (e) { avisa({ mal: c.k, error: e.message }); } } if (as.length < 2) throw new Error('no hay bastantes canciones');
  const or = sinOrden ? as.map((_, i) => i) : ordena(as), S = or.map(i => as[i]);
  // 2. decidir los enlaces
  const en = []; let desde = S[0].ini; for (let i = 0; i < S.length - 1; i++) { const x = enlace(S[i], S[i + 1], desde); en.push(x); desde = x.tipo === 'mezcla' ? x.golpe : x.entra; }
  if (voz && S[0].c.k !== canciones[0].k) voz = null;   // presentaba otra
  // 3. mezclar, escribiendo sobre la marcha
  const enc = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 's16le', '-ar', String(FS), '-ac', '2', '-i', '-', '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '160k', '-movflags', '+faststart', '-f', 'mp4', sale], { windowsHide: true }), fin = new Promise((s, x) => { enc.on('error', x); let t = ''; enc.stderr.on('data', d => { t += d; }); enc.on('close', c => c ? x(new Error('ffmpeg: ' + t.slice(0, 200))) : s()); }); enc.stdin.on('error', () => {}); enc.setMaxListeners(0); fin.catch(() => {});
  let escrito = 0; const vozP = voz ? await pcm(voz.file, FS, 1, voz.filtro) : null; let vozEn = 0;
  if (vozP) { const e = entrada(S[0]), g = compas(S[0], e.golpe) - S[0].ini, d = vozP.length / FS; vozEn = Math.round(FS * (g > d + 1 && g < d + 9 ? g - d - 0.25 : 0.9)); }   // si la intro da para ello, acaba de hablar justo cuando entra la canción
  const echa = async x => {
    const n = x.length, b = new Int16Array(n);
    for (let i = 0; i < n; i++) { let v = x[i]; if (vozP) { const t = escrito + (i >> 1), k = t - vozEn; const baja = 1 - 0.76 * rampa(k, -0.5 * FS, 0) * (1 - rampa(k, vozP.length - 0.1 * FS, vozP.length + 1.2 * FS)); if (baja < 1) v *= baja; if (k >= 0 && k < vozP.length) v += vozP[k] * 1.02; } v /= 32768; if (v > 0.8 || v < -0.8) { const s = Math.sign(v); v = s * (0.8 + 0.19 * Math.tanh((Math.abs(v) - 0.8) / 0.19)); } b[i] = v * 32767; }
    escrito += n / 2; if (!enc.stdin.write(Buffer.from(b.buffer))) await new Promise(r => { const f = () => { enc.stdin.off('drain', f); enc.off('close', f); r(); }; enc.stdin.on('drain', f); enc.on('close', f); });
  };
  const directo = async (x, a, z, gan) => { for (let p = a; p < z; p += FS * 4) { const t = trozo(x, p, Math.min(FS * 4, z - p)); for (let i = 0; i < t.length; i++) t[i] *= gan; await echa(t); } };
  const vref = mediana(S.map(s => s.vol)), gan = s => Math.max(0.5, Math.min(1.7, vref / s.vol)) * 0.92, marcas = [];
  let A = await pcm(S[0].c.file, FS, 2), pos = Math.round(S[0].ini * FS); marcas.push({ k: S[0].c.k, t: 0, off: S[0].ini, tipo: null });
  for (let i = 0; i < S.length; i++) {
    const a = S[i], gA = gan(a), x = en[i], m = marcas[i];
    if (!x) {   // la última: se sale en su sitio, bajando
      const c = salida(a, pos / FS), z = Math.min(A.length / 2, Math.round((c == null ? a.fin : Math.min(a.fin, compas(a, c) + 1)) * FS)), f = Math.min(z - pos, FS * 6); await directo(A, pos, z - f, gA); const t = trozo(A, z - f, f); for (let q = 0; q < t.length; q++) t[q] *= gA * Math.cos(Math.PI / 2 * (q >> 1) / f); await echa(t); m.sale = escrito / FS; m.fin = z / FS; break;
    }
    const b = S[i + 1], gB = gan(b), P = await pcm(b.c.file, FS, 2), sale_ = Math.round(x.sale * FS); let sig;
    if (x.tipo === 'mezcla') {
      const n = Math.round(x.L * 4 * b.per / x.r * FS), ini = Math.max(pos, sale_ - n); await directo(A, pos, ini, gA); m.sale = escrito / FS;
      const largo = Math.abs(x.r - 1) > 0.006 ? Math.round(16 * b.per * FS) : 0, R = x.r, { out: Bt, sigue } = estira(P, Math.round(x.entra * FS), n + largo, t => { const q = t * FS - n; return q < 0 ? R : R + (1 - R) * Math.min(1, q / Math.max(1, largo)); });
      const At = trozo(A, sale_ - n, n), al = graves(At), B1 = Bt.subarray(0, n * 2), bl = graves(B1), golpe = b.per * FS / n, o = new Float32Array(n * 2), mitad = 0.5;
      for (let q = 0; q < o.length; q++) { const p = (q >> 1) / n, fa = Math.cos(Math.PI / 2 * rampa(p, 0.5, 1)), fb = Math.sin(Math.PI / 2 * rampa(p, 0, 0.55)), ga = 1 - rampa(p, mitad - golpe * 0.5, mitad + golpe * 0.5), gb = 1 - ga; o[q] = gA * ((At[q] - al[q]) * fa + al[q] * ga) + gB * ((B1[q] - bl[q]) * fb + bl[q] * gb); }
      const t0 = escrito / FS; await echa(o); if (largo) { const r = Bt.subarray(n * 2); const y = Float32Array.from(r); for (let q = 0; q < y.length; q++) y[q] *= gB; await echa(y); }
      sig = Math.round(sigue); marcas.push({ k: b.c.k, t: t0 + n / FS * mitad, limpio: t0 + n / FS, off: sig / FS - (escrito / FS - (t0 + n / FS * mitad)), tipo: `mezcla ${x.L}`, bpm: [+a.bpm.toFixed(1), +b.bpm.toFixed(1)] }); m.fin = x.sale;
      // unir lo estirado con lo original sin que se note
      const u = 900, c1 = trozo(P, sig, u); pos = sig + u; { const fin_ = estira(P, sig, u, () => 1).out; for (let q = 0; q < c1.length; q++) c1[q] = gB * (c1[q] * 0.5 + fin_[q] * 0.5); } await echa(c1);
    } else if (x.tipo === 'eco') {
      await directo(A, pos, sale_, gA); m.sale = m.t < 0 ? 0 : escrito / FS; m.fin = x.sale; const d = Math.round(a.per * 0.75 * FS), cola = trozo(A, sale_ - d, d), n = d * 7, o = new Float32Array(n * 2), e = Math.round(x.entra * FS), Bt = trozo(P, e, n), cl = graves(cola, 350);
      for (let q = 0; q < cola.length; q++) cola[q] -= cl[q] * 0.9; for (let q = 0; q < o.length; q++) { const h = q >> 1, v = Math.floor(h / d), w = Math.min(1, Math.min(h % d, d - h % d) / 300); o[q] = gB * Bt[q] * Math.min(1, (h + 1) / 200) + gA * cola[q % cola.length] * 0.62 * Math.pow(0.56, v) * w; }
      const t0 = escrito / FS; await echa(o); pos = e + n; marcas.push({ k: b.c.k, t: t0, limpio: t0, off: e / FS, tipo: 'eco', bpm: [+a.bpm.toFixed(1), +b.bpm.toFixed(1)] });
    } else {
      const n = Math.min(FS * 5, Math.max(FS, sale_ - pos)); await directo(A, pos, sale_ - n, gA); m.sale = escrito / FS; m.fin = x.sale; const At = trozo(A, sale_ - n, n), r = Math.round(n * 0.35), e = Math.round(x.entra * FS), Bt = trozo(P, e, n - r), o = new Float32Array(n * 2);
      for (let q = 0; q < o.length; q++) { const h = q >> 1; o[q] = gA * At[q] * Math.cos(Math.PI / 2 * h / n) + (h >= r ? gB * Bt[q - r * 2] * Math.sin(Math.PI / 2 * Math.min(1, (h - r) / (n * 0.4))) : 0); }
      const t0 = escrito / FS; await echa(o); pos = e + n - r; marcas.push({ k: b.c.k, t: t0 + n / FS * 0.6, limpio: t0 + r / FS, off: x.entra + (n * 0.6 - r) / FS, tipo: 'fundido', bpm: [+a.bpm.toFixed(1), +b.bpm.toFixed(1)] });
    }
    A = P;
  }
  enc.stdin.end(); await fin; const d = y => Math.round(y * 1000) / 1000;
  return { secs: d(escrito / FS), marcas: marcas.map(m => ({ k: m.k, t: d(m.t), limpio: d(m.limpio ?? m.t), off: d(m.off), sale: d(m.sale), fin: d(m.fin), tipo: m.tipo, bpm: m.bpm })), habla: vozP ? d((vozEn + vozP.length) / FS) : 0, desde: vozP ? d(vozEn / FS) : 0 };
}

if (!isMainThread && require('worker_threads').workerData?.djmezcla) {
  parentPort.on('message', async t => { const malas = []; try { const r = await monta(t, x => malas.push(x)); parentPort.postMessage({ n: t.n, r, malas }); } catch (e) { parentPort.postMessage({ n: t.n, error: e.message, malas }); } });
}
// ============================================================ desde el servidor: un encargo detrás de otro
let hilo = null, nT = 0, quieto = null; const esp = new Map(); let cola = Promise.resolve();
function mezcla(t) {
  const p = cola.then(() => new Promise((s, x) => {
    clearTimeout(quieto); if (!hilo) { hilo = new Worker(__filename, { workerData: { djmezcla: 1 }, resourceLimits: { maxOldGenerationSizeMb: 512 } }); hilo.on('message', m => { const e = esp.get(m.n); if (!e) return; esp.delete(m.n); m.error ? e.x(new Error(m.error)) : e.s({ ...m.r, malas: m.malas }); }); const cae = e => { hilo = null; for (const q of esp.values()) q.x(e instanceof Error ? e : new Error('el hilo se ha cerrado')); esp.clear(); }; hilo.on('error', cae); hilo.on('exit', () => cae()); hilo.unref(); }
    const n = ++nT; esp.set(n, { s, x }); hilo.postMessage({ ...t, n });
  })).finally(() => { quieto = setTimeout(() => { if (hilo && !esp.size) { hilo.terminate(); hilo = null; } }, 60000); quieto.unref(); });
  cola = p.catch(() => {}); return p;
}
module.exports = { mezcla, cierra: () => { if (hilo) hilo.terminate(); hilo = null; }, analiza, enlace, ordena, entrada, salida, pcm, compas, razon, monta };
