// Modo DJ: mezcla de verdad. Oye cada canción (pulso, compás, frases, tono y energía), decide en qué orden y por dónde se pasa de una a otra,
// y saca un solo audio con todo ya mezclado, así suena seguido también con la pantalla bloqueada. Va en un proceso aparte para no frenar al servidor.
//
// Las reglas son las de cabina: de entre las que hay se cogen las que casan en pulso y en tono; se cambia en el principio de una frase; los golpes van
// clavados y el tempo pasa poco a poco del de una al de la otra; nunca dos bajos ni dos voces a la vez (se separa el ritmo del resto y se mezcla con eso);
// y si el pulso está lejos, no se fuerza: bucle que se va acortando hasta el tempo de la otra, subida, y entra de golpe en su mejor parte.
const { plazo, MOVIL } = require('./tiempos');
const os = require('os'), { spawn, fork } = require('child_process');
const FS = 44100;

// ============================================================ sacar el sonido de un archivo
function pcm(file, fs, canales, filtro) {
  return new Promise((s, x) => {
    const p = spawn('ffmpeg', ['-nostdin', '-v', 'error', ...(MOVIL ? ['-threads', '1'] : []), '-i', file, '-vn', ...(filtro ? ['-af', filtro] : []), '-t', '480', '-ac', String(canales), '-ar', String(fs), '-f', 's16le', '-'], { windowsHide: true }); let n = 0, b = Buffer.allocUnsafeSlow(Math.round(fs * canales * 2 * (MOVIL ? 200 : 260)));   // directo a su sitio: sin tener la canción tres veces en memoria
    p.stdout.on('data', d => { if (n + d.length > b.length) { const z = Buffer.allocUnsafeSlow(Math.ceil((n + d.length) * 1.3 / 4) * 4); b.copy(z, 0, 0, n); b = z; } d.copy(b, n); n += d.length; }); p.on('error', x); p.stderr.resume();
    p.on('close', c => { if (c || n < 4000) return x(new Error('no se puede leer el audio')); s(new Int16Array(b.buffer, b.byteOffset, (n & ~3) / 2)); });
  });
}

