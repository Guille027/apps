import { createWidget, deleteWidget, widget, prop, align } from '@zos/ui'
import { showToast } from '@zos/interaction'
import { px } from '@zos/utils'
import { push } from '@zos/router'
import { dos, hhmm, proxima } from '../utils/ciclo'
import { leer, guardar, activar, desactivar, sonarEn } from '../utils/reloj'

const W = 466
const AMBAR = 0xffb454
const GRIS = 0x9a9aa8
const FONDO = 0x23232e
const VENTANAS = [20, 30, 45]

Page({
  build() {
    const cfg = leer('config', { min: 7 * 60 + 30, ven: 30 })
    let puestos = []
    const w = (tipo, o) => {
      const x = createWidget(tipo, o)
      puestos.push(x)
      return x
    }
    const limpiar = () => {
      puestos.forEach((x) => deleteWidget(x))
      puestos = []
    }
    const texto = (y, h, size, color, text, x = 40, ancho = W - 80) =>
      w(widget.TEXT, {
        x: px(x), y: px(y), w: px(ancho), h: px(h), text_size: px(size), color, text,
        align_h: align.CENTER_H, align_v: align.CENTER_V
      })
    const boton = (x, y, an, al, text, f, fondo = FONDO, color = 0xffffff, size = 28) =>
      w(widget.BUTTON, {
        x: px(x), y: px(y), w: px(an), h: px(al), radius: px(Math.floor(al / 2)),
        normal_color: fondo, press_color: 0x4a4a5c, text, color, text_size: px(size), click_func: f
      })

    const ajustes = () => {
      limpiar()
      texto(26, 34, 24, GRIS, 'Despertar antes de')
      let hora, minuto, info
      const pinta = () => {
        hora.setProperty(prop.TEXT, dos(Math.floor(cfg.min / 60)))
        minuto.setProperty(prop.TEXT, dos(cfg.min % 60))
        const t = Math.round((proxima(Date.now(), cfg.min) - Date.now()) / 60000)
        info.setProperty(prop.TEXT, 'Faltan ' + Math.floor(t / 60) + ' h ' + (t % 60) + ' min')
      }
      const suma = (n) => () => {
        cfg.min = (cfg.min + n + 1440) % 1440
        guardar('config', cfg)
        pinta()
      }
      boton(100, 66, 116, 54, '+', suma(60), FONDO, AMBAR, 36)
      boton(250, 66, 116, 54, '+', suma(5), FONDO, AMBAR, 36)
      hora = texto(122, 86, 76, 0xffffff, '', 88, 140)
      texto(118, 86, 64, GRIS, ':', 218, 30)
      minuto = texto(122, 86, 76, 0xffffff, '', 238, 140)
      boton(100, 210, 116, 54, '-', suma(-60), FONDO, AMBAR, 36)
      boton(250, 210, 116, 54, '-', suma(-5), FONDO, AMBAR, 36)
      info = texto(268, 30, 22, GRIS, '')
      VENTANAS.forEach((v, i) =>
        boton(64 + i * 116, 302, 106, 50, v + ' min', () => {
          cfg.ven = v
          guardar('config', cfg)
          ajustes()
        }, v === cfg.ven ? 0x5a4322 : FONDO, v === cfg.ven ? AMBAR : 0xffffff, 24)
      )
      boton(133, 362, 200, 56, 'Activar', () => {
        if (activar(cfg.min, cfg.ven)) activa()
        else showToast({ content: 'El reloj no aceptó la alarma' })
      }, AMBAR, 0x1a1208, 30)
      boton(163, 422, 140, 36, 'Registro', () => push({ url: 'page/registro' }), 0x000000, GRIS, 22)
      pinta()
    }

    const activa = () => {
      limpiar()
      const a = leer('activa', null)
      const f = new Date(a.limite)
      const m = f.getHours() * 60 + f.getMinutes()
      texto(44, 36, 26, AMBAR, 'Alarma activada')
      texto(84, 100, 88, 0xffffff, hhmm(m))
      texto(186, 34, 24, GRIS, 'como muy tarde')
      texto(222, 34, 24, GRIS, 'Vigilo desde las ' + hhmm(m - a.ventana))
      boton(73, 276, 156, 58, 'Probar', () => {
        sonarEn(20, 'prueba', 0)
        showToast({ content: 'Sonará en 20 s. Apaga la pantalla' })
      }, FONDO, 0xffffff, 26)
      boton(237, 276, 156, 58, 'Registro', () => push({ url: 'page/registro' }), FONDO, 0xffffff, 26)
      boton(133, 350, 200, 62, 'Desactivar', () => {
        desactivar()
        ajustes()
      }, 0x4a2020, 0xff9a9a, 28)
    }

    const a = leer('activa', null)
    if (a && a.limite > Date.now()) activa()
    else ajustes()
  }
})
