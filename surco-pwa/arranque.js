'use strict';
// ============================================================ arranque

/** Entrar, crear cuenta o usarla sin cuenta */
async function puerta(aviso) {
  const g = $('#gate'); g.classList.remove('hidden'); $('#gateArte').innerHTML = gateArte;
  // dirección de prueba con invitación incluida (https://…#CÓDIGO)
  const inv = surco.invitacion(); let nueva = !!inv; if (inv) $('#gInv').value = inv;
  el('gOjo', () => { const p = $('#gPas'), v = p.type === 'password'; p.type = v ? 'text' : 'password'; $('#gOjo').classList.toggle('on', v); $('#gOjo').setAttribute('aria-pressed', v); });
  el('gOlv', () => { $('#gateErr').textContent = 'Pídele a quien te invitó que te ponga otra: está en sus Ajustes, en Administrar.'; });
  const pinta = () => {
    $('#gInvC').classList.toggle('hidden', !nueva); $('#gateGo').textContent = nueva ? 'Crear cuenta' : 'Entrar'; $('#gNomL').textContent = nueva ? 'Elige un nombre de usuario' : 'Usuario'; $('#gPasL').textContent = nueva ? 'Elige una contraseña (8 letras o más)' : 'Contraseña'; $('#gOlv').classList.toggle('hidden', nueva);
    $('#gCam').textContent = nueva ? 'Ya tengo cuenta' : 'Tengo una invitación'; $('#gPas').autocomplete = nueva ? 'new-password' : 'current-password';
  };
  pinta(); $('#gateErr').textContent = aviso || '';
  // sin servidor no se puede entrar: entonces lo primero es usarla con lo que tengas
  const estado = () => { const s = surco.srv(), no = !s.hay && !nueva; g.classList.toggle('sinS', no); $('#gSolo').className = no ? 'bt pri ancho' : 'lnk'; $('#gSolo').textContent = no ? 'Usar con mi música' : 'Usar sin cuenta'; $('#gEst').textContent = s.base || no ? '' : 'Ahora mismo no hay conexión con el servidor. Puedes probar otra vez en un rato.'; }; estado();
  surco.conecta().then(estado);
  await new Promise(fin => {
    const sale = () => { g.classList.add('hidden'); fin(); };
    $('#gCam').onclick = () => { nueva = !nueva; pinta(); estado(); };
    $('#gSolo').onclick = () => { surco.setSolo(true); sale(); };
    $('#gForm').onsubmit = async e => {
      e.preventDefault(); const b = $('#gateGo'); if (b.disabled) return; const f0 = ['#gNom', '#gPas', ...(nueva ? ['#gInv'] : [])].map(x => $(x)).find(i => !i.value.trim()); if (f0) { $('#gateErr').textContent = f0.id === 'gNom' ? 'Falta tu nombre de usuario' : f0.id === 'gPas' ? 'Falta la contraseña' : 'Falta la invitación'; return f0.focus(); } b.disabled = true; $('#gateErr').textContent = '';
      try {
        // la invitación puede traer también la dirección del servidor: dirección#CÓDIGO
        let cod = $('#gInv').value.trim(); const m = /^(\S+)#([\w-]+)$/.exec(cod.replace(/\s+/g, ''));
        if (nueva && m) { if (!await surco.setServidor(m[1])) throw new Error('Ese servidor no responde. Comprueba que está encendido'); cod = m[2]; }
        await surco.entra({ nombre: $('#gNom').value, pass: $('#gPas').value, ...(nueva ? { invitacion: cod } : {}) }, nueva); document.activeElement && document.activeElement.blur(); sale(); }
      catch (x) { $('#gateErr').textContent = x.message; const f = $('#gForm'); f.classList.remove('tiembla'); void f.offsetWidth; f.classList.add('tiembla'); }
      finally { b.disabled = false; }
    };
  });
}

/** El dibujo de la entrada: medio disco enorme con la aguja puesta */
const gateArte = `<svg viewBox="0 0 390 300" preserveAspectRatio="xMaxYMax slice"><rect width="390" height="300" fill="#E9512E"/><circle cx="150" cy="320" r="262" fill="#141110"/><g fill="none" stroke="#2e2927" stroke-width="2"><circle cx="150" cy="320" r="248"/><circle cx="150" cy="320" r="234"/><circle cx="150" cy="320" r="220"/><circle cx="150" cy="320" r="206"/><circle cx="150" cy="320" r="192"/><circle cx="150" cy="320" r="178"/><circle cx="150" cy="320" r="164"/><circle cx="150" cy="320" r="150"/><circle cx="150" cy="320" r="136"/></g><circle cx="150" cy="320" r="112" fill="#F6E7CE"/><circle cx="150" cy="320" r="72" fill="#F3B23C"/><circle cx="150" cy="320" r="9" fill="#141110"/><path d="M330 92v32c0 26-8 38-24 56l-32 34" fill="none" stroke="#F6E7CE" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M282 190l22 20-34 38-24-22z" fill="#1F2A44"/><path d="M262 218l10 9-11 12-10-9z" fill="#E9512E"/><circle cx="330" cy="96" r="31" fill="#1F2A44"/><circle cx="330" cy="96" r="12" fill="#F6E7CE"/></svg>`;

