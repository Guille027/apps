import { createWidget, widget, align, text_style } from '@zos/ui'
import { px } from '@zos/utils'
import { hhmm } from '../utils/ciclo'
import { leer } from '../utils/reloj'

const FASE = { W: 'despierto', R: 'REM', L: 'ligero', D: 'profundo', '-': 'sin fase' }

Page({
  build() {
    const reg = leer('registro', [])
    const lineas = reg.length
      ? reg.map((x) =>
          hhmm(x.h) + (x.r ? '  SUENA' : '') + '\n' + x.por + '\n' + FASE[x.u] +
          (x.fin >= 0 ? ' hasta ' + hhmm(x.fin) : '') + ' · estado ' + x.d)
      : ['Todavía no hay comprobaciones.\nMíralo mañana al levantarte.']
    lineas.forEach((t, i) =>
      createWidget(widget.TEXT, {
        x: px(60), y: px(90 + i * 118), w: px(346), h: px(108), text_size: px(24),
        color: 0xffffff, text: t, align_h: align.CENTER_H, text_style: text_style.WRAP
      })
    )
    createWidget(widget.FILL_RECT, { x: 0, y: px(90 + lineas.length * 118), w: 1, h: px(120), color: 0 })
  }
})