/** En un móvil, un descanso tras cada rato de trabajo: tarda más, pero no se calienta ni deja sin aire al servidor */
let ultimo = Date.now();
async function respira() { if (!MOVIL) return; if (global.gc) global.gc(); const d = Date.now() - ultimo; await new Promise(r => setTimeout(r, Math.min(3000, d * 0.6))); ultimo = Date.now(); }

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
  bpm = 60 * hz / per;
  // ¿va clavada de principio a fin? por trozos, los golpes tienen que caer en el mismo sitio
  const mo = media(o) || 1; let bien = 0, tot = 0; for (let a = 0; a + per * 16 < nf; a += Math.floor(per * 16)) { const [f1, f2] = rejilla(per, a, Math.floor(a + per * 16)); if (f1 < mo * 1.3) continue; tot++; let d = Math.abs(f2 - fase) % per; d = Math.min(d, per - d); if (d < Math.max(2.5, per * 0.07)) bien++; }
  const firme = tot ? bien / tot : 0; let Gf = [];
  if (firme > 0.9) for (let t = fase; t < nf - 2; t += per) Gf.push(t);
  else {   // tocada a mano (o cambia de tempo): se le siguen los golpes uno a uno
    let sd = 0; for (const x of o) sd += (x - mo) ** 2; sd = Math.sqrt(sd / nf) || 1; const D = new Float32Array(nf), Z = new Int32Array(nf).fill(-1), a = Math.round(per / 2), z = Math.round(per * 2), pen = new Float32Array(z + 1); for (let d = a; d <= z; d++) pen[d] = 90 * Math.log(d / per) ** 2;
    for (let t = 0; t < nf; t++) { let m = 0, q = -1; for (let d = a; d <= z && d <= t; d++) { const v = D[t - d] - pen[d]; if (v > m) { m = v; q = t - d; } } D[t] = o[t] / sd + m; Z[t] = q; }
    let t = nf - 1; for (let k = nf - 1; k > nf - 1 - per * 2 && k > 0; k--) if (D[k] > D[t]) t = k; for (; t >= 0; t = Z[t]) Gf.push(t); Gf.reverse();
    Gf = Gf.map((x, i) => i > 1 && i < Gf.length - 2 ? (Gf[i - 2] + Gf[i - 1] * 2 + x * 3 + Gf[i + 1] * 2 + Gf[i + 2]) / 9 : x);
  }
  const nb = Gf.length - 1; if (nb < 40) throw new Error('muy corta'); { let s = 0; for (const t of Gf) { const i = Math.round(t); s += Math.max(o[i] || 0, o[i - 1] || 0, o[i + 1] || 0); } var pulso = s / Gf.length / mo; }
  const golpe = k => k < 0 ? Gf[0] + k * per : k > nb ? Gf[nb] + (k - nb) * per : Gf[k], en = (a, i, j) => { let s = 0, n = 0; for (let t = Math.max(0, Math.round(i)); t < Math.min(nf, j); t++) { s += a[t]; n++; } return n ? s / n : 0; };
  // ¿se oye claro dónde cae el golpe? si pega más a contratiempo, es que era medio golpe después
  const pega = d => { let s = 0; for (let k = 0; k < nb; k++) { const t = golpe(k) + d * (golpe(k + 1) - golpe(k)); s += en(bajo, t - 1, t + 3) / mbj + 1.5 * en(flujo, t - 1, t + 3) / mfl; } return s / nb; }, mbj = media(bajo) || 1, mfl = media(flujo) || 1; let pg = [0, 0.25, 0.5, 0.75].map(pega);
  if (pg[2] > pg[0] * 1.08) { Gf = Gf.slice(0, -1).map((t, i) => (t + Gf[i + 1]) / 2); pg = [pg[2], pg[3], pg[0], pg[1]]; } const claro = pg[0] / Math.max(pg[1], pg[3], pg[2] * 0.9);
  // el uno del compás: donde pega el bombo y donde cambia la armonía
  const cg = []; for (let k = 0; k < nb; k++) { const c = new Float32Array(12); for (let q = Math.ceil(golpe(k) / 8); q < golpe(k + 1) / 8 && q < croma.length; q++) for (let i = 0; i < 12; i++) c[i] += croma[q][i]; const s = Math.hypot(...c) || 1; cg.push(c.map(y => y / s)); }
  const dc = (a, b) => { let s = 0; for (let i = 0; i < 12; i++) s += a[i] * b[i]; return 1 - s; }, uno = [0, 0, 0, 0], mb = media(bajo) || 1; let tc = 0; for (let k = 4; k < nb; k++) tc += dc(cg[k], cg[k - 1]); tc = tc / Math.max(1, nb - 4) || 1;
  for (let k = 4; k < nb; k++) uno[k % 4] += en(bajo, golpe(k) - 1, golpe(k) + 3) / mb * 0.35 + dc(cg[k], cg[k - 1]) / tc; const u = uno.indexOf(Math.max(...uno)), nc = Math.floor((nb - u) / 4);
  // energía de cada compás y dónde cambia la canción de parte
  const E = [], G = [], C = []; for (let c = 0; c < nc; c++) { const a = golpe(u + c * 4), z = golpe(u + c * 4 + 4); E.push(Math.sqrt(en(ene, a, z))); G.push(Math.sqrt(en(grave, a, z))); const h = new Float32Array(12); for (let k = 0; k < 4; k++) if (cg[u + c * 4 + k]) for (let i = 0; i < 12; i++) h[i] += cg[u + c * 4 + k][i] / 4; C.push(h); }
  const alto = [...E].sort((a, b) => a - b)[Math.floor(nc * 0.8)] || 1, eg = [...G].sort((a, b) => a - b)[Math.floor(nc * 0.8)] || 1, e = E.map(y => y / alto), g = G.map(y => y / eg), nov = e.map((_, c) => { const a = Math.max(0, c - 4), z = Math.min(nc, c + 4); if (c < 1 || z - c < 2) return 0; const m = (v, i, j) => media(v.slice(i, j)), h = (i, j) => { const r = new Float32Array(12); for (let k = i; k < j; k++) for (let q = 0; q < 12; q++) r[q] += C[k][q]; const s = Math.hypot(...r) || 1; return r.map(y => y / s); }; return Math.abs(m(e, c, z) - m(e, a, c)) + 0.8 * Math.abs(m(g, c, z) - m(g, a, c)) + 1.5 * dc(h(a, c), h(c, z)); });
  const f8 = Array.from({ length: 8 }, (_, p) => { let s = 0; for (let c = p; c < nc; c += 8) s += nov[c] + 0.5 * (nov[c + 4] || 0); return s / Math.ceil((nc - p) / 8); }), frase = f8.indexOf(Math.max(...f8));
  // tono
  const T = new Float64Array(12), Nk = 8192, rk = new Float64Array(Nk), ik = new Float64Array(Nk), picos = []; for (let a = 0; a + Nk < x.length; a += Nk * 2) {
    for (let i = 0; i < Nk; i++) { rk[i] = x[a + i] / 32768 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / Nk)); ik[i] = 0; } fft(rk, ik); const m = k => Math.hypot(rk[k], ik[k]); let s = 0; const l = [];
    for (let k = Math.ceil(90 * Nk / fs); k < 1500 * Nk / fs; k++) { const y = m(k), p = m(k - 1), n = m(k + 1); if (y > p && y >= n) { const d = 0.5 * (p - n) / (p - 2 * y + n || 1); l.push([12 * Math.log2((k + d) * fs / Nk / 440), Math.sqrt(y)]); s += y; } } if (s > 0) { l.sort((p, q) => q[1] - p[1]); picos.push(...l.slice(0, 24)); } }
  let ca = 0, sa = 0; for (const [n, w] of picos) { ca += w * Math.cos(2 * Math.PI * n); sa += w * Math.sin(2 * Math.PI * n); } const afina = Math.atan2(sa, ca) / (2 * Math.PI); for (const [n, w] of picos) { const q = Math.round(n - afina), d = Math.abs(n - afina - q); if (d < 0.3) T[((q + 9) % 12 + 12) % 12] += w * (1 - d); }
  let tk = -9, tono = 0, menor = false; const mt = media(T), corr = (p, r) => { const mp = media(p); let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const q = T[(i + r) % 12] - mt, w = p[i] - mp; a += q * w; b += q * q; c += w * w; } return a / Math.sqrt(b * c || 1); };
  for (let r = 0; r < 12; r++) for (const [p, mn] of [[MAYOR, false], [MENOR, true]]) { const c = corr(p, r); if (c > tk) { tk = c; tono = r; menor = mn; } }
  const cam = ((menor ? (tono + 3) % 12 : tono) * 7 + 7) % 12 + 1;   // rueda de Camelot: 1–12, y la letra es mayor o menor
  // volumen medio de lo que suena fuerte, y dónde empieza y acaba de verdad
  const L = []; for (let t = 0; t + 34 < nf; t += 34) L.push(en(ene, t, t + 34)); const lm = mediana(L.filter(y => y > Math.max(...L) * 0.01)), vol = Math.sqrt(media(L.filter(y => y > lm * 0.3))); const um = lm * 0.004; let i0 = 0, i1 = L.length - 1; while (i0 < L.length && L[i0] < um) i0++; while (i1 > i0 && L[i1] < um * 2) i1--;
  return { secs, bpm, firme, pulso, claro, per: per / hz, G: Float64Array.from(Gf, t => t / hz + 0.055), u, nc, tk, frase, e, g, nov, cam, menor, vol, ini: Math.max(0, i0 * 34 / hz - 0.05), fin: Math.min(secs, (i1 + 1) * 34 / hz) };
}
/** El segundo en el que cae un golpe (vale medio golpe, y antes o después de la canción) */
const golpeEn = (a, i) => { const n = a.G.length - 1; if (i <= 0) return a.G[0] + i * a.per; if (i >= n) return a.G[n] + (i - n) * a.per; const k = Math.floor(i), r = i - k; return a.G[k] * (1 - r) + a.G[k + 1] * r; };
const compas = (a, c) => golpeEn(a, a.u + c * 4);
const perEn = (a, i) => (golpeEn(a, i + 8) - golpeEn(a, i - 8)) / 16;

