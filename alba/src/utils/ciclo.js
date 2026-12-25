// Logica pura (sin APIs del reloj) para poder probarla en el ordenador.
export const DIA = 1440
export const mod = (n) => ((n % DIA) + DIA) % DIA
export const dos = (n) => (n < 10 ? '0' + n : '' + n)
export const hhmm = (m) => dos(Math.floor(mod(m) / 60)) + ':' + dos(Math.floor(mod(m)) % 60)

// Minutos transcurridos desde `t`. Si `t` va un poco por delante de ahora, cuenta como 0.
export function hace(ahora, t) {
  const d = mod(ahora - t)
  return d > DIA - 60 ? 0 : d
}

// d: { ahora, limite, ventana, inicio, fases:[{tipo,start,stop}], dormido, nuevos }
// tipo: 'W' despierto, 'R' REM, 'L' ligero, 'D' profundo
export function decidir(d) {
  const quedan = mod(d.limite - d.ahora)
  if (quedan === 0 || quedan > d.ventana + 5) return { sonar: false, por: 'fuera de la ventana' }
  if (!d.nuevos || !d.fases.length) return { sonar: false, por: 'sin datos de esta noche' }

  const orden = d.fases.slice().sort((a, b) => hace(d.ahora, b.stop) - hace(d.ahora, a.stop))
  const ult = orden[orden.length - 1]
  const prev = orden[orden.length - 2]
  const retraso = hace(d.ahora, ult.stop)
  const dormidoMin = hace(d.ahora, d.inicio)
  const segundaMitad = quedan <= d.ventana / 2

  if (dormidoMin < 60) return { sonar: false, por: 'acabas de dormirte' }

  if (retraso <= 12) {
    if (ult.tipo === 'W') return { sonar: true, por: 'ya estabas despierto' }
    if (ult.tipo === 'L') {
      // REM -> ligero es el final natural de un ciclo: el mejor momento.
      if (prev && prev.tipo === 'R') return { sonar: true, por: 'fin de ciclo' }
      // En la primera mitad se espera al fin de ciclo para dormir mas.
      if (segundaMitad) return { sonar: true, por: 'sueño ligero' }
      return { sonar: false, por: 'ligero, espero fin de ciclo' }
    }
    return { sonar: false, por: ult.tipo === 'D' ? 'sueño profundo' : 'REM' }
  }

  // El reloj va con retraso con las fases: estimar con ciclos de 90 min.
  if (segundaMitad) {
    const f = dormidoMin % 90
    if (f <= 8 || f >= 82) return { sonar: true, por: 'fin de ciclo estimado' }
  }
  return { sonar: false, por: 'fases con ' + retraso + ' min de retraso' }
}

// Minutos antes del limite en los que se comprueba.
export function comprobaciones(ventana) {
  const r = []
  for (let m = ventana; m >= 5; m -= 5) r.push(m)
  return r
}

// Proxima vez (ms) que el reloj marque esa hora.
export function proxima(ahoraMs, minutos) {
  const f = new Date(ahoraMs)
  f.setHours(Math.floor(minutos / 60), minutos % 60, 0, 0)
  if (f.getTime() <= ahoraMs + 30000) f.setDate(f.getDate() + 1)
  return f.getTime()
}

export function params(txt) {
  const o = {}
  if (typeof txt !== 'string') return o
  txt.split('&').forEach((p) => {
    const i = p.indexOf('=')
    if (i > 0) o[p.slice(0, i)] = p.slice(i + 1)
  })
  return o
}
