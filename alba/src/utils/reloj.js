import * as alarmas from '@zos/alarm'
import { LocalStorage } from '@zos/storage'
import { Sleep } from '@zos/sensor'
import { comprobaciones, proxima } from './ciclo'

export function leer(clave, def) {
  try {
    const v = new LocalStorage().getItem(clave)
    return v === undefined || v === null || v === '' ? def : JSON.parse(v)
  } catch (e) {
    return def
  }
}
export function guardar(clave, v) {
  try {
    new LocalStorage().setItem(clave, JSON.stringify(v))
  } catch (e) {}
}

export function leerSueno() {
  const s = new Sleep()
  try { s.updateInfo() } catch (e) {}
  const r = { inicio: -1, fases: [], dormido: -1 }
  try { r.dormido = s.getSleepingStatus() } catch (e) {}
  try { r.inicio = s.getInfo().startTime } catch (e) {}
  try {
    const c = s.getStageConstantObj()
    const t = {}
    t[c.WAKE_STAGE] = 'W'
    t[c.REM_STAGE] = 'R'
    t[c.LIGHT_STAGE] = 'L'
    t[c.DEEP_STAGE] = 'D'
    r.fases = (s.getStage() || [])
      .map((f) => ({ tipo: t[f.model], start: f.start, stop: f.stop }))
      .filter((f) => f.tipo)
  } catch (e) {}
  return r
}

export function quitarTodas() {
  try {
    ;(alarmas.getAllAlarms() || []).forEach((id) => alarmas.cancel(id))
  } catch (e) {}
}

const poner = (url, ms, param) =>
  alarmas.set({
    url,
    time: Math.floor(ms / 1000),
    param,
    store: true,
    repeat_type: alarmas.REPEAT_ONCE
  })

// Devuelve la hora limite (ms), o 0 si el reloj no acepto la alarma principal.
export function activar(minutos, ventana) {
  quitarTodas()
  const ahora = Date.now()
  const limite = proxima(ahora, minutos)
  // Primero la hora limite: no depende de ningun dato de sueño.
  if (!poner('page/despertar', limite, 'por=limite&fin=' + limite)) return 0
  const previo = leerSueno().inicio
  const p = 'lim=' + minutos + '&ven=' + ventana + '&pre=' + previo + '&fin=' + limite
  comprobaciones(ventana).forEach((m) => {
    const t = limite - m * 60000
    if (t > ahora + 60000) poner('app-service/vigia', t, p)
  })
  guardar('activa', { limite, ventana })
  guardar('registro', [])
  return limite
}

export function desactivar() {
  quitarTodas()
  guardar('activa', null)
}

export function sonarEn(segundos, por, fin) {
  return alarmas.set({
    url: 'page/despertar',
    delay: segundos,
    param: 'por=' + encodeURIComponent(por) + '&fin=' + fin,
    store: true,
    repeat_type: alarmas.REPEAT_ONCE
  })
}