// ============================================================ decidir
const tonoLejos = (a, b) => { let d = Math.abs(a.cam - b.cam); d = Math.min(d, 12 - d); return d + (a.menor === b.menor ? 0 : d ? 1 : 0.3); };
/** Cuánto hay que acelerar o frenar b para que vaya con a (también vale al doble o a la mitad) */
function razon(pa, pb) { let m = 9, k = 1; for (const x of [1, 2, 0.5]) { const r = pb / pa / x; if (Math.abs(Math.log(r)) < Math.abs(Math.log(m))) { m = r; k = x; } } return { r: m, k, salto: Math.abs(Math.log(m)) }; }
const TOPE = 0.15, late = a => a.pulso > 1.7, clava = a => late(a) && a.claro > 1.12;
const energia = a => media(a.g) * 0.4 + media(a.e) * 0.2 + Math.min(1.5, a.bpm / 120) * 0.4;
function coste(a, b) { const { salto, k } = razon(a.per, b.per), t = salto * 100, casa = salto <= TOPE && clava(a) && clava(b); return (casa ? t * 0.35 : 9 + Math.min(t, 40) * 0.08) + (k === 1 ? 0 : 1.5) + Math.min(tonoLejos(a, b), 5) * (casa ? 1.5 : 0.4) + Math.abs(energia(a) - energia(b)) * 3 + (late(a) && late(b) ? 0 : 4); }
/** La primera se queda (es la que se presenta); de las demás se cogen las que mejor enlacen, en su mejor orden */
function ordena(as, n = as.length, fija = 1) {
  n = Math.min(n, as.length); const C = as.map(a => as.map(b => coste(a, b))); let m = 1e9, out = as.slice(0, n).map((_, i) => i);
  const prueba = (l, c) => { if (c >= m) return; if (l.length === n) { m = c; out = l; return; } const u = l[l.length - 1]; as.map((_, i) => i).filter(i => !l.includes(i)).sort((x, y) => C[u][x] - C[u][y]).slice(0, 7).forEach(i => prueba([...l, i], c + C[u][i])); };
  prueba(fija > 1 && as.length > 1 ? [0, 1] : [0], 0); return out;
}
/** Por dónde entra: el primer compás con música, y el compás en el que arranca de verdad (la voz, el ritmo) */
function entrada(a) {
  let b0 = 0; while (b0 < a.nc && compas(a, b0) < a.ini - a.per * 0.5) b0++; let g = b0;
  for (let c = b0 + 1; c < Math.min(a.nc - 4, b0 + 33); c++) { const antes = media(a.e.slice(Math.max(b0, c - 4), c)), ga = media(a.g.slice(Math.max(b0, c - 4), c)); if ((a.e[c] > antes * 1.3 && a.e[c] > 0.6) || (a.g[c] > ga * 1.7 + 0.1 && a.g[c] > 0.55)) { g = c; break; } }
  return { b0, golpe: g };
}
/** Por dónde sale: en el cambio de parte que mejor pinta tiene, a los dos minutos y pico. Una sesión no espera al final de cada canción */
function salida(a, desde, cola = 0) {
  let m = -1e9, x = null; const tope = Math.min(a.fin, a.secs), ideal = Math.min(tope * 0.82, desde + 135);
  for (let c = 0; c < a.nc; c++) {
    const t = compas(a, c); if (t < desde + Math.min(70, (tope - desde) * 0.45) || compas(a, c + cola) > tope + 0.3) continue; const en = (c - a.frase + 80) % 8;
    const cae = media(a.e.slice(Math.max(0, c - 4), c)) - media(a.e.slice(c, c + 4)), p = (en === 0 ? 1.2 : en === 4 ? 0.5 : -1.5) + a.nov[c] * 1.6 + Math.max(0, cae) * 1.5 - Math.abs(t - ideal) / 22; if (p > m) { m = p; x = c; }
  }
  return x;
}
function enlace(a, b, desdeA, van = []) {
  const en = entrada(b);
  if (!late(a) || !late(b)) { const x = salida(a, desdeA); return { tipo: 'fundido', sale: x == null ? a.fin : Math.min(a.fin, compas(a, x) + 3), entra: b.ini, desde: b.ini + 3 }; }
  const lejos = tonoLejos(a, b); let L = 8; if (lejos <= 1.3 && Math.max(a.bpm, b.bpm) > 112 && Math.min(a.bpm, b.bpm) > 84) L = 16;
  if (!clava(a) || !clava(b)) L = 0;
  for (; L >= 4; L >>= 1) {
    const x = salida(a, desdeA, L / 2); if (x == null) continue; let g = en.golpe; const pa = perEn(a, a.u + x * 4);
    let { r, k, salto } = razon(pa, perEn(b, b.u + g * 4 + 16)); if (salto > TOPE) break; const m = L * 2, mb = m / k;   // golpes a cada lado del cambio, los de a y los de b
    if (g * 4 < mb + en.b0 * 4) { const min = en.b0 + Math.ceil(mb / 4); g = min; let q = -1; for (let c = min; c < min + 9 && c < b.nc - 8; c++) { const p = b.nov[c] + ((c - b.frase + 80) % 8 === 0 ? 0.35 : 0) - (c - min) * 0.03; if (p > q) { q = p; g = c; } } if (compas(b, g) - b.ini > 30 && L > 4) continue; }
    return { tipo: 'mezcla', L, m, k, r, casa: lejos <= 1.3, ia: a.u + x * 4, ib: b.u + g * 4, pa, pb: perEn(b, b.u + g * 4 + mb) , desde: golpeEn(b, b.u + g * 4) };
  }
  const x = salida(a, desdeA) ?? Math.max(0, a.nc - 2); return { tipo: van[van.length - 1] === 'bucle' && van[van.length - 2] !== 'freno' ? 'freno' : 'bucle', ia: a.u + x * 4, ib: b.u + en.golpe * 4, desde: golpeEn(b, b.u + en.golpe * 4) };
}

