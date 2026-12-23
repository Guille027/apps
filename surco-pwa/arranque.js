'use strict';
// ============================================================ arranque

/** Entrar, crear cuenta o usarla sin cuenta */
async function puerta(aviso) {
  const g = $('#gate'); g.classList.remove('hidden');
  // dirección de prueba con invitación incluida (https://…#CÓDIGO)
  const inv = surco.invitacion(); let nueva = !!inv; if (inv) $('#gInv').value = inv;
  const pinta = () => {
    $('#gInv').classList.toggle('hidden', !nueva); $('#gateGo').textContent = nueva ? 'Crear cuenta' : 'Entrar';
    $('#gCam').textContent = nueva ? 'Ya tengo cuenta' : 'Tengo una invitación'; $('#gPas').autocomplete = nueva ? 'new-password' : 'current-password';
  };
  pinta(); $('#gateErr').textContent = aviso || '';
  const estado = () => { const s = surco.srv(); $('#gEst').textContent = s.base ? '' : s.hay ? 'No se puede conectar con el servidor' : 'El servidor todavía no está en marcha. De momento puedes usarla con tus archivos.'; };
  surco.conecta().then(estado);
  await new Promise(fin => {
    const sale = () => { g.classList.add('hidden'); fin(); };
    $('#gCam').onclick = () => { nueva = !nueva; pinta(); };
    $('#gSolo').onclick = () => { surco.setSolo(true); sale(); };
    $('#gForm').onsubmit = async e => {
      e.preventDefault(); const b = $('#gateGo'); if (b.disabled) return; b.disabled = true; $('#gateErr').textContent = '';
      try {
        // la invitación puede traer también la dirección del servidor: dirección#CÓDIGO
        let cod = $('#gInv').value.trim(); const m = /^(\S+)#([\w-]+)$/.exec(cod.replace(/\s+/g, ''));
        if (nueva && m) { if (!await surco.setServidor(m[1])) throw new Error('Ese servidor no responde. Comprueba que está encendido'); cod = m[2]; }
        await surco.entra({ nombre: $('#gNom').value, pass: $('#gPas').value, ...(nueva ? { invitacion: cod } : {}) }, nueva); document.activeElement && document.activeElement.blur(); sale(); }
      catch (x) { $('#gateErr').textContent = x.message; const f = $('#gForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); }
      finally { b.disabled = false; }
    };
  });
}

/** Instalada en el iPhone: iOS a veces da una altura sin contar la barra de estado, y todo queda subido.
 *  Se coge la mayor altura fiable: la de la ventana, la de 100vh o la de la pantalla entera. */
function ajustaAlto() {
  const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone, vert = innerWidth < innerHeight;
  let alto = 0;
  if (inst && vert && /iPhone|iPod/.test(navigator.userAgent)) {
    const m = document.createElement('div'); m.style.cssText = 'position:fixed;top:0;height:100vh;width:0;visibility:hidden'; document.body.append(m); const vh = m.offsetHeight; m.remove();
    const p = Math.max(screen.height, screen.width); alto = Math.max(innerHeight, vh); if (p - alto > 0 && p - alto < 80) alto = p;
  }
  document.documentElement.style.setProperty('--alto', alto ? alto + 'px' : '100%');
}
ajustaAlto(); for (const e of ['resize', 'pageshow', 'orientationchange']) addEventListener(e, () => { ajustaAlto(); setTimeout(ajustaAlto, 350); });
// al cerrar el teclado iOS deja la página corrida
const enSuSitio = () => { if (scrollY || scrollX) scrollTo(0, 0); };
document.addEventListener('focusout', () => setTimeout(enSuSitio, 60)); addEventListener('scroll', () => { if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) enSuSitio(); });

// en una conversación, la caja de escribir se queda justo encima del teclado
if (window.visualViewport) { const vv = visualViewport, tec = () => { const k = Math.max(0, $('#main').clientHeight - vv.height - vv.offsetTop), a = k > 120 && $('#chF') ? k : 0; document.documentElement.style.setProperty('--tecl', a + 'px'); if (a && document.activeElement?.id === 'chX') { $('#view').scrollTop = 1e9; } }; vv.addEventListener('resize', tec); vv.addEventListener('scroll', tec); }

// nada de zoom
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

(async function start() {
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // versión nueva: se aplica sola si no hay nada sonando
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && audio.paused && $('#gate').classList.contains('hidden')) location.reload(); });
  }
  await surco.abre();
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!instalada && /iPhone|iPad/.test(navigator.userAgent)) $('#gIns').classList.remove('hidden');
  if (!surco.yo() && !surco.solo()) await puerta();
  else surco.conecta();
  CFG = surco.cfgGet();
  paintModes();
  await reload();
  router.go('home');
  recuperaCola(); socTrae();
  if (surco.ls.get('version') !== surco.VERSION) { avisa('v' + surco.VERSION, 'Surco se ha actualizado: ya puedes añadir amigos, ver qué escuchan y pasarles canciones', 'amigos'); surco.ls.set('version', surco.VERSION); }
  surco.on('conexion', () => { if (surco.conectado()) { calientaVista(); if (P.cur && audio.paused) calienta([P.cur], 1); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let av = false;
  surco.on('sesion', async () => { if (av) return; av = true; await surco.sal(); await surco.abre(); await puerta('Tu sesión ha caducado. Entra otra vez'); av = false; await reload(); router.go('home'); });
})();
