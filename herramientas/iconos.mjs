// Genera los iconos de Surco dentro de index.html (entre las marcas ICONOS). Base: Fluent UI System Icons (MIT) y algunos propios.
// Uso: node herramientas/iconos.mjs RUTA/@iconify-json/fluent/icons.json
import fs from 'fs';
const F = JSON.parse(fs.readFileSync(process.argv[2])).icons, HTML = new URL('../surco-pwa/index.html', import.meta.url);
const r = n => n + '-24-regular', f = n => n + '-24-filled';
const L = {
  home: r('home'), 'home-f': f('home'), search: r('search'), 'search-f': f('search'), lib: r('library'), 'lib-f': f('library'),
  plus: r('add'), left: r('chevron-left'), right: r('chevron-right'), down2: r('chevron-down'), play: f('play'),
  shuffle: r('arrow-shuffle'), repeat: r('arrow-repeat-all'), repeat1: r('arrow-repeat-1'), guitar: r('guitar'), 'guitar-f': f('guitar'),
  heart: r('heart'), 'heart-f': f('heart'), more: f('more-horizontal'), x: r('dismiss'), check: f('checkmark'), cloud: r('cloud'), down: r('arrow-download'), bajada: f('arrow-circle-down'),
  viernes: r('calendar-star'), brujula: r('compass-northwest'), sube: r('arrow-trending'), jam: r('headphones-sound-wave'), avion: r('send'), arte: r('shapes'), guardar: r('add-circle'), guardada: f('checkmark-circle'), folder: r('folder'), edit: r('edit'), trash: r('delete'), radio: r('live'), mensaje: r('chat'), enviar: f('arrow-up'), stats: r('data-bar-vertical'), reloj: r('history'),
  aviso: r('alert'), share: r('share-ios'), asa: r('re-order'), orden: r('arrow-sort'), rejilla: r('grid'), filas: r('apps-list'), gear: r('settings'), link: r('link'),
  persona: r('person'), qr: r('qr-code'), altavoz: r('speaker-2'), cascos: r('headphones'), mic: r('mic'), velocidad: r('top-speed'), archivo: r('document'), llave: r('key'), servidor: r('server'), salir: r('sign-out'), color: r('color'), luna: r('weather-moon'), camara: r('camera'), ojo: r('eye'), equipo: r('people-team'), deshacer: r('arrow-undo'),
};
const T = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const COMILLAS = '<path d="M7.400 13.100v-2.700c0-1.900 1-3 2.800-3.300l.3 1.300c-.9.200-1.300.6-1.350 1.500h1.350v3.200zM12.900 13.100v-2.700c0-1.900 1-3 2.800-3.300l.3 1.300c-.9.200-1.300.6-1.350 1.500h1.350v3.200z"', BOCADILLO = 'M5.600 3.800h12.800A2.700 2.700 0 0 1 21.100 6.500v8.100a2.700 2.700 0 0 1-2.700 2.700H12.300L7.700 20.900v-3.600H5.600A2.700 2.700 0 0 1 2.900 14.600V6.500A2.700 2.700 0 0 1 5.600 3.800z';
const PROPIOS = {
  amigos: `<g ${T}><circle cx="9" cy="8.200" r="3.500"/><path d="M2.700 19.800c.4-3.800 2.900-5.800 6.300-5.800s5.900 2 6.300 5.800M15.700 4.900a3.500 3.500 0 0 1 0 6.600M18.300 14.700c1.700.9 2.800 2.700 3 5.100"/></g>`,
  'amigos-f': `<circle cx="9" cy="8.200" r="4.300" fill="currentColor"/><path d="M1.700 19.900c.4-4.500 3.300-6.900 7.300-6.900s6.900 2.400 7.300 6.900a.9.9 0 0 1-.9 1H2.600a.9.9 0 0 1-.9-1z" fill="currentColor"/><path d="M15.900 4.300a4 4 0 0 1 0 7.800M18.600 14.200c2 1 3.300 3 3.500 5.700" ${T}/>`,
  'mas-amigo': `<g ${T}><circle cx="9.700" cy="8.200" r="3.700"/><path d="M3 20c.4-3.900 3-6 6.700-6 1.400 0 2.700.3 3.700.9M18.300 14.300v6.400M15.100 17.500h6.400"/></g>`,
  alista: `<path d="M3.300 6h13.400M3.300 12h13.400M3.300 18h6.400M17.600 14.600v6.800M14.200 18H21" ${T}/>`,
  letra: `<path d="${BOCADILLO}" ${T}/>${COMILLAS} fill="currentColor"/>`,
  'letra-f': `<path d="${BOCADILLO}" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>${COMILLAS} fill="#1b0f0e" stroke="none"/>`,
  sinbajar: `<path d="M10 3.500v10.200M5.900 9.700l4.100 4.100 4.100-4.100M3.800 19.800h8.700M16 15l5.300 5.300M21.300 15L16 20.300" ${T}/>`,
  pause: `<rect x="5" y="3.600" width="4.900" height="16.800" rx="1.500" fill="currentColor" stroke="none"/><rect x="14.100" y="3.600" width="4.900" height="16.800" rx="1.500" fill="currentColor" stroke="none"/>`,
  portada: `<rect x="3.600" y="3.600" width="16.800" height="16.800" rx="2.200" ${T}/><path d="M4 16.500l4.700-4.700 3.700 3.700 2.600-2.600 5 5" ${T}/><circle cx="15.300" cy="8.700" r="1.600" fill="currentColor"/>`,
  tengo: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.500"/><path d="M8 12.300l2.800 2.800 5.300-5.700" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>`,
  // los de fábrica llevan una raya muy fina para lo gordo que es el triángulo
  next: `<path d="M5.300 5.700v12.600L14.300 12z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="17.500" y="4" width="4" height="16" rx="1.700" fill="currentColor" stroke="none"/>`,
  prev: `<path d="M18.700 5.700v12.600L9.700 12z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="2.500" y="4" width="4" height="16" rx="1.700" fill="currentColor" stroke="none"/>`,
  disco: `<g ${T}><circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="12" r="3.1"/><path d="M6.4 10.4a5.9 5.9 0 0 1 4-4M17.600 13.600a5.900 5.900 0 0 1-4 4"/></g><circle cx="12" cy="12" r="1" fill="currentColor"/>`,
  cola: `<path d="M3.500 6h14M3.500 12h7.500M3.500 18h7.500" ${T}/><path d="M14.200 11.300v7.400a.9.9 0 0 0 1.360.77l6.170-3.700a.9.9 0 0 0 0-1.540l-6.170-3.700a.9.9 0 0 0-1.360.77z" fill="currentColor"/>`,
  dj: `<g ${T}><rect x="2.800" y="4.300" width="18.400" height="15.400" rx="3.600"/><circle cx="9.800" cy="12" r="4.500"/><path d="M17.900 7.500v5.300l-2.100 3"/></g><circle cx="9.800" cy="12" r="1.200" fill="currentColor"/>`,
  altavoces: `<path d="M6.500 17H5.200A2.700 2.700 0 0 1 2.500 14.300V7.200a2.700 2.700 0 0 1 2.700-2.700h13.600a2.700 2.700 0 0 1 2.700 2.700v7.100a2.700 2.700 0 0 1-2.700 2.700h-1.300" ${T}/><path d="M11.300 14.200 7.100 19.600a.9.9 0 0 0 .7 1.450h8.400a.9.9 0 0 0 .7-1.450l-4.200-5.400a.9.9 0 0 0-1.400 0z" fill="currentColor"/>`,
  fusion: `<g ${T}><circle cx="8.900" cy="12" r="6.100"/><circle cx="15.100" cy="12" r="6.100"/></g><path d="M12 6.800a6.060 6.060 0 0 1 0 10.400 6.060 6.060 0 0 1 0-10.400z" fill="currentColor"/>`,
};
let s = '', faltan = [];
for (const [id, n] of Object.entries(L)) { const i = F[n]; if (!i) { faltan.push(id + ' → ' + n); continue; } s += `<symbol id="i-${id}" viewBox="0 0 24 24">${i.body}</symbol>`; }
for (const [id, b] of Object.entries(PROPIOS)) s += `<symbol id="i-${id}" viewBox="0 0 24 24">${b}</symbol>`;
const h = fs.readFileSync(HTML, 'utf8'), a = '<!--ICONOS-->', z = '<!--/ICONOS-->', i = h.indexOf(a), k = h.indexOf(z);
if (i < 0 || k < 0) throw new Error('Faltan las marcas en index.html');
fs.writeFileSync(HTML, h.slice(0, i + a.length) + `<svg style="display:none" xmlns="http://www.w3.org/2000/svg">${s}</svg>` + h.slice(k));
console.log(Object.keys(L).length + Object.keys(PROPIOS).length, 'iconos', (s.length / 1024).toFixed(1), 'KB', faltan.length ? 'FALTAN ' + faltan.join(', ') : '');