// ============================================================ mezclar
/** Cambia el tempo sin cambiar el tono (trozos cortos que se solapan donde mejor encajan). de(t): el segundo de la canción que toca en cada segundo de lo que sale */
function estira(x, nOut, de) {
  const H = 1323, F = H * 2, B = 420, out = new Float32Array(nOut * 2), n = x.length / 2; let prev = null, q = 0;
  for (let o = 0; o < nOut; o += H) {
    q = Math.round(de(o / FS) * FS);
    if (prev != null) { let mj = -1e18, bq = q; for (const [paso, rad, c] of [[12, B, q], [2, 12, null]]) { const cc = c == null ? bq : c; for (let d = -rad; d <= rad; d += paso) { const s = cc + d; if (s < 0 || s + H >= n || prev + H >= n) continue; let a = 0, e = 1; for (let i = 0; i < H; i += 7) { const y = x[(s + i) * 2] + x[(s + i) * 2 + 1], z = x[(prev + i) * 2] + x[(prev + i) * 2 + 1]; a += y * z; e += y * y; } const m = a / Math.sqrt(e) * (1 - Math.abs(s - q) / B * 0.1); if (m > mj) { mj = m; bq = s; } } } q = bq; }
    for (let i = 0; i < F && o + i < nOut; i++) { const s = q + i; if (s < 0 || s >= n) continue; const w = prev == null && i < H ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * (i < H ? i : F - i) / H); out[(o + i) * 2] += x[s * 2] * w; out[(o + i) * 2 + 1] += x[s * 2 + 1] * w; }
    prev = q + H;
  }
  return out;
}
/** Un filtro que quita graves, con la frecuencia que se le diga en cada momento (p va de 0 a 1) */
function corta(x, fr, pasaBajo = false, Q = 0.75) {
  const y = new Float32Array(x.length), n = x.length / 2, st = [[0, 0, 0, 0], [0, 0, 0, 0]]; let b0, b1, b2, a1, a2;
  for (let i = 0; i < n; i++) {
    if (i % 64 === 0) { const f = typeof fr === 'function' ? fr(i / n) : fr; if (i === 0 || typeof fr === 'function') { const w = 2 * Math.PI * Math.min(18000, f) / FS, c = Math.cos(w), al = Math.sin(w) / 2 / Q, a0 = 1 + al; if (pasaBajo) { b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; } else { b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; } a1 = -2 * c / a0; a2 = (1 - al) / a0; } }
    for (let ch = 0; ch < 2; ch++) { const s = st[ch], v = x[i * 2 + ch], z = b0 * v + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]; s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = z; y[i * 2 + ch] = z; }
  }
  return y;
}
/** Mediana que se va moviendo: guarda la ventana ordenada, así no hay que ordenarla cada vez */
function medianas(v, o, paso, n, out, R = 8) {
  const w = []; const mete = y => { let i = w.length; w.push(y); while (i > 0 && w[i - 1] > y) { w[i] = w[i - 1]; i--; } w[i] = y; };
  for (let i = 0; i < Math.min(R, n); i++) mete(v[o + i * paso]);
  for (let i = 0; i < n; i++) { if (i + R < n) mete(v[o + (i + R) * paso]); if (i - R - 1 >= 0) w.splice(w.indexOf(v[o + (i - R - 1) * paso]), 1); out[o + i * paso] = w[w.length >> 1]; }
}
/** Separa el ritmo (lo que pega) de lo que suena sostenido: voces, acordes… Así se pueden juntar dos canciones sin que se pisen */
function separa(x) {
  const N = 2048, H = 1024, K = N / 2 + 1, n = x.length / 2, nf = Math.ceil(n / H) + 1, re = new Float64Array(N), im = new Float64Array(N), v = new Float64Array(N), mg = new Float32Array(nf * K), h = new Float32Array(nf * K), p = new Float32Array(nf * K), rit = new Float32Array(x.length); for (let i = 0; i < N; i++) v[i] = Math.sin(Math.PI * (i + 0.5) / N);
  const lee = t => { const o = (t - 1) * H; for (let i = 0; i < N; i++) { const s = o + i; if (s < 0 || s >= n) re[i] = im[i] = 0; else { re[i] = x[s * 2] * v[i]; im[i] = x[s * 2 + 1] * v[i]; } } fft(re, im); };
  for (let t = 0; t < nf; t++) { lee(t); for (let k = 0; k < K; k++) { const j = (N - k) % N; mg[t * K + k] = Math.sqrt(re[k] ** 2 + im[k] ** 2 + re[j] ** 2 + im[j] ** 2); } }
  for (let k = 0; k < K; k++) medianas(mg, k, K, nf, h); for (let t = 0; t < nf; t++) medianas(mg, t * K, 1, K, p);
  for (let t = 0; t < nf; t++) { lee(t); for (let k = 0; k < K; k++) { const a = p[t * K + k] ** 2, b = (h[t * K + k] * 1.3) ** 2, m = a / (a + b + 1e-9), j = (N - k) % N; re[k] *= m; im[k] *= m; if (j !== k) { re[j] *= m; im[j] *= m; } } for (let k = 0; k < N; k++) im[k] = -im[k]; fft(re, im); const o = (t - 1) * H; for (let i = 0; i < N; i++) { const s = o + i; if (s >= 0 && s < n) { rit[s * 2] += re[i] / N * v[i]; rit[s * 2 + 1] -= im[i] / N * v[i]; } } }
  const res = new Float32Array(x.length); for (let i = 0; i < x.length; i++) res[i] = x[i] - rit[i]; return [rit, res];
}
const rampa = (p, a, b) => { const x = Math.max(0, Math.min(1, (p - a) / (b - a))); return x * x * (3 - 2 * x); };
const trozo = (x, a, n) => { const o = new Float32Array(n * 2), z = Math.min(x.length, (a + n) * 2); for (let i = Math.max(0, a * 2), j = i - a * 2; i < z; i++, j++) o[j] = x[i]; return o; };
/** Los segundos de cada golpe cuando el tempo va pasando de pa a pb */
function reloj(n, pa, pb) { const g = [0]; for (let j = 0; j < n; j++) g.push(g[j] + pa * Math.pow(pb / pa, rampa((j + 0.5) / n, 0, 1))); return g; }
const enReloj = g => { let j = 0; return t => { while (j < g.length - 2 && t >= g[j + 1]) j++; while (j > 0 && t < g[j]) j--; return j + (t - g[j]) / (g[j + 1] - g[j]); }; };

