import { decidir, params } from '../utils/ciclo'
import { leer, guardar, leerSueno, sonarEn } from '../utils/reloj'

AppService({
  onInit(txt) {
    const p = params(txt)
    if (!p.lim) return
    const f = new Date()
    const ahora = f.getHours() * 60 + f.getMinutes()
    const s = leerSueno()
    const r = decidir({
      ahora,
      limite: +p.lim,
      ventana: +p.ven,
      inicio: s.inicio,
      fases: s.fases,
      dormido: s.dormido,
      nuevos: s.inicio >= 0 && Math.abs(s.inicio - +p.pre) > 1
    })
    // La alarma de hora limite sigue puesta pase lo que pase aqui.
    if (r.sonar) sonarEn(2, r.por, p.fin)
    const u = s.fases[s.fases.length - 1]
    const reg = leer('registro', [])
    reg.push({ h: ahora, r: r.sonar ? 1 : 0, por: r.por, u: u ? u.tipo : '-', fin: u ? u.stop : -1, d: s.dormido })
    guardar('registro', reg)
  },
  onDestroy() {}
})
