'use strict';
// Solo en la APK: lo que un navegador haría y un WebView no
window.SURCO_APK = 1;
try { delete Navigator.prototype.serviceWorker; } catch {}
(() => {
  const N = window.SurcoN || { meta() {}, estado() {}, pos() {}, comparte() {}, archivo() {} }, ac = {};
  let m = null, e = 'none';
  if (!window.MediaMetadata) window.MediaMetadata = class { constructor(o) { Object.assign(this, o); } };
  const ms = {
    get metadata() { return m; }, set metadata(x) { m = x; if (x) { const a = x.artwork && x.artwork[0]; N.meta(x.title || '', x.artist || '', x.album || '', a ? new URL(a.src, location.href).href : ''); } },
    get playbackState() { return e; }, set playbackState(x) { e = x; N.estado(x === 'playing'); },
    setActionHandler(k, f) { ac[k] = f; }, setPositionState(p) { if (p) N.pos(p.duration || 0, p.position || 0); },
  };
  Object.defineProperty(navigator, 'mediaSession', { value: ms, configurable: true });
  window.__mando = (k, t) => { const f = ac[k]; if (f) f({ action: k, seekTime: t }); };
  const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  Object.defineProperty(navigator, 'share', { value: async o => {
    if (o.files && o.files.length) { const f = o.files[0]; N.archivo(f.name, f.type || 'application/octet-stream', await b64(f)); }
    else N.comparte([o.text || o.title, o.url].filter(Boolean).join('\n'));
  }, configurable: true });
})();