function ruido(n) { const r = new Float32Array(n * 2); let z = 1; for (let q = 0; q < r.length; q++) { z = (z * 16807) % 2147483647; r[q] = (z / 1073741823.5 - 1) * 32768; } return r; }
/** El soplido que va subiendo justo antes de un cambio */
function sube(n) { const r = corta(corta(ruido(n), p => 300 * Math.pow(22, p), false, 1.6), p => 1200 * Math.pow(11, p), true, 1.2); for (let q = 0; q < r.length; q++) r[q] *= ((q >> 1) / n) ** 2; return r; }
const oidas = new Map();   // lo que ya se ha oído no se vuelve a analizar
async function oye(file) { let a = oidas.get(file); if (!a) { a = analiza(await pcm(file, 11025, 1), 11025); await respira(); oidas.set(file, a); if (oidas.size > 250) oidas.delete(oidas.keys().next().value); } return a; }

async function monta({ canciones, voz, sale, cuantas, puente, fija }, avisa) {
  // 1. oírlas todas y quedarse con las que casan
  const as = []; for (const c of canciones) { try { as.push({ ...await oye(c.file), c }); } catch (e) { avisa({ mal: c.k, error: e.message }); } } if (as.length < 2) throw new Error('no hay bastantes canciones');
  const S = ordena(as, cuantas || as.length, fija === 2 && as[1].c.k === canciones[1].k ? 2 : 1).map(i => as[i]);
  // 2. decidir los enlaces
  const ini0 = puente && S[0].c.k === canciones[0].k ? Math.max(S[0].ini, Math.min(+puente.en || 0, S[0].fin - 45)) : S[0].ini; if (puente && (S[0].c.k !== canciones[0].k || +puente.en > S[0].fin - 45)) throw new Error('la de antes ya no da para enlazar');
  const en = []; let desde = ini0; for (let i = 0; i < S.length - 1; i++) { const x = enlace(S[i], S[i + 1], desde, en.map(e => e.tipo)); en.push(x); desde = x.desde; }
  if (voz && S[0].c.k !== canciones[0].k) voz = null;   // presentaba otra
  // 3. mezclar, escribiendo sobre la marcha
  const enc = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 's16le', '-ar', String(FS), '-ac', '2', '-i', '-', '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', sale], { windowsHide: true }), fin = new Promise((s, x) => { enc.on('error', x); let t = ''; enc.stderr.on('data', d => { t += d; }); enc.on('close', c => c ? x(new Error('ffmpeg: ' + t.slice(0, 200))) : s()); }); enc.stdin.on('error', () => {}); enc.setMaxListeners(0); fin.catch(() => {});
  let escrito = 0; const vozP = voz ? await pcm(voz.file, FS, 1, voz.filtro) : null; let vozEn = 0;
  if (vozP && puente) vozEn = 1e15;   // se sabe cuando entra la segunda
  else if (vozP) { const e = entrada(S[0]), g = compas(S[0], e.golpe) - S[0].ini, d = vozP.length / FS; vozEn = Math.round(FS * (g > d + 1 && g < d + 9 ? g - d - 0.25 : 0.9)); }   // si la intro da para ello, acaba de hablar justo cuando entra la canción
  const echa = async x => {
    const n = x.length, b = new Int16Array(n);
    for (let i = 0; i < n; i++) { let v = x[i]; if (vozP) { const t = escrito + (i >> 1), k = t - vozEn; const baja = 1 - 0.76 * rampa(k, -0.5 * FS, 0) * (1 - rampa(k, vozP.length - 0.1 * FS, vozP.length + 1.2 * FS)); if (baja < 1) v *= baja; if (k >= 0 && k < vozP.length) v += vozP[k] * 1.02; } v /= 32768; if (v > 0.7 || v < -0.7) { const s = Math.sign(v); v = s * (0.7 + 0.2 * Math.tanh((Math.abs(v) - 0.7) / 0.2)); } b[i] = v * 32767; }
    escrito += n / 2; if (!enc.stdin.write(Buffer.from(b.buffer))) await new Promise(r => { const f = () => { enc.stdin.off('drain', f); enc.off('close', f); r(); }; enc.stdin.on('drain', f); enc.on('close', f); });
  };
  const directo = async (x, a, z, gan) => { for (let p = a; p < z; p += FS * 4) { const t = trozo(x, p, Math.min(FS * 4, z - p)); for (let i = 0; i < t.length; i++) t[i] *= gan; await echa(t); await respira(); } };
  const vref = mediana(S.map(s => s.vol)), gan = s => Math.max(0.5, Math.min(1.7, vref / s.vol)) * 0.84, marcas = [], seg = () => escrito / FS;
  let A = await pcm(S[0].c.file, FS, 2), pos = Math.round(ini0 * FS); marcas.push({ k: S[0].c.k, t: 0, limpio: 0, off: ini0, tipo: null });
  for (let i = 0; i < S.length; i++) {
    const a = S[i], gA = gan(a), x = en[i], m = marcas[i];
    if (!x) {   // la última: se sale en su sitio, bajando
      const c = salida(a, pos / FS), z = Math.min(A.length / 2, Math.round((c == null ? a.fin : Math.min(a.fin, compas(a, c) + 1)) * FS)), f = Math.min(z - pos, FS * 6); await directo(A, pos, z - f, gA); const t = corta(trozo(A, z - f, f), p => 20 * Math.pow(30, p * p)); for (let q = 0; q < t.length; q++) t[q] *= gA * Math.cos(Math.PI / 2 * (q >> 1) / f); await echa(t); m.sale = seg(); m.fin = z / FS; break;
    }
    const b = S[i + 1], gB = gan(b), P = await pcm(b.c.file, FS, 2), bpm = [+(60 / perEn(a, x.ia || 40)).toFixed(1), +(60 / perEn(b, x.ib || 40)).toFixed(1)];
    if (x.tipo === 'mezcla') {
      // los golpes de las dos, uno encima de otro, con el tempo pasando del de a al de b; a mitad cambia la frase: ahí se cambian los bajos y la voz
      const M = x.m * 2, g = reloj(M, x.pa, x.pb * 1 / x.k), n = Math.round(g[M] * FS), ea = enReloj(g), eb = enReloj(g), ini = golpeEn(a, x.ia - x.m), sB = golpeEn(b, x.ib + x.m / x.k), sw = g[x.m] / g[M], gp = (g[x.m] - g[x.m - 1]) / g[M];
      await directo(A, pos, Math.round(ini * FS), gA); m.sale = seg(); m.fin = golpeEn(a, x.ia + x.m);
      const Ax = estira(A, n, t => golpeEn(a, x.ia - x.m + ea(t))), Bx = estira(P, n, t => golpeEn(b, x.ib + (eb(t) - x.m) / x.k)), al = corta(Ax, 190, true, 0.707), bl = corta(Bx, 190, true, 0.707), [ar, as_] = separa(Ax.map((v, q) => v - al[q])), [br, bs] = separa(Bx.map((v, q) => v - bl[q]));
      const ta = new Float32Array(n * 2), o = new Float32Array(n * 2), hB = x.casa ? 0.2 : sw - gp * 2, hA = x.casa ? 0.92 : sw + gp * 3;
      for (let q = 0; q < o.length; q++) { const p = (q >> 1) / n; ta[q] = ar[q] * (1 - rampa(p, sw, 1)) + as_[q] * (1 - rampa(p, sw - gp, hA)); }
      const tf = corta(ta, p => p < sw ? 30 : 30 * Math.pow(30, (p - sw) / (1 - sw)));
      for (let q = 0; q < o.length; q++) { const p = (q >> 1) / n, ga = 1 - rampa(p, sw - gp * 0.5, sw), gb = rampa(p, sw - gp * 0.25, sw + gp * 0.05); o[q] = gA * (tf[q] + al[q] * ga) + gB * (br[q] * (0.95 * rampa(p, 0, sw * 0.5) + 0.05 * rampa(p, sw * 0.5, sw)) + bs[q] * (x.casa ? 0.55 * rampa(p, hB, sw * 0.9) + 0.45 * rampa(p, sw - gp, sw) : rampa(p, hB, sw)) + bl[q] * gb); }
      const su = Math.round(g[x.m] * FS), s0 = Math.round(g[x.m - Math.min(8, x.m)] * FS), rs = sube(su - s0), nd = Math.min(n - su, FS); for (let h = 0; h < rs.length; h++) o[s0 * 2 + h] += rs[h] * 0.055; const pl = corta(ruido(nd), 5200); for (let h = 0; h < nd; h++) { const v = 0.06 * Math.exp(-h / FS * 6); o[(su + h) * 2] += pl[h * 2] * v; o[(su + h) * 2 + 1] += pl[h * 2 + 1] * v; }
      const t0 = seg(); await echa(o); const u = 900, sig = Math.round(sB * FS), c1 = trozo(P, sig, u); for (let q = 0; q < c1.length; q++) c1[q] *= gB; pos = sig + u;
      const ts = t0 + g[x.m]; marcas.push({ k: b.c.k, t: ts, limpio: seg(), off: sB - (seg() - ts), salto: Math.max(m.sale, ts - (g[x.m] - g[Math.max(0, x.m - 8)])), tipo: `mezcla ${x.L}`, bpm, tono: x.casa }); await echa(c1);
    } else if (x.tipo === 'fundido') {
      const sale_ = Math.round(x.sale * FS), n = Math.min(FS * 7, Math.max(FS, sale_ - pos)); await directo(A, pos, sale_ - n, gA); m.sale = seg(); m.fin = x.sale; const At = corta(trozo(A, sale_ - n, n), p => 20 * Math.pow(25, p)), r = Math.round(n * 0.25), e = Math.round(x.entra * FS), Bt = trozo(P, e, n - r), o = new Float32Array(n * 2);
      for (let q = 0; q < o.length; q++) { const h = q >> 1; o[q] = gA * At[q] * Math.cos(Math.PI / 2 * h / n) + (h >= r ? gB * Bt[q - r * 2] * Math.sin(Math.PI / 2 * Math.min(1, (h - r) / (n * 0.5))) : 0); }
      const t0 = seg(); await echa(o); pos = e + n - r; marcas.push({ k: b.c.k, t: t0 + n / FS * 0.6, limpio: seg(), off: x.entra + (n * 0.6 - r) / FS, salto: t0, tipo: 'fundido', bpm });
    } else {
      // el pulso está lejos: con el último compás se hace un bucle cada vez más corto que llega al tempo de la otra (o se frena el disco), sube, un hueco, y entra en su mejor parte
      const pa = perEn(a, x.ia), pb = perEn(b, x.ib + 8), { k } = razon(pa, pb), xs = Math.round(golpeEn(a, x.ia) * FS), freno = x.tipo === 'freno', M = freno ? 4 : 8, g = reloj(M, pa, freno ? pa : pb / k), n = Math.round(g[M] * FS), W = new Float32Array(n * 2), en_ = golpeEn(a, x.ia - 4), pon = (j0, j1, sr) => { const t0 = j0 | 0, o0 = Math.round((g[t0] + (g[Math.min(M, t0 + 1)] - g[t0]) * (j0 - t0)) * FS), t1 = j1 | 0, o1 = Math.min(n, Math.round((g[t1] + ((g[t1 + 1] ?? g[t1]) - g[t1]) * (j1 - t1)) * FS)), s0 = Math.round(sr * FS); for (let h = 0; h < o1 - o0; h++) { const w = Math.min(1, h / 130, (o1 - o0 - h) / 130), s = (s0 + h) * 2; if (s + 1 < A.length) { W[(o0 + h) * 2] = A[s] * w; W[(o0 + h) * 2 + 1] = A[s + 1] * w; } } };
      await directo(A, pos, xs, gA); m.sale = Math.max(0, seg() - 0.01); m.fin = golpeEn(a, x.ia);
      if (freno) { let s = en_ * FS; for (let h = 0; h < n; h++) { const p = h / n, v = p < 0.12 ? 1 : Math.pow(1 - (p - 0.12) / 0.88, 1.6), f = Math.floor(s), r = s - f; for (let c = 0; c < 2; c++) W[h * 2 + c] = ((A[f * 2 + c] || 0) * (1 - r) + (A[f * 2 + 2 + c] || 0) * r) * Math.min(1, v * 3, h / 130); s += v; } }
      else { pon(0, 2, en_); pon(2, 4, en_); pon(4, 5, en_); pon(5, 6, en_); pon(6, 6.5, en_); pon(6.5, 7, en_); pon(7, 7.25, en_); pon(7.25, 7.5, en_); }
      const F = freno ? W : corta(W, p => 25 * Math.pow(44, p), false, 1.1), sub = sube(n);
      // y al entrar, un golpe grave y un plato que se apagan enseguida
      const e = Math.round(golpeEn(b, x.ib) * FS), nd = Math.round(FS * 1.6), Bt = trozo(P, e, nd), pl = corta(ruido(nd), 5200), t0 = seg(), dly = Math.round(pa * 0.5 * FS), cola = (g[M] - (g[M] - g[M - 1]) * 0.5) * FS | 0;
      for (let q = 0; q < W.length; q++) { const p = (q >> 1) / n; W[q] = gA * F[q] * (1 - 0.15 * p) + sub[q] * (freno ? 0.05 : 0.1) * (p > 1 - 0.5 / M ? (1 - p) * M * 2 : 1); }
      if (!freno) for (let h = 0; h < n - cola; h++) for (let c = 0; c < 2; c++) W[(cola + h) * 2 + c] += (W[(cola + h - (dly >> 1)) * 2 + c] || 0) * 0.45;   // el hueco no se queda mudo: eco del último trozo
      await echa(W); const td = seg(); let fs_ = 0; for (let h = 0; h < nd; h++) { const t = h / FS; fs_ += 2 * Math.PI * (38 + 42 * Math.exp(-t * 9)) / FS; const bom = Math.sin(fs_) * 32768 * 0.2 * Math.exp(-t * 4.5); for (let c = 0; c < 2; c++) Bt[h * 2 + c] = gB * Bt[h * 2 + c] * Math.min(1, (h + 1) / 60) + bom + (pl[h * 2 + c] || 0) * 0.09 * Math.exp(-t * 5); } await echa(Bt); pos = e + nd;
      marcas.push({ k: b.c.k, t: td, limpio: td, off: e / FS, salto: Math.max(0, t0 - 4 * pa), tipo: x.tipo, bpm });
    }
    A = P; await respira(); if (vozP && puente && !i) vozEn = escrito + Math.round(FS * 0.6);
  }
  enc.stdin.end(); await fin; const d = y => Math.round(y * 1000) / 1000;
  return { secs: d(escrito / FS), marcas: marcas.map(m => ({ k: m.k, t: d(m.t), limpio: d(m.limpio), salto: d(m.salto ?? m.t), off: d(m.off), sale: d(m.sale), fin: d(m.fin), tipo: m.tipo, bpm: m.bpm, tono: m.tono })), habla: vozP ? d((vozEn + vozP.length) / FS) : 0, desde: vozP ? d(vozEn / FS) : 0, puente: !!puente };
}

