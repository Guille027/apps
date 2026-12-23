// Mezcla de bibliotecas entre dispositivos. El mismo archivo lo usan el servidor y la app.
// Estado: { songs:{id:{…,u}}, lists:{id:{…,u}}, plays:{dispositivo:{id:n}}, recent:{id:fecha},
//           hist:{dispositivo:{v, t:{id:[escuchas,última,saltos,primera,horas,ms]}, d:{día:[escuchas,ms]}, x:{'a>b':n}}} }
// En canciones y listas gana el cambio más reciente (u); lo borrado queda marcado con del.
(function (root) {
  const vacio = () => ({ songs: {}, lists: {}, plays: {}, recent: {}, hist: {} });
  const ok = k => typeof k === 'string' && k.length > 0 && k.length <= 64 && !['__proto__', 'constructor', 'prototype'].includes(k);
  const obj = x => (x && typeof x === 'object' && !Array.isArray(x)) ? x : {};
  const gana = (a, b) => !b || (a.u || 0) > (b.u || 0) || ((a.u || 0) === (b.u || 0) && JSON.stringify(a) > JSON.stringify(b));

  /** Mete en «base» lo que traiga «otro». Devuelve solo lo que ha cambiado (o null). */
  function mezclar(base, otro) {
    const ch = vacio(); let n = 0;
    otro = obj(otro);
    for (const tipo of ['songs', 'lists']) {
      for (const [id, x] of Object.entries(obj(otro[tipo]))) {
        if (!ok(id) || !x || typeof x !== 'object') continue;
        if (gana(x, base[tipo][id])) { base[tipo][id] = x; ch[tipo][id] = x; n++; }
      }
    }
    for (const [d, m] of Object.entries(obj(otro.plays))) {
      if (!ok(d)) continue;
      for (const [id, v] of Object.entries(obj(m))) {
        if (!ok(id) || !(v > 0)) continue;
        const b = base.plays[d] = base.plays[d] || {};
        if (v > (b[id] || 0)) { b[id] = v; (ch.plays[d] = ch.plays[d] || {})[id] = v; n++; }
      }
    }
    for (const [id, t] of Object.entries(obj(otro.recent))) {
      if (ok(id) && t > (base.recent[id] || 0)) { base.recent[id] = t; ch.recent[id] = t; n++; }
    }
    base.hist = base.hist || {};
    for (const [d, x] of Object.entries(obj(otro.hist))) {   // cada móvil solo escribe el suyo: vale el más nuevo
      if (ok(d) && x && typeof x === 'object' && (x.v || 0) > ((base.hist[d] || {}).v || 0)) { base.hist[d] = x; ch.hist[d] = x; n++; }
    }
    const rs = Object.entries(base.recent);
    if (rs.length > 120) base.recent = Object.fromEntries(rs.sort((a, b) => b[1] - a[1]).slice(0, 80));
    return n ? ch : null;
  }
  const M = { vacio, mezclar };
  if (typeof module !== 'undefined') module.exports = M; else root.Mezcla = M;
})(typeof self !== 'undefined' ? self : this);
