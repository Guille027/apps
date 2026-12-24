// Surco web — el tocadiscos. La aguja es la barra de tiempo: avanza hacia el centro según suena, y se puede coger con el dedo.
'use strict';
const Disco = (() => {
  // medidas en un cuadro de 390 × 404: centro y radio del disco, eje del brazo y punta de la aguja (respecto al eje)
  const CX = 195, CY = 206, RD = 160, PX = 355, PY = 50, AX = -27.1, AY = 236;
  const FUERA = 0.955, DENTRO = 0.55, LARGO = Math.hypot(AX, AY), DIS = Math.hypot(PX - CX, PY - CY), G = 180 / Math.PI;
  const haciaCentro = Math.atan2(PX - CX, CY - PY) * G, desvio = Math.atan2(-AX, AY) * G;
  /** Giro del brazo para que la aguja caiga a esa distancia del centro */
  const giroPara = r => haciaCentro - Math.acos(Math.max(-1, Math.min(1, (DIS * DIS + LARGO * LARGO - r * r) / (2 * DIS * LARGO)))) * G - desvio;
  const REPOSO = giroPara(RD * 1.2), giroDe = f => giroPara(RD * (FUERA - (FUERA - DENTRO) * f));

  let caja, vin, disco, gal, brazo, sombra, burbuja, anim, ritmo = 0, meta = 0, raf = 0, pos = 0, suena = false, coge = false, alSoltar = null, alTocar = null;

  /** Textura de surcos: se dibuja una vez */
  function surcos(c, lado = 1002) {
    c.width = c.height = lado; const x = c.getContext('2d'), R = lado / 2; x.translate(R, R);
    x.fillStyle = '#0c0b0b'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
    let s = 7, k = 0; const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let r = R * 0.975; r > R * 0.49; r -= 1.5) { k = Math.max(-1, Math.min(1, (k + azar() * 0.5 - 0.25) * 0.96)); const v = 23 + k * 9 + azar() * 9; x.strokeStyle = `rgb(${v + 1},${v},${v})`; x.lineWidth = 0.9; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
    for (const g of [0.875, 0.785, 0.69, 0.6]) { x.strokeStyle = '#080808'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, R * g, 0, 7); x.stroke(); x.strokeStyle = '#2d2b2b'; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, R * g + 3, 0, 7); x.stroke(); }
    x.strokeStyle = '#050505'; x.lineWidth = 8; x.beginPath(); x.arc(0, 0, R * 0.984, 0, 7); x.stroke();
    x.strokeStyle = '#4c4a48'; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, R * 0.994, 0, 7); x.stroke();
  }
  /** El mismo vinilo, como imagen, para las fundas y las miniaturas */
  function imagen() { const c = document.createElement('canvas'); surcos(c, 480); c.toBlob(b => { if (b) document.documentElement.style.setProperty('--vinilo', `url("${URL.createObjectURL(b)}")`); }); }
  const pieza = clase => `<g class="${clase}"><rect x="-10" y="-47" width="20" height="25" rx="4.5"/><rect x="-3.2" y="-24" width="6.4" height="26"/><path class="tubo" d="M0 6V140C0 168-3.500 178-10 195L-17 212"/><g transform="translate(-17 211) rotate(22)"><path d="M-5 -6h10l4.500 9v27a5.500 5.500 0 0 1-5.500 5.500h-8a5.500 5.500 0 0 1-5.500-5.500V3z"/><path class="una" d="M8 9l11-3"/></g></g>`;

  function monta(donde) {
    donde.innerHTML = `<div class="gd"><div class="gd-plato"><svg viewBox="0 0 352 352"><circle cx="176" cy="176" r="171.600" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="2.800" stroke-dasharray="2.700 4.480"/></svg></div>
      <div class="gd-disco"><div class="gd-vin"><canvas></canvas><div class="gd-gal"></div></div><div class="gd-luz"></div></div><div class="gd-eje"></div>
      <svg class="gd-brazo" viewBox="0 0 390 404"><defs><linearGradient id="gdM" x1="0" x2="1"><stop offset="0" stop-color="#8d8983"/><stop offset=".34" stop-color="#fffdf8"/><stop offset=".68" stop-color="#cbc6bd"/><stop offset="1" stop-color="#7c7872"/></linearGradient><linearGradient id="gdT" x1="0" x2="1"><stop offset="0" stop-color="#9b9790"/><stop offset=".4" stop-color="#fff"/><stop offset="1" stop-color="#8a867f"/></linearGradient><radialGradient id="gdB" cx=".36" cy=".3"><stop offset="0" stop-color="#fffdf8"/><stop offset=".55" stop-color="#d3cec5"/><stop offset="1" stop-color="#8d8982"/></radialGradient><filter id="gdS" x="-60%" y="-30%" width="240%" height="170%"><feGaussianBlur stdDeviation="4.500"/></filter></defs>
        <circle class="gd-base" cx="${PX}" cy="${PY}" r="29"/><circle class="gd-aro" cx="${PX}" cy="${PY}" r="28.400"/>
        <g class="gd-som" filter="url(#gdS)"><g class="gd-g" transform-origin="${PX} ${PY}"><g transform="translate(${PX} ${PY})">${pieza('negra')}</g></g></g>
        <g class="gd-lev"><g class="gd-g"><g transform="translate(${PX} ${PY})"><g class="metal"><rect x="-10" y="-47" width="20" height="25" rx="4.500" fill="url(#gdM)"/><path d="M-10 -40.500h20M-10 -34.500h20M-10 -28.500h20" stroke="#000" stroke-opacity=".2" stroke-width="1.200"/><rect x="-3.200" y="-24" width="6.400" height="26" fill="url(#gdT)"/>
          <path d="M0 6V140C0 168-3.500 178-10 195L-17 212" fill="none" stroke="#8b877f" stroke-width="7.400" stroke-linecap="round"/><path d="M-.6 6V140C-.6 168-4.100 178-10.600 195L-17.600 212" fill="none" stroke="#e9e5dc" stroke-width="4.600" stroke-linecap="round"/><path d="M-1.300 8V140C-1.300 168-4.800 178-11.300 195" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/>
          <g transform="translate(-17 211) rotate(22)"><path d="M8 10l11.500-3" stroke="#d8d3ca" stroke-width="2.600" stroke-linecap="round"/><path d="M-5 -6h10l4.500 9v27a5.500 5.500 0 0 1-5.500 5.500h-8a5.500 5.500 0 0 1-5.500-5.500V3z" fill="#efeae0"/><path d="M-5 -6h10l4.500 9h-19z" fill="#bdb8ae"/><rect class="gd-cap" x="-6" y="14" width="12" height="17" rx="2.500"/><circle cx="-3.500" cy="8.500" r="1.200" fill="#8d8982"/><circle cx="3.500" cy="8.500" r="1.200" fill="#8d8982"/></g></g></g></g></g>
        <circle cx="${PX}" cy="${PY}" r="17.500" fill="url(#gdB)"/><circle cx="${PX}" cy="${PY}" r="17" fill="none" stroke="#000" stroke-opacity=".18"/><circle cx="${PX}" cy="${PY}" r="6" fill="#34312f"/><circle cx="${PX - 1.500}" cy="${PY - 1.700}" r="1.500" fill="#fff" fill-opacity=".5"/>
        <circle class="gd-mano" r="40" fill="#000" fill-opacity="0"/></svg><output class="gd-bur"></output></div>`;
    caja = donde.firstElementChild; disco = caja.querySelector('.gd-disco'); vin = caja.querySelector('.gd-vin'); gal = caja.querySelector('.gd-gal'); brazo = [...caja.querySelectorAll('.gd-g')]; burbuja = caja.querySelector('.gd-bur');
    surcos(vin.querySelector('canvas'));
    if (vin.animate) { anim = vin.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 3800, iterations: Infinity }); anim.pause(); }
    gira(REPOSO); mano(); gestos();
  }
  let ahora = REPOSO;
  function gira(g) { ahora = g; for (const b of brazo) b.style.transform = `rotate(${g.toFixed(2)}deg)`; }
  /** El plato coge velocidad y frena, como uno de verdad */
  function marcha(on) {
    meta = on ? 1 : 0; if (!anim) return; cancelAnimationFrame(raf);
    if (on) anim.play();
    let t = performance.now();
    const paso = n => { const d = Math.min(60, n - t); t = n; ritmo += (meta - ritmo) * Math.min(1, d / (meta ? 260 : 420)); if (Math.abs(meta - ritmo) < 0.02) { ritmo = meta; anim.playbackRate = ritmo || 1; if (!meta) anim.pause(); return; } anim.playbackRate = Math.max(0.01, ritmo); raf = requestAnimationFrame(paso); };
    raf = requestAnimationFrame(paso);
  }
  /** Qué hace la app ahora mismo: suena, en pausa (la aguja se levanta) o sin disco (el brazo descansa) */
  function estado({ on, f, hay }) {
    if (!caja) return;
    if (on !== suena) { suena = on; marcha(on); caja.classList.toggle('suena', on); }
    if (coge) return;
    pos = f; gira(hay ? giroDe(Math.max(0, Math.min(1, f || 0))) : REPOSO); mano();
  }
  function mano() { const a = (ahora + desvio) / G, m = caja && caja.querySelector('.gd-mano'); if (m) { m.setAttribute('cx', PX - Math.sin(a) * (LARGO - 8)); m.setAttribute('cy', PY + Math.cos(a) * (LARGO - 8)); } }
  const etiqueta = html => { gal.innerHTML = html; };
  /** Cambia el disco: el que hay sale por un lado y el nuevo entra por el otro */
  function cambia(html, dir) {
    if (!caja || !dir || !disco.animate || matchMedia('(prefers-reduced-motion: reduce)').matches || caja.getBoundingClientRect().width < 10) return etiqueta(html);
    const viejo = disco.cloneNode(true), c0 = vin.querySelector('canvas'), c1 = viejo.querySelector('canvas'); c1.width = c0.width; c1.height = c0.height; c1.getContext('2d').drawImage(c0, 0, 0);
    viejo.querySelector('.gd-vin').style.transform = getComputedStyle(vin).transform; const x0 = disco.style.transform || 'none';
    disco.after(viejo); etiqueta(html); gira(REPOSO);
    viejo.animate([{ transform: x0 }, { transform: `translateX(${-dir * 125}%) rotate(${-dir * 16}deg)` }], { duration: 340, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }).onfinish = () => viejo.remove();
    disco.style.transform = ''; disco.animate([{ transform: `translateX(${dir * 125}%) rotate(${dir * 16}deg)` }, { transform: 'none' }], { duration: 520, delay: 150, easing: 'cubic-bezier(.16,.9,.3,1.04)', fill: 'backwards' });
    setTimeout(() => viejo.remove(), 900);
  }

  function gestos() {
    const m = caja.querySelector('.gd-mano'); let f = 0;
    const lee = e => { const b = caja.getBoundingClientRect(), k = 390 / b.width, r = Math.hypot((e.clientX - b.left) * k - CX, (e.clientY - b.top) * k - CY) / RD; f = Math.max(0, Math.min(1, (FUERA - r) / (FUERA - DENTRO))); gira(giroDe(f)); mano(); if (alSoltar) burbuja.textContent = alSoltar.texto(f); };
    m.addEventListener('pointerdown', e => { if (!alSoltar || !alSoltar.puede()) return; e.preventDefault(); e.stopPropagation(); m.setPointerCapture(e.pointerId); coge = true; f = pos; caja.classList.add('coge'); burbuja.textContent = alSoltar.texto(f); });
    m.addEventListener('pointermove', e => { if (coge) lee(e); });
    const fin = si => e => { if (!coge) return; coge = false; caja.classList.remove('coge'); if (si) { pos = f; alSoltar.suelta(f); } };
    m.addEventListener('pointerup', fin(true)); m.addEventListener('pointercancel', fin(false));
    m.addEventListener('touchstart', e => { if (alSoltar && alSoltar.puede()) e.preventDefault(); }, { passive: false });
  }
  return {
    monta, imagen, estado, etiqueta, cambia, conAguja: o => { alSoltar = o; }, get cogida() { return coge; }, get disco() { return disco; }, get caja() { return caja; }, surcos,
  };
})();