/** Instalada en el iPhone: iOS a veces da una altura sin contar la barra de estado, y todo queda subido.
 *  Se coge la mayor altura fiable: la de la ventana, la de 100vh o la de la pantalla entera. */
function ajustaAlto() {
  const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone, vert = innerWidth < innerHeight;
  let alto = 0;
  if (inst && vert && /iPhone|iPod/.test(navigator.userAgent)) {
    const m = document.createElement('div'); m.style.cssText = 'position:fixed;top:0;height:100vh;width:0;visibility:hidden'; document.body.append(m); const vh = m.offsetHeight; m.remove();
    const p = Math.max(screen.height, screen.width); alto = Math.max(innerHeight, vh); if (p - alto > 0 && p - alto < 80) alto = p;
  }
  raiz.style.setProperty('--alto', alto ? alto + 'px' : '100%');
}
ajustaAlto(); for (const e of ['resize', 'pageshow', 'orientationchange']) addEventListener(e, () => { ajustaAlto(); setTimeout(ajustaAlto, 350); });
// al cerrar el teclado iOS deja la página corrida
const enSuSitio = () => { if (scrollY || scrollX) scrollTo(0, 0); for (const e of [document.body, $('#main'), $('#now')]) if (e.scrollTop || e.scrollLeft) e.scrollTop = e.scrollLeft = 0; };
addEventListener('scroll', e => { if (e.target === document.body || e.target.id === 'main' || e.target.id === 'now') enSuSitio(); }, true);
document.addEventListener('focusout', () => setTimeout(enSuSitio, 60)); addEventListener('scroll', () => { if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) enSuSitio(); });

// lo que lleva una caja de escribir (los mensajes y las ventanas) se queda justo encima del teclado
if (window.visualViewport) { const vv = visualViewport, tec = () => { const k = Math.max(0, $('#main').clientHeight - vv.height - vv.offsetTop), a = k > 120 && ($('#chF') || hayModal()) ? k : 0; raiz.style.setProperty('--tecl', a + 'px'); if (a && document.activeElement?.id === 'chX') $('#view').scrollTop = 1e9; }; vv.addEventListener('resize', tec); vv.addEventListener('scroll', tec); }

// nada de zoom
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// en Android (y en el ordenador) el navegador deja instalarla con un botón
let instala = null;
const pintaInstala = () => { $('#gInsB').classList.toggle('hidden', !instala); if (router.cur?.page === 'settings' && !hayModal()) router.render(true); };
const instalaYa = async () => { const p = instala; if (!p) return; instala = null; p.prompt(); await p.userChoice.catch(() => {}); pintaInstala(); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instala = e; pintaInstala(); });
addEventListener('appinstalled', () => { instala = null; pintaInstala(); toast('Instalada. Ábrela desde su icono'); });
$('#gInsB').onclick = instalaYa;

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
  CFG = surco.cfgGet(); pintaTinte();
  paintModes();
  await reload();
  router.go('home');
  recuperaCola(); socTrae();
  if (surco.ls.get('version') !== surco.VERSION) { avisa('v' + surco.VERSION, 'Surco estrena diseño, modo DJ, jams, fusiones y listas entre varios', 'amigos'); surco.ls.set('version', surco.VERSION); }
  // un corte de unos segundos no se anuncia: se arregla solo
  let caido = 0; const red = () => { const no = !!surco.yo() && surco.srv().hay && !surco.enLinea(); clearTimeout(red.t); if (!no) { caido = 0; return raiz.classList.remove('sinservidor'); } if (!caido) caido = Date.now(); const q = 7000 - (Date.now() - caido); if (q > 0) red.t = setTimeout(red, q); else raiz.classList.add('sinservidor'); };
  surco.on('conexion', red); el('sinred', async () => { toast('Conectando…'); toast(await surco.conecta() ? 'Conectado' : 'Sigue sin responder'); });
  surco.on('conexion', () => { if (surco.conectado()) { calientaVista(); if (P.cur && audio.paused) calienta([P.cur], 1); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let av = false;
  surco.on('sesion', async () => { if (av) return; av = true; await surco.sal(); await surco.abre(); await puerta('Tu sesión ha caducado. Entra otra vez'); av = false; await reload(); router.go('home'); });
})();
