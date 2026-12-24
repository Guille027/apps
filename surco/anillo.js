// Surco web — anillo Colmi R12 (con el firmware propio): un toque para o sigue, dos pasan de canción, y el título sale en su pantalla.
// Solo donde el navegador deja usar Bluetooth (Chrome en Android y en el ordenador); en el iPhone, Safari no lo permite.
'use strict';
const Anillo = {
  S: '6e40fff0-b5a3-f393-e0a9-e50e24dcca9e', RX: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', TX: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  on: false, ap: null, rx: null, toques: 0, pos: 0, txt: '', ult: '', cola: Promise.resolve(),
  hay: () => !!(navigator.bluetooth && navigator.bluetooth.requestDevice),
  SEG: { ' ': 0, '-': 0x40, _: 8, '.': 8, "'": 2, '?': 0x53, '!': 0x0a, 0: 0x3f, 1: 6, 2: 0x5b, 3: 0x4f, 4: 0x66, 5: 0x6d, 6: 0x7d, 7: 7, 8: 0x7f, 9: 0x6f, A: 0x77, B: 0x7c, C: 0x39, D: 0x5e, E: 0x79, F: 0x71, G: 0x3d, H: 0x76, I: 6, J: 0x1e, K: 0x75, L: 0x38, M: 0x37, N: 0x54, O: 0x3f, P: 0x73, Q: 0x67, R: 0x50, S: 0x6d, T: 0x78, U: 0x3e, V: 0x3e, W: 0x2a, X: 0x76, Y: 0x6e, Z: 0x5b },
  async pulsa() {
    if (!this.hay()) return cuenta('El anillo, aquí no', window.SURCO_APK ? 'Esta versión no puede usar el Bluetooth. En Android funciona abriendo Surco en Chrome.' : /iP(hone|ad)/.test(navigator.userAgent) ? 'Apple no deja que las webs del iPhone usen el Bluetooth, así que el anillo no se puede conectar desde aquí. En Android, con Chrome, sí.' : 'Este navegador no deja usar el Bluetooth. Con Chrome en Android sí funciona.');
    if (this.on) { const a = this.ap; this.ap = null; this.manda([0x3b, 0xef]); await this.cola.catch(() => {}); try { a.gatt.disconnect(); } catch {} this.fuera(); return toast('Anillo desconectado'); }
    try { this.ap = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'COLMI' }, { namePrefix: 'Colmi' }, { namePrefix: 'R12' }], optionalServices: [this.S] }); } catch { return; }
    this.ap.addEventListener('gattserverdisconnected', () => { this.fuera(); if (this.ap) this.vuelve(0); }); toast('Conectando el anillo…');
    try { await this.conecta(); toast('Anillo conectado'); } catch { this.ap = null; this.fuera(); toast('El anillo no contesta. Acércalo y prueba otra vez'); }
  },
  async conecta() {
    const s = await (await this.ap.gatt.connect()).getPrimaryService(this.S), tx = await s.getCharacteristic(this.TX); this.rx = await s.getCharacteristic(this.RX);
    tx.addEventListener('characteristicvaluechanged', e => { const v = e.target.value; if (v.byteLength > 14 && v.getUint8(0) === 0x73 && v.getUint8(1) === 0x30 && v.getUint8(2) === 0x0f && v.getUint8(14) === 1) this.toca(); });
    await tx.startNotifications(); this.on = true; this.ult = ''; clearInterval(this.t); this.t = setInterval(() => this.pinta(), 600); this.marca();
  },
  /** Si se aleja, se vuelve a intentar un rato */
  vuelve(n) { if (n > 40) { this.ap = null; return; } setTimeout(() => { if (this.ap && !this.on) this.conecta().catch(() => this.vuelve(n + 1)); }, 3000 + n * 500); },
  fuera() { this.on = false; this.rx = null; clearInterval(this.t); this.marca(); },
  marca() { const b = $('#sAni'); if (b) b.textContent = this.on ? 'Anillo conectado' : 'Anillo'; },
  toca() { clearTimeout(this.tt); if (++this.toques > 1) { this.toques = 0; return next(); } this.tt = setTimeout(() => { this.toques = 0; toggle(); }, 600); },
  manda(b) { const rx = this.rx; if (!rx) return; const p = new Uint8Array(16); p.set(b.slice(0, 15)); p[15] = p.reduce((a, x) => a + x, 0) & 255; this.cola = this.cola.then(() => rx.writeValueWithResponse ? rx.writeValueWithResponse(p) : rx.writeValue(p)).catch(() => {}); },
  pinta() {
    const q = P.cur; let w; if (!q) w = null;
    else if (audio.paused) w = 'PAUSA';
    else { const t = [...partes(q).t.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')].map(c => c in this.SEG ? c : ' ').join(''); if (t.length <= 5) w = t.padEnd(5); else { const s = `     ${t}     `; if (s !== this.txt) { this.txt = s; this.pos = 0; } w = s.substr(this.pos, 5); this.pos = (this.pos + 1) % (s.length - 4); } }
    if (w === this.ult) return; this.ult = w; this.manda(w ? [0x3b, 0xee, 2, ...[...w].map(c => this.SEG[c]), 0, 0] : [0x3b, 0xef]);
  },
};
