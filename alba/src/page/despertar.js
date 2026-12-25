import { createWidget, widget, align } from '@zos/ui'
import { px } from '@zos/utils'
import { exit } from '@zos/router'
import { Vibrator, VIBRATOR_SCENE_TIMER } from '@zos/sensor'
import { setPageBrightTime, pauseDropWristScreenOff, pausePalmScreenOff } from '@zos/display'
import { onGesture, offGesture, onKey, offKey } from '@zos/interaction'
import { params, hhmm } from '../utils/ciclo'
import { desactivar, sonarEn } from '../utils/reloj'

const FRASES = { limite: 'Es tu hora límite', prueba: 'Esto es una prueba' }

Page({
  state: { atendida: false, por: '', fin: 0, vib: null },
  onInit(txt) {
    const p = params(txt)
    this.state.por = decodeURIComponent(p.por || '')
    this.state.fin = +p.fin || 0
    // Vibrar cuanto antes, antes de dibujar nada.
    this.state.vib = new Vibrator()
    this.state.vib.start({ mode: VIBRATOR_SCENE_TIMER })
    try { setPageBrightTime({ brightTime: 600000 }) } catch (e) {}
    try { pauseDropWristScreenOff({ duration: 0 }) } catch (e) {}
    try { pausePalmScreenOff({ duration: 0 }) } catch (e) {}
    // Solo se para con los botones de la pantalla.
    onGesture({ callback: () => true })
    onKey({ callback: () => true })
  },
  build() {
    const st = this.state
    const f = new Date()
    const texto = (y, h, size, color, text) =>
      createWidget(widget.TEXT, {
        x: px(40), y: px(y), w: px(386), h: px(h), text_size: px(size), color, text,
        align_h: align.CENTER_H, align_v: align.CENTER_V
      })
    texto(56, 40, 30, 0xffb454, 'Buenos días')
    texto(96, 110, 96, 0xffffff, hhmm(f.getHours() * 60 + f.getMinutes()))
    texto(208, 36, 24, 0x9a9aa8, FRASES[st.por] || 'Motivo: ' + st.por)

    const cerrar = () => {
      st.atendida = true
      st.vib.stop()
      exit()
    }
    createWidget(widget.BUTTON, {
      x: px(83), y: px(262), w: px(300), h: px(78), radius: px(39),
      normal_color: 0xffb454, press_color: 0xc98a35, color: 0x1a1208,
      text: 'Levantarme', text_size: px(32),
      click_func: () => {
        // La prueba no toca la alarma de verdad.
        if (st.por !== 'prueba') desactivar()
        cerrar()
      }
    })
    // Posponer solo si cabe antes de la hora limite.
    if (st.fin - Date.now() > 6 * 60000) {
      createWidget(widget.BUTTON, {
        x: px(133), y: px(354), w: px(200), h: px(58), radius: px(29),
        normal_color: 0x23232e, press_color: 0x4a4a5c, color: 0xffffff,
        text: '5 min más', text_size: px(26),
        click_func: () => {
          sonarEn(300, 'pospuesta', st.fin)
          cerrar()
        }
      })
    }
  },
  onDestroy() {
    const st = this.state
    if (st.vib) st.vib.stop()
    offGesture()
    offKey()
    // Si se cerro sin tocar un boton, vuelve a sonar en 1 min (hasta 15 min tras el limite).
    if (!st.atendida && st.por !== 'prueba' && Date.now() < st.fin + 15 * 60000) {
      sonarEn(60, st.por, st.fin)
    }
  }
})
