// Surco web — color y dibujo. Cada disco tiñe la app con el color de su portada, y lo que no tiene portada lleva una funda dibujada.
'use strict';

/** Fundas dibujadas con círculos, arcos y surcos. Colores planos; el mismo nombre da siempre el mismo dibujo. */
const Arte = (() => {
  // [fondo, forma, contraste, detalle]
  const PAL = [
    ['#E9512E', '#F7E7CE', '#1F2A44', '#F6A623'], ['#F3B23C', '#1E3D59', '#F7EFE0', '#E4572E'], ['#1F4E3D', '#F2D9A0', '#E8683F', '#F7EFE0'],
    ['#2B3FA8', '#F9C5D1', '#F7EFE0', '#F3B23C'], ['#6B1F3A', '#F5B9A6', '#F3B23C', '#F7EFE0'], ['#F2C4CE', '#7A1E33', '#2C5C8A', '#F7EFE0'],
    ['#17243D', '#E8D9B8', '#E9512E', '#6FA8B8'], ['#B9A5E8', '#2D1B52', '#F7EFE0', '#F3B23C'], ['#EDE3CF', '#D3412B', '#1C2B3A', '#E9A93A'],
    ['#0F6B6E', '#F4D58D', '#F08A5D', '#F7EFE0'], ['#8C4A1E', '#F6D9A8', '#1F3B39', '#E9A93A'], ['#C9D9B6', '#22492F', '#E8683F', '#F7EFE0'],
  ];
  const num = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h ^ h >>> 13) >>> 0; };
  const C = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const aros = (x, y, rs, col, w) => rs.map(r => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}"/>`).join('');
  const FIG = [
    ([a, b, c]) => aros(0, 100, [30, 44, 58, 72, 86], b, 7) + C(0, 100, 20, c),   // surcos desde una esquina
    ([a, b, c]) => C(50, 50, 34, b) + `<path d="M0 50h100v50H0z" fill="${c}"/><path d="M16 50a34 34 0 0 0 68 0z" fill="${a}"/>`,   // sol partido
    ([a, b, c]) => `<path d="M0 0a50 50 0 0 0 100 0z" fill="${b}"/><path d="M0 50a50 50 0 0 0 100 0z" fill="${c}"/><path d="M25 50a25 25 0 0 0 50 0z" fill="${a}"/>`,   // medias lunas
    ([a, b, c]) => C(50, 50, 42, c) + aros(50, 50, [36, 31, 26], a, 1.4) + C(50, 50, 17, b) + C(50, 50, 3, a),   // disco y galleta
    ([a, b, c, d]) => `<path d="M0 0h50v50A50 50 0 0 1 0 0z" fill="${b}"/><path d="M50 50h50A50 50 0 0 1 50 100z" fill="${b}"/><path d="M100 0v50H50A50 50 0 0 1 100 0z" fill="${c}"/><path d="M0 100V50h50A50 50 0 0 1 0 100z" fill="${d}"/>`,   // cuatro cuartos
    ([a, b, c], h) => [0, 1, 2, 3, 4].map(i => { const al = 24 + (h >> (i * 3) & 7) * 7; return `<rect x="${9 + i * 17}" y="${50 - al / 2}" width="11" height="${al}" rx="5.5" fill="${i === (h >> 5) % 5 ? c : b}"/>`; }).join(''),   // barras de sonido
    ([a, b, c, d]) => C(37, 50, 27, b) + C(63, 50, 27, c) + `<path d="M50 26.3a27 27 0 0 1 0 47.4a27 27 0 0 1 0-47.4z" fill="${d}"/>`,   // dos discos que se cruzan
    ([a, b, c]) => `<g transform="rotate(-45 50 50) translate(50 50) scale(.88) translate(-54 -50)">${aros(50, 50, [44, 34, 24, 14], b, 5.5)}<path d="M50 -20h80v140H50z" fill="${a}"/>${[44, 34, 24, 14].map(r => `<path d="M50 ${58 - r}a${r} ${r} 0 0 1 0 ${2 * r}" fill="none" stroke="${c}" stroke-width="5.5"/>`).join('')}</g>`,   // surcos cortados
    ([a, b, c]) => { let s = ''; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const q = Math.hypot(i - 1.2, j - 3); s += C(14 + i * 18, 14 + j * 18, Math.max(1.6, 8 - q * 1.5).toFixed(1), q < 1.3 ? c : b); } return s; },   // puntos de estroboscopio
    ([a, b, c, d]) => C(38, 62, 46, c) + aros(38, 62, [40, 33], a, 1.2) + C(38, 62, 16, b) + `<path d="M86 8 74 58 60 72" fill="none" stroke="${d}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>` + C(86, 8, 7, d),   // aguja
  ];
  const pal = (s, o = {}) => PAL[(o.pal ?? num(s)) % PAL.length];
  function svg(semilla, o = {}) {
    const h = num(semilla), p = pal(semilla, o);
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="${p[0]}"/>${FIG[(o.fig ?? (h >>> 8)) % FIG.length](p, h)}</svg>`;
  }
  /** Losas de los géneros y carteles: el dibujo entra por arriba a la derecha y se sale por el borde; abajo a la izquierda queda sitio para el nombre */
  const ESQ = [
    ([a, b, c]) => C(140, 40, 56, c) + aros(140, 40, [50, 44, 38, 32], a, 1.6) + C(140, 40, 23, b) + C(140, 40, 4, a),
    ([a, b, c]) => aros(170, 0, [22, 37, 52, 67, 82], b, 7.500) + C(170, 0, 14, c),
    ([a, b, c, d]) => C(116, 26, 38, b) + C(158, 26, 38, c) + `<path d="M137 -5.700a38 38 0 0 1 0 63.400a38 38 0 0 1 0-63.400z" fill="${d}"/>`,
    ([a, b, c]) => [22, 46, 64, 34, 52, 20].map((h, i) => `<rect x="${76 + i * 14}" y="${46 - h / 2}" width="9" height="${h}" rx="4.500" fill="${i === 2 ? c : b}"/>`).join(''),
    ([a, b, c, d]) => `<path d="M86 0a42 42 0 0 0 84 0z" fill="${b}"/><path d="M107 0a21 21 0 0 0 42 0z" fill="${d}"/><path d="M170 46v58h-29a29 29 0 0 1 29-58z" fill="${c}"/>`,
    ([a, b, c]) => { let s = ''; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const q = Math.hypot(i - 4.4, j - 0.8); s += C(90 + i * 16, 9 + j * 16, Math.max(1.3, 7.4 - q * 1.65).toFixed(1), q < 1.3 ? c : b); } return s; },
  ];
  /** Funda de papel de un sencillo, con su agujero en medio: por él se ve la galleta. Es la de cada lista tuya */
  const SOB = [
    ([a, b]) => Array.from({ length: 10 }, (_, i) => { const x = t => (50 + 90 * Math.cos(t * Math.PI / 180)).toFixed(1) + ' ' + (50 + 90 * Math.sin(t * Math.PI / 180)).toFixed(1); return `<path d="M50 50L${x(i * 36 - 9)}L${x(i * 36 + 9)}z" fill="${b}"/>`; }).join(''),   // rayos
    ([a, b, c]) => C(50, 50, 72, b) + C(50, 50, 60, a) + C(50, 50, 48, c),   // anillos
    ([a, b]) => [0, 1, 2, 3, 4, 5].map(i => `<rect x="0" y="${i * 18 - 4}" width="100" height="9" fill="${b}"/>`).join(''),   // rayas
    ([a, b, c]) => `<path d="M0 0h100L0 100z" fill="${b}"/><path d="M0 0h34L0 34z" fill="${c}"/>`,   // en diagonal
    ([a, b, c]) => C(0, 0, 40, b) + C(100, 0, 40, c) + C(100, 100, 40, b) + C(0, 100, 40, c),   // esquinas
    ([a, b, c]) => `<rect y="50" width="100" height="50" fill="${b}"/><rect y="46" width="100" height="8" fill="${c}"/>`,   // mitades
    ([a, b]) => [0, 1, 2, 3, 4].map(i => `<path d="M-5 ${i * 22 + 2}q13.750 -13 27.500 0t27.500 0t27.500 0t27.500 0" fill="none" stroke="${b}" stroke-width="7"/>`).join(''),   // olas
    ([a, b]) => Array.from({ length: 36 }, (_, i) => C(8.500 + i % 6 * 16.600, 8.500 + Math.floor(i / 6) * 16.600, 4.200, b)).join(''),   // lunares
    ([a, b, c]) => `<path d="M50 -14L114 50L50 114L-14 50z" fill="${b}"/><path d="M50 4L96 50L50 96L4 50z" fill="${c}"/>`,   // rombos
    ([a, b, c]) => `<rect x="38" width="24" height="100" fill="${b}"/><rect y="38" width="100" height="24" fill="${c}"/>`,   // cruz
  ];
  const sobre = (semilla, o = {}) => { const h = num(semilla), p = pal(semilla, o); return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${p[0]}"/>${SOB[(o.fig ?? (h >>> 9)) % SOB.length](p)}</svg>`; };
  /** Retrato de quien no ha puesto foto: cuatro formas y unos cascos */
  const PELO = [
    c => `<path d="M27.500 45A22.500 22.500 0 0 1 72.500 45z" fill="${c}"/>`,   // corto
    c => `<rect x="25" y="24" width="50" height="52" rx="25" fill="${c}"/>`,   // melena
    c => C(50, 19, 10, c) + `<path d="M28 43A22 22 0 0 1 72 43z" fill="${c}"/>`,   // moño
    c => C(50, 40, 29, c),   // rizos
    c => `<path d="M28 47C28 30 38 22 52 22C64 22 72 30 72 45C62 45 52 40 46 32C42 40 36 45 28 47z" fill="${c}"/>`,   // flequillo
    c => `<path d="M28 41A22 22 0 0 1 72 41z" fill="${c}"/><rect x="24" y="37" width="52" height="8" rx="4" fill="${c}"/>`,   // gorro
  ];
  const luz = c => { const n = parseInt(c.slice(1), 16); return 0.3 * (n >> 16) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255); };
  function cara(semilla) {
    const h = num(semilla), m = num('c19052 ' + semilla), p = pal(semilla), a = p[0], [b, d, c] = p.slice(1).sort((x, y) => luz(y) - luz(x)), n = (h >>> 7) % PELO.length, pe = PELO[n], detras = n === 1 || n === 3, piel = [b, b, '#F0C39A', '#F0C39A', '#CF9460', '#94623F'][(m >>> 14) % 6], cascos = (m >>> 18) % 5 < 2, t = Math.abs(luz(piel) - luz(c)) > 62 ? c : luz(piel) < 130 ? '#F7E7CE' : '#1B0F0E', L = (z, w = 1.9) => `<path d="${z}" fill="none" stroke="${t}" stroke-width="${w}" stroke-linecap="round"/>`;
    const ojos = [L('M39.500 51q3.200 3.200 6.400 0M54.100 51q3.200 3.200 6.400 0'), L('M39.500 52.500q3.200-3.400 6.400 0M54.100 52.500q3.200-3.400 6.400 0'), L('M41 51.500q2-2 4 0M55 51.500q2-2 4 0', 1.6) + `<g fill="none" stroke="${t}" stroke-width="1.700"><circle cx="43" cy="51" r="5.800"/><circle cx="57" cy="51" r="5.800"/><path d="M48.800 50.500h2.400"/></g>`, `<path d="M36.500 47h12.500a5.500 5.500 0 0 1-5.500 7.500h-2a5.500 5.500 0 0 1-5-7.500zM51 47h12.500a5.500 5.500 0 0 1-5 7.500h-2a5.500 5.500 0 0 1-5.500-7.500zM48 47.200h4v1.600h-4z" fill="${t}"/>`][m % 4];
    const ella = /a$/i.test(semilla), barba = !ella && (m >>> 4) % 5 === 0 && ![1, 2].includes(n) ? `<path d="M30.600 53C31 66 40 70.500 50 70.500C60 70.500 69 66 69.400 53C66 60 60 57.800 55 57.200q-5-.8-10 0C40 57.800 34 60 30.600 53z" fill="${c}"/><path d="M46 62.500q4 2.600 8 0" fill="none" stroke="${b}" stroke-width="1.900" stroke-linecap="round"/>` : !ella && (m >>> 4) % 5 === 1 && ![1, 2].includes(n) ? `<path d="M43 60c2-2.600 5-2.600 7-1c2-1.600 5-1.600 7 1c-2.500 1.200-4.800.8-7-.2c-2.200 1-4.500 1.400-7 .2z" fill="${c}"/>` : [L('M46 59.500q4 2.800 8 0'), L('M46.500 60h7'), `<path d="M45 58.500h10a5 5 0 0 1-10 0z" fill="${t}"/>`][(m >>> 8) % 3];
    const ropa = ['', `<path d="M14 90a40 40 0 0 1 72 0M10 99a42 42 0 0 1 80 0" fill="none" stroke="${d}" stroke-width="4"/>`, `<path d="M40 73l10 13 10-13" fill="none" stroke="${b}" stroke-width="4" stroke-linejoin="round"/>`][(m >>> 12) % 3];
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="${a}"/>${detras ? pe(c) : ''}${C(50, 113, 41, c)}${ropa}<rect x="42" y="58" width="16" height="23" rx="8" fill="${piel}"/>${C(50, 48, 20, piel)}${detras ? `<path d="M30 44A20 20 0 0 1 70 44C60 41 40 41 30 44z" fill="${c}"/>` : pe(c)}${ojos}${barba}${cascos ? `<path d="M27.500 51V46a22.500 22.500 0 0 1 45 0v5" fill="none" stroke="${d}" stroke-width="4.500"/><rect x="22" y="44" width="10" height="17" rx="5" fill="${d}"/><rect x="68" y="44" width="10" height="17" rx="5" fill="${d}"/>` : ella ? C(30.500, 58, 2.600, d) + C(69.500, 58, 2.600, d) : C(30.500, 50, 3.600, piel) + C(69.500, 50, 3.600, piel)}</svg>`;
  }
  /** Galletas de los cuatro atajos de Buscar: todo gira alrededor del agujero */
  const SELLO = [
    () => `<rect width="100" height="100" fill="#EE5530"/><path d="M0 50h100v50H0z" fill="#1F2A44"/>` + C(50, 50, 32, '#F7E7CE') + `<path d="M18 50a32 32 0 0 0 64 0z" fill="#EE5530"/>`,   // sale el sol: lo nuevo
    () => `<rect width="100" height="100" fill="#2B3FA8"/>` + Array.from({ length: 8 }, (_, i) => `<path d="M50 50L43 14L50 4L57 14z" fill="${i % 2 ? '#F9C5D1' : '#F3B23C'}" transform="rotate(${i * 45} 50 50)"/>`).join('') + C(50, 50, 15, '#F7EFE0'),   // rosa de los vientos: por descubrir
    () => `<rect width="100" height="100" fill="#F3B23C"/><path d="M50 14a36 36 0 0 0 0 72z" fill="#1E3D59"/><path d="M50 14a36 36 0 0 1 0 72z" fill="#E4572E"/><path d="M50 32a18 18 0 0 0 0 36z" fill="#F7EFE0"/><path d="M50 32a18 18 0 0 1 0 36z" fill="#1E3D59"/>`,   // dos mitades casi iguales: parecidos
    () => `<rect width="100" height="100" fill="#0F6B6E"/><path d="${Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 19 : 42, t = (i * 36 - 90) * Math.PI / 180; return (i ? 'L' : 'M') + (50 + r * Math.cos(t)).toFixed(1) + ' ' + (51 + r * Math.sin(t)).toFixed(1); }).join('')}z" fill="#F4D58D"/>`,   // estrella: éxitos
  ];
  const sello = i => `<svg viewBox="0 0 100 100" aria-hidden="true">${SELLO[i]()}</svg>`;
  /** La funda de las novedades: el día en que salieron, a lo grande */
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const fecha = (d, k, al) => { const q = PAL[k % PAL.length], p = al ? [q[1], q[0], q[2], q[3]] : q; return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" overflow="visible" aria-hidden="true"><rect width="100" height="100" fill="${p[0]}"/><g transform="translate(8 0)"><text x="-2.400" y="76" font-size="72" letter-spacing="-.6" fill="${p[1]}" style="font-weight:880;font-stretch:75%">${d.getDate()}</text><text x="0" y="90.500" font-size="12" fill="${p[1]}" style="font-weight:780;font-stretch:80%">de ${MESES[d.getMonth()]}</text></g></svg>`; };
  /** Las losas de los géneros: un dibujo que dice algo de cada uno. Entra por la derecha; el nombre va abajo a la izquierda */
  const T = (d, col, w = 6, x = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`, G = (t, x) => `<g transform="${t}">${x}</g>`;
  const GENERO = {
    Pop: ([a, b, c, d]) => G('translate(-8 8)', T('M128 44L98 112', b, 6) + C(132, 36, 31, c) + T('M132 36a5 5 0 0 1 9 4a12 12 0 0 1-22 2a18 18 0 0 1 24-24a24 24 0 0 1 12 32', b, 4.800)),   // una piruleta
    Rap: ([a, b, c, d]) => G('rotate(38 128 40)', `<path d="M118 58h20l-4 62h-12z" fill="${b}"/>` + C(128, 34, 23, c) + `<rect x="104" y="52" width="48" height="9" rx="4.500" fill="${d}"/>` + T('M112 22h32M107 33h42M111 44h34', a, 2.4)),   // un micro
    Reguetón: ([a, b, c, d]) => `<rect x="103" y="14" width="56" height="110" rx="6" fill="${b}"/>` + C(131, 32, 9.500, a) + C(131, 32, 3.400, c) + C(131, 70, 21, a) + C(131, 70, 13.500, c) + C(131, 70, 5, a),   // un altavoz
    Rock: ([a, b, c, d]) => `<path d="M136 -8L98 54h22l-12 50l48-64h-24l22-48z" fill="${b}"/><path d="M168 10l-14 24h9l-5 22" fill="none"/>`,   // un rayo
    Dance: ([a, b, c, d]) => { // una bola de espejitos: filas de losetas de tres tonos, más estrechas hacia los lados
      const X = 122, Y = 46, R = 32, n = 7; let o = T(`M${X} -4V${Y - R}`, b, 2.600) + C(X, Y, R, b) + `<clipPath id="bola"><circle cx="${X}" cy="${Y}" r="${R - 1.2}"/></clipPath><g clip-path="url(#bola)">`;
      for (let j = 0; j < n; j++) { const y0 = Y - R + j * 2 * R / n, ym = y0 + R / n, w = Math.sqrt(Math.max(0, R * R - (ym - Y) ** 2)), m = 8; for (let i = 0; i < m; i++) { const x = t => X - w * Math.cos(t * Math.PI / m), x0 = x(i), x1 = x(i + 1); o += `<rect x="${(x0 + 0.7).toFixed(1)}" y="${(y0 + 0.7).toFixed(1)}" width="${Math.max(0.4, x1 - x0 - 1.4).toFixed(1)}" height="${(2 * R / n - 1.4).toFixed(1)}" fill="${[c, a, d, c, b, c, a][(i * 3 + j * 5) % 7]}"/>`; } }
      return o + '</g>'; },
    'R&B': ([a, b, c, d]) => G('rotate(12 128 46)', T('M104 6h11a9 9 0 0 1 9 9v44', b, 7) + `<path d="M118.500 40h11l3 38c1 10 13 10 15 0l1.500-14-6.500-9 27-5-5 13-5 19c-5 24-37 24-39 0z" fill="${b}"/>` + C(124, 50, 3.400, a) + C(125, 61, 3.400, a) + C(126.500, 72, 3.400, a) + `<rect x="96" y="2.500" width="10" height="7" rx="2" fill="${c}"/>`),   // un saxofón
    Alternativa: ([a, b, c, d]) => [0, 1, 2].map(i => T(`M${84 + i * 10} ${8 + i * 22}l14 14 14-14 14 14 14-14 14 14 14-14 14 14`, [b, c, d][i], 7)).join(''),   // zigzag
    Cristiana: ([a, b, c, d]) => Array.from({ length: 12 }, (_, i) => G(`rotate(${i * 30} 142 32)`, `<path d="M142 32l-5-52h10z" fill="${b}"/>`)).join('') + C(142, 32, 21, c),   // luz
    Electrónica: ([a, b, c, d]) => C(130, 40, 32, b) + C(130, 40, 22, a) + T('M130 40l13-14', c, 5) + [0, 1, 2, 3, 4, 5, 6].map(i => { const t = (135 + i * 45) * Math.PI / 180; return C((130 + 41 * Math.cos(t)).toFixed(1), (40 + 41 * Math.sin(t)).toFixed(1), 3, i < 5 ? c : b); }).join(''),   // una rueda de sintetizador
    Folk: ([a, b, c, d]) => G('rotate(42 124 44)', `<rect x="118" y="-60" width="12" height="70" fill="${d}"/>` + C(124, 26, 22, b) + C(124, 60, 29, b) + C(124, 40, 10, a) + T('M121 -50v114M127 -50v114', c, 1.6) + `<rect x="112" y="68" width="24" height="5" rx="2" fill="${a}"/>`),   // una guitarra
    Reggae: ([a, b, c, d]) => `<path d="M170 0v26L110 104H88z" fill="#2E8B57"/><path d="M170 26v30l-38 48h-22z" fill="#F3B23C"/><path d="M170 56v32l-14 16h-24z" fill="#D3412B"/>`,
    Jazz: ([a, b, c, d]) => G('rotate(-18 126 46)', `<path d="M150 14c-8 18-20 23-34 23v10c14 0 26 5 34 23z" fill="${b}"/>` + T('M120 42H78', b, 7) + T('M96 42v14a7 7 0 0 0 7 7h12a7 7 0 0 0 7-7V42', b, 5) + T('M100 38V24M110 38V24M120 36V24', c, 5)),   // una trompeta
    Clásica: ([a, b, c, d]) => [0, 1, 2, 3, 4, 5].map(i => `<rect x="${86 + i * 15}" y="-6" width="13.500" height="74" rx="2.500" fill="${b}"/>`).join('') + [0, 1, 3, 4].map(i => `<rect x="${95.500 + i * 15}" y="-6" width="9" height="44" rx="2" fill="${c}"/>`).join(''),   // teclas
    'Cine y juegos': ([a, b, c, d]) => G('rotate(-10 128 44)', `<rect x="92" y="30" width="74" height="50" rx="4" fill="${b}"/>` + `<g transform="rotate(-14 92 28)"><rect x="92" y="12" width="74" height="15" rx="3" fill="${c}"/><path d="M104 12h10l-8 15H96zM126 12h10l-8 15h-10zM148 12h10l-8 15h-10z" fill="${a}"/></g>` + `<path d="M122 45v20l17-10z" fill="${a}"/>`),   // la claqueta
    Metal: ([a, b, c, d]) => G('rotate(24 130 40)', `<path d="M130 24l30 68-15 4-15-32-15 32-15-4z" fill="${b}"/><rect x="126" y="-50" width="8" height="82" fill="${c}"/>` + T('M130 -40v90', a, 1.6)),   // una guitarra en uve
    'Soul y funk': ([a, b, c, d]) => Array.from({ length: 7 }, (_, i) => { const t = i / 7 * Math.PI * 2 - 1.57; return C((130 + 24 * Math.cos(t)).toFixed(1), (38 + 24 * Math.sin(t)).toFixed(1), 14, i % 2 ? b : b); }).join('') + C(130, 38, 14, c) + C(130, 38, 6, a),   // una flor de los setenta
    Africana: ([a, b, c, d]) => `<path d="M102 6h56l-14 42h-28z" fill="${b}"/><path d="M116 48h28l8 44h-44z" fill="${c}"/><ellipse cx="130" cy="6" rx="28" ry="7" fill="${d}"/>` + T('M107 20l6 9 6-9 6 9 6-9 6 9 6-9 6 9 5-9', a, 2.600),   // un djembé
    Asiática: ([a, b, c, d]) => T('M130 -4v14', c, 3) + `<ellipse cx="130" cy="42" rx="33" ry="27" fill="${b}"/><g fill="none" stroke="${a}" stroke-width="2.400"><ellipse cx="130" cy="42" rx="12" ry="27"/><ellipse cx="130" cy="42" rx="24" ry="27"/></g><rect x="117" y="10" width="26" height="7" rx="2" fill="${c}"/><rect x="117" y="67" width="26" height="7" rx="2" fill="${c}"/>` + T('M130 74v14', c, 3),   // un farolillo
    Blues: ([a, b, c, d]) => C(128, 38, 32, b) + C(141, 28, 28, a) + C(156, 58, 3, c) + C(150, 20, 4, c) + C(100, 80, 2.500, c),   // la luna
    Brasileña: ([a, b, c, d]) => `<path d="M130 -4l44 44-44 44-44-44z" fill="#F3B23C"/>` + C(130, 40, 21, '#2B3FA8') + T('M111 36c12-3 26 0 37 10', '#F7EFE0', 4),
    India: ([a, b, c, d]) => Array.from({ length: 12 }, (_, i) => G(`rotate(${i * 30} 130 40)`, `<path d="M130 40c-9-12-7-26 0-36c7 10 9 24 0 36z" fill="${i % 2 ? c : b}"/>`)).join('') + C(130, 40, 11, d),
    Infantil: ([a, b, c, d]) => T('M126 66c-6 10 8 16 0 30', b, 2.400) + `<ellipse cx="126" cy="34" rx="25" ry="31" fill="${c}"/><path d="M126 64l-6 8h12z" fill="${c}"/>` + T('M112 26a15 15 0 0 1 9-11', a, 4) + `<ellipse cx="160" cy="30" rx="17" ry="21" fill="${b}"/>`,   // globos
    Latina: ([a, b, c, d]) => G('rotate(34 128 40)', `<rect x="124" y="58" width="8" height="54" rx="4" fill="${b}"/><ellipse cx="128" cy="32" rx="23" ry="30" fill="${c}"/><path d="M106 26h44v9h-44z" fill="${b}"/>` + C(118, 47, 2.600, a) + C(128, 47, 2.600, a) + C(138, 47, 2.600, a) + C(123, 15, 2.600, a) + C(133, 15, 2.600, a)),   // una maraca
    Mexicana: ([a, b, c, d]) => `<ellipse cx="128" cy="56" rx="48" ry="13" fill="${b}"/><path d="M108 56c0-34 10-46 20-46s20 12 20 46c-12 6-28 6-40 0z" fill="${b}"/><path d="M107 44h42v11c-12 6-30 6-42 0z" fill="${c}"/>`,   // un sombrero
    Cantautores: ([a, b, c, d]) => G('translate(12 -12) rotate(40 128 44)', `<rect x="119" y="-30" width="18" height="86" fill="${b}"/><path d="M119 56h18l-9 22z" fill="${d}"/><path d="M125 70h6l-3 8z" fill="${c}"/><rect x="119" y="-30" width="18" height="12" fill="${c}"/>`),   // un lápiz
    Acústica: ([a, b, c, d]) => C(134, 42, 38, b) + C(134, 42, 25, c) + C(134, 42, 20, a) + [0, 1, 2, 3, 4].map(i => `<path d="M78 ${30 + i * 6}h100" stroke="${d}" stroke-width="1.800"/>`).join(''),
    Salsa: ([a, b, c, d]) => G('rotate(16 130 44)', `<path d="M104 14c20-8 38 2 40 26c1 20-10 38-34 46c10-14 14-26 12-38c-2-14-10-24-18-34z" fill="${b}"/>` + T('M106 14C102 6 96 4 90 6', '#2E8B57', 6) + T('M130 32c4 8 4 16 1 24', a, 3.600)),   // una guindilla
    Cumbia: ([a, b, c, d]) => G('rotate(-12 128 42)', `<rect x="86" y="14" width="24" height="54" rx="4" fill="${b}"/><rect x="146" y="14" width="24" height="54" rx="4" fill="${b}"/>` + [0, 1, 2, 3, 4, 5].map(i => `<path d="M${111 + i * 6} ${i % 2 ? 20 : 15}v${i % 2 ? 42 : 52}" stroke="${i % 2 ? d : c}" stroke-width="5.200"/>`).join('') + C(98, 28, 3, a) + C(98, 41, 3, a) + C(98, 54, 3, a) + C(158, 41, 6, a)),   // un acordeón
    Country: ([a, b, c, d]) => T('M128 104V22', b, 17) + T('M128 66h-15a7 7 0 0 1-7-7V44', b, 11) + T('M128 54h16a7 7 0 0 0 7-7V32', b, 11) + C(160, 14, 13, c),   // un cactus
  };
  const genero = (n, i) => GENERO[n] ? `<svg viewBox="0 0 170 104" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">${GENERO[n](PAL[i % 12])}</svg>` : losa(i);
  /** La galleta de un disco: dos tintas, con el título y de quién es */
  const parte = (t, max) => { const out = []; let l = ''; for (const w of String(t).split(/\s+/)) { if (l && (l + ' ' + w).length > max) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; } out.push(l); return out.slice(0, 2).map((x, i, r) => x.length > max + 3 ? x.slice(0, max + 2) + '…' : i === 1 && out.length > 2 ? x + '…' : x); };
  const etiqueta = (t, a) => { const r = parte(t, 13), e = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;'), f = r.length > 1 ? 11.500 : 13.500; return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="var(--cl, var(--p))"/><path d="M0 50h100v50H0z" fill="#f7e7ce"/><g text-anchor="middle" fill="#1b0f0e">${r.map((x, i) => `<text x="50" y="${(r.length > 1 ? 23 : 30) + i * 12}" font-size="${f}" style="font-weight:850;font-stretch:75%">${e(x)}</text>`).join('')}<text x="50" y="69" font-size="8.500" style="font-weight:620;font-stretch:85%">${e(parte(a || '', 20)[0] || '')}</text></g><circle cx="50" cy="50" r="46" fill="none" stroke="#1b0f0e" stroke-opacity=".35" stroke-width=".8"/><circle cx="50" cy="50" r="3.400" fill="#17110f"/></svg>`; };
  const esquina = (i, vb) => `<svg viewBox="${vb}" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">${ESQ[(i + Math.floor(i / 6)) % ESQ.length](PAL[i % 12])}</svg>`;
  const losa = i => esquina(i, '0 0 170 104'), cartel = i => esquina(i, '62 0 108 108');
  /** El DJ de la casa: un gato con cascos que habla por un micro */
  const gato = (() => { const N = '#141110', H = '#F7E7CE', o = x => `<path class="ojo" d="M${x - 8.500} 57h17a8.500 8.500 0 0 1-17 0z" fill="${H}"/><path d="M${x - 2.200} 57h4.400v3.600a2.200 2.200 0 0 1-4.400 0z" fill="${N}"/>`;
    return `<path d="M14 140c0-34 20-52 58-52s58 18 58 52z" fill="${N}"/><path d="M41 48L37 12l27 20zM103 48l4-36-27 20z" fill="${N}"/><path d="M44.500 36L42.500 21l12 9zM99.500 36l2-15-12 9z" fill="var(--g2, #F2A2A8)"/><path d="M34 62c0-22 16-33 38-33s38 11 38 33-16 31-38 31-38-9-38-31z" fill="${N}"/>${o(57)}${o(87)}<path d="M68.500 68.500h7l-3.500 4.200z" fill="#F2A2A8"/><path d="M72 73c-.6 4.600-7.200 5-8.600 1.400M72 73c.6 4.600 7.200 5 8.600 1.400" fill="none" stroke="${H}" stroke-width="1.800" stroke-linecap="round"/><path d="M33 58C33 14 111 14 111 58" fill="none" stroke="${H}" stroke-width="6"/><rect x="25" y="50" width="15" height="27" rx="7" fill="var(--g1, #F3B23C)"/><rect x="104" y="50" width="15" height="27" rx="7" fill="var(--g1, #F3B23C)"/><g transform="rotate(-38 92 88)"><rect x="87" y="92" width="10" height="46" rx="4" fill="#1C2743"/><circle cx="92" cy="86" r="11" fill="${H}"/><path d="M82 82.500h20M81.400 88h21.200M92 75.500v21" stroke="${N}" stroke-opacity=".34" stroke-width="1.500"/><rect x="84" y="94.500" width="16" height="4.500" rx="2" fill="var(--g1, #F3B23C)"/></g>`; })();
  /** Dibujos grandes de las tarjetas (170 × 104, recortados por la derecha) */
  const TARJETA = {
    disco: () => `<circle cx="158" cy="38" r="58" fill="#141110"/><g fill="none" stroke="#fff" stroke-opacity=".16"><circle cx="158" cy="38" r="50"/><circle cx="158" cy="38" r="42"/><circle cx="158" cy="38" r="34"/></g><circle cx="158" cy="38" r="25" fill="#F7E7CE"/><path d="M133 38a25 25 0 0 1 50 0z" fill="#F3B23C"/><circle cx="158" cy="38" r="3.600" fill="#141110"/>`,
    corazon: () => `<path d="M144 92C108 68 104 45 104 38a20.500 20.500 0 0 1 40-7a20.500 20.500 0 0 1 40 7c0 7-4 30-40 54z" fill="#7A1E33" transform="translate(11 -5) rotate(-12 144 56)"/>`,
    cascos: () => `<g transform="translate(-10 6) scale(.92)"><path d="M107 58V44c0-44 62-44 62 0v14" fill="none" stroke="#141110" stroke-width="8"/><rect x="98" y="38" width="18" height="32" rx="8.500" fill="#F7E7CE"/><rect x="160" y="38" width="18" height="32" rx="8.500" fill="#F7E7CE"/></g>`,
    fusion: () => `<circle cx="126" cy="36" r="27" fill="#1C2743"/><circle cx="157" cy="36" r="27" fill="#EE5530"/><path d="M141.500 13.900a27 27 0 0 1 0 44.200a27 27 0 0 1 0-44.200z" fill="#7A1E33"/>`,
  };
  const tarjeta = k => `<svg viewBox="0 0 170 104" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${TARJETA[k]()}</svg>`;
  return { svg, gato, tarjeta, losa, cartel, genero, etiqueta, GENERO, sobre, cara, sello, fecha, PAL, FIG, SOB, num, pal };
})();