if (process.env.SURCO_MEZCLA && require.main === module) {
  process.on('disconnect', () => process.exit(0));
  process.on('message', async t => { const malas = []; try { const r = await monta(t, x => malas.push(x)); process.send({ n: t.n, r, malas }); } catch (e) { process.send({ n: t.n, error: e.message, malas }); } });
}
// ============================================================ desde el servidor: un encargo detrás de otro, en un proceso con poca prioridad para que no frene a lo que está sonando
let hijo = null, nT = 0, quieto = null; const esp = new Map(); let cola = Promise.resolve();
function arranca() {
  hijo = fork(__filename, [], { env: { ...process.env, SURCO_MEZCLA: '1' }, windowsHide: true, execArgv: MOVIL ? ['--max-old-space-size=256', '--expose-gc'] : ['--max-old-space-size=512'] }); const h = hijo;
  try { os.setPriority(h.pid, MOVIL ? 19 : os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  h.on('message', m => { const e = esp.get(m.n); if (!e) return; esp.delete(m.n); m.error ? e.x(new Error(m.error)) : e.s({ ...m.r, malas: m.malas }); });
  const cae = c => { if (hijo === h) hijo = null; for (const q of esp.values()) q.x(Object.assign(new Error('la mezcla se ha parado' + (h.lenta ? ': tardaba demasiado' : typeof c === 'number' ? ` (${c})` : '')), { otra: !h.lenta })); esp.clear(); }; h.on('error', cae); h.on('exit', cae); h.unref(); h.channel?.unref();
}
function mezcla(t) {
  const una = () => new Promise((s, x) => {
    clearTimeout(quieto); if (!hijo) arranca(); const n = ++nT, tope = plazo(360000, () => { if (hijo) { hijo.lenta = true; hijo.kill(); } }); const fin = f => v => { tope.para(); f(v); };
    hijo.channel?.ref(); esp.set(n, { s: fin(s), x: fin(x) }); hijo.send({ ...t, n });
  });
  const p = cola.then(una).catch(e => { if (!e.otra || MOVIL) throw e; return una(); }).finally(() => { if (hijo && !esp.size) hijo.channel?.unref(); quieto = setTimeout(() => { if (hijo && !esp.size) { hijo.kill(); hijo = null; } }, MOVIL ? 1500 : 90000); quieto.unref(); });
  cola = p.catch(() => {}); return p;
}
module.exports = { mezcla, cierra: () => { if (hijo) hijo.kill(); hijo = null; }, analiza, enlace, ordena, entrada, salida, pcm, compas, razon, monta, late, tonoLejos, golpeEn, separa };