/** Color de una portada: tono (h) y viveza (k, de 0 a 1). Con eso salen todos los colores de la página (style.css). */
const Tinte = (() => {
  const memo = new Map(), BASE = { h: 38, k: 1 }; let guardados = null;
  const todos = () => guardados || (guardados = surco.ls.get('tintes2', {}));
  function guarda(url, t) { if (url.startsWith('data:') || url.startsWith('blob:')) return; const g = todos(); g[url] = [t.h, t.k]; const ks = Object.keys(g); if (ks.length > 900) for (const k of ks.slice(0, 300)) delete g[k]; clearTimeout(guarda.t); guarda.t = setTimeout(() => surco.ls.set('tintes2', g), 1200); }
  /** El color de una portada, si ya se ha mirado alguna vez */
  const sabe = url => { const t = url && todos()[url]; return t ? { h: t[0], k: t[1] } : null; };
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  function oklch(r, g, b) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
  }
  /** Los amarillos y olivas, en oscuro, quedan sucios: se llevan al ámbar o al verde */
  const arregla = h => h > 78 && h < 106 ? 70 : h >= 106 && h < 134 ? 140 : h;
  function deImagen(im) {
    const n = 28, c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, H = 24, peso = Array(H).fill(0), cuantos = Array(H).fill(0), cro = Array(H).fill(0), vx = Array(H).fill(0), vy = Array(H).fill(0);
    for (let i = 0; i < d.length; i += 4) {
      const [L, C, h] = oklch(d[i], d[i + 1], d[i + 2]); if (C < 0.035) continue;
      // la piel, la madera y el sepia salen en casi todas las fotos: pesan menos, para que gane un color con más gracia
      const b = Math.floor(h / 360 * H) % H, w = C * (L > 0.22 && L < 0.93 ? 1 : 0.25) * (h > 34 && h < 104 && C < 0.125 ? 0.3 : 1);
      peso[b] += w; cuantos[b]++; cro[b] += C; vx[b] += w * Math.cos(h * Math.PI / 180); vy[b] += w * Math.sin(h * Math.PI / 180);
    }
    let mejor = 0, mv = -1; for (let b = 0; b < H; b++) { const v = peso[b] + 0.6 * (peso[(b + 1) % H] + peso[(b + H - 1) % H]); if (v > mv) { mv = v; mejor = b; } }
    const marron = b => b * 360 / H >= 32 && b * 360 / H < 106;
    if (marron(mejor)) { let o = -1, ov = mv * 0.2; for (let b = 0; b < H; b++) if (!marron(b) && !marron((b + 1) % H) && cuantos[b] > n * n * 0.03 && peso[b] + 0.6 * (peso[(b + 1) % H] + peso[(b + H - 1) % H]) > ov) { ov = peso[b] + 0.6 * (peso[(b + 1) % H] + peso[(b + H - 1) % H]); o = b; } if (o >= 0) mejor = o; }
    const g = [mejor, (mejor + 1) % H, (mejor + H - 1) % H], suma = a => g.reduce((s, b) => s + a[b], 0), N = suma(cuantos);
    if (!N) return { h: BASE.h, k: 0 };
    const h = arregla((Math.atan2(suma(vy), suma(vx)) * 180 / Math.PI + 360) % 360), C = suma(cro) / N, parte = N / (n * n);
    let k = Math.min(1, C / 0.085) * Math.min(1, Math.max(0.12, parte / 0.11)); if (h > 46 && h < 100 && k > 0.3) k = Math.max(k, 0.92);   // un marrón apagado se lleva a ocre
    return { h: Math.round(h), k: +k.toFixed(2) };
  }
  function deUrl(url) {
    if (!url) return Promise.resolve(null); const ya = sabe(url); if (ya) return Promise.resolve(ya);
    if (!memo.has(url)) memo.set(url, new Promise(res => {
      const im = new Image(); if (!url.startsWith('data:')) im.crossOrigin = 'anonymous';
      im.onerror = () => { memo.delete(url); res(null); };
      im.onload = () => { try { const t = deImagen(im); guarda(url, t); res(t); } catch { res(null); } };
      im.src = url;
    }));
    return memo.get(url);
  }
  const hex = c => { const n = parseInt(c.slice(1), 16), [, C, h] = oklch(n >> 16, n >> 8 & 255, n & 255); return { h: Math.round(arregla(h)), k: +Math.min(1, C / 0.1).toFixed(2) }; };
  const aHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  /** Los dos colores de una funda dibujada: el oscuro para el fondo y el claro para lo que va escrito encima */
  function pareja(p) {
    const lum = c => { const n = parseInt(c.slice(1), 16); return oklch(n >> 16, n >> 8 & 255, n & 255)[0]; }, [osc, cla] = [p[0], p[1]].sort((a, b) => lum(a) - lum(b)), n = parseInt(osc.slice(1), 16), L = lum(osc), f = L > 0.5 ? 0.7 : L > 0.36 ? 0.86 : 1;
    return { ...hex(osc), campo: aHex((n >> 16) * f, (n >> 8 & 255) * f, (n & 255) * f), claro: cla, osc };
  }
  /** Pinta un elemento (y todo lo que cuelga de él). El tono viaja por el camino corto del círculo de color. */
  function pon(el, t) {
    t = t || BASE; if (!t.campo) t = t.k < 0.16 ? { h: 5, k: 0.55, campo: '#6a2036' } : { h: t.h > 46 && t.h < 106 ? 40 : t.h, k: Math.max(t.k, 0.88) };
    for (const [k, v] of [['--campo', t.campo], ['--cl', t.claro], ['--co', t.claro && t.campo]]) v ? el.style.setProperty(k, v) : el.style.removeProperty(k); const a = parseFloat(el.style.getPropertyValue('--h')); let h = t.h;
    if (!isNaN(a)) { while (h - a > 180) h -= 360; while (a - h > 180) h += 360; }
    // un amarillo a media luz parece barro: mejor un chocolate, y que el amarillo lo pongan las letras
    const y = ((h % 360) + 360) % 360, luz = Math.max(0, 1 - Math.abs(y - 74) / 34) * -0.085 * Math.min(1, t.k);
    el.style.setProperty('--h', h); el.style.setProperty('--k', t.k); el.style.setProperty('--dl', luz.toFixed(3));
  }
  /** El mismo color, un escalón más claro */
  const sube = c => { const n = parseInt(c.slice(1), 16), f = v => v + (255 - v) * 0.09 + 6; return aHex(f(n >> 16) * 1.08, f(n >> 8 & 255), f(n & 255)); };
  return { deUrl, sabe, hex, pareja, sube, pon, BASE, oklch };
})();
