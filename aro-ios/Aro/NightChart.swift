import SwiftUI
import Charts

/// Gráfica de la noche: fases + pulso, con horas claras, zoom y selección con el dedo
struct NightChart: View {
    let report: SleepReport
    @State private var selected: Date?
    @State private var zoom = false

    private var s: SleepSession { report.session }
    private var span: TimeInterval { max(3600, s.end.timeIntervalSince(s.start)) }

    // Filas: arriba despierto, abajo profundo
    private func level(_ k: StageType?) -> Double {
        switch k {
        case .awake: return 3
        case .rem: return 2
        case .light: return 1
        case .deep: return 0
        case .none: return 1
        }
    }

    private func stage(at t: Date) -> StageType? {
        if report.awakeSegments.contains(where: { $0.start <= t && t < $0.end }) { return .awake }
        return s.stages.first(where: { $0.start <= t && t < $0.end })?.kind
    }

    private func hr(at t: Date) -> Int? {
        report.hr.min(by: { abs($0.0.timeIntervalSince(t)) < abs($1.0.timeIntervalSince(t)) })
            .flatMap { abs($0.0.timeIntervalSince(t)) <= 450 ? $0.1 : nil }
    }

    var body: some View {
        Card {
            HStack {
                Text("Tu noche").font(.subheadline.weight(.semibold)).foregroundStyle(Th.t2)
                Spacer()
                Button {
                    withAnimation(.snappy) { zoom.toggle() }
                } label: {
                    Label(zoom ? "Ver toda" : "Ampliar", systemImage: zoom ? "arrow.down.right.and.arrow.up.left" : "plus.magnifyingglass")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(Th.card, in: Capsule())
                }
                .foregroundStyle(Th.accent)
            }

            infoBar

            stagesChart
                .frame(height: 190)

            if !report.hr.isEmpty {
                hrChart.frame(height: 110)
            }

            HStack(spacing: 12) {
                ForEach([StageType.awake, .rem, .light, .deep], id: \.self) { k in
                    HStack(spacing: 5) {
                        RoundedRectangle(cornerRadius: 2).fill(Th.color(k)).frame(width: 10, height: 10)
                        Text(k.name).font(.caption).foregroundStyle(Th.t2)
                    }
                }
            }
            .frame(maxWidth: .infinity)
        }
    }

    /// Lo que pasaba en el momento que tocas
    private var infoBar: some View {
        HStack(spacing: 10) {
            if let t = selected {
                let k = stage(at: t)
                Text(Fmt.hm(t)).font(.title3.weight(.bold)).monospacedDigit()
                Capsule().fill(Th.color(k)).frame(width: 4, height: 22)
                Text(k?.name ?? "Sin datos").font(.subheadline.weight(.semibold)).foregroundStyle(Th.color(k))
                Spacer()
                if let h = hr(at: t) {
                    Label("\(h) lpm", systemImage: "heart.fill").font(.subheadline.monospacedDigit()).foregroundStyle(Th.hr)
                }
            } else {
                Image(systemName: "hand.draw.fill").foregroundStyle(Th.t3)
                Text("Desliza el dedo por la gráfica para ver cada momento").font(.footnote).foregroundStyle(Th.t3)
                Spacer()
            }
        }
        .frame(height: 28)
    }

    private var stagesChart: some View {
        Chart {
            ForEach(s.stages, id: \.self) { st in
                RectangleMark(
                    xStart: .value("Inicio", st.start), xEnd: .value("Fin", st.end),
                    yStart: .value("Fase", level(st.kind) - 0.36), yEnd: .value("Fase", level(st.kind) + 0.36)
                )
                .foregroundStyle(Th.color(st.kind).gradient)
                .cornerRadius(4)
            }
            // Escalones que unen las fases
            ForEach(s.stages, id: \.self) { st in
                LineMark(x: .value("Hora", st.start), y: .value("Fase", level(st.kind)), series: .value("s", "paso"))
                    .interpolationMethod(.stepStart)
                    .foregroundStyle(Color.white.opacity(0.18))
                    .lineStyle(StrokeStyle(lineWidth: 1))
            }
            // Despertares que detecta Aro
            ForEach(report.awakeSegments) { seg in
                RectangleMark(xStart: .value("Inicio", seg.start), xEnd: .value("Fin", max(seg.end, seg.start.addingTimeInterval(120))),
                              yStart: .value("Fase", 2.64), yEnd: .value("Fase", 3.36))
                    .foregroundStyle(Th.awake.gradient)
                    .cornerRadius(4)
                RectangleMark(xStart: .value("Inicio", seg.start), xEnd: .value("Fin", max(seg.end, seg.start.addingTimeInterval(120))),
                              yStart: .value("Fase", -0.5), yEnd: .value("Fase", 3.5))
                    .foregroundStyle(Th.awake.opacity(0.08))
            }
            if let t = selected {
                RuleMark(x: .value("Seleccion", t))
                    .foregroundStyle(Color.white.opacity(0.7))
                    .lineStyle(StrokeStyle(lineWidth: 1.5))
            }
        }
        .chartYScale(domain: -0.5...3.5)
        .chartYAxis {
            AxisMarks(position: .leading, values: [0, 1, 2, 3]) { v in
                AxisGridLine().foregroundStyle(Th.stroke)
                AxisValueLabel {
                    if let d = v.as(Double.self) {
                        Text(["Prof.", "Ligero", "REM", "Desp."][Int(d)]).font(.caption2).foregroundStyle(Th.t2)
                    }
                }
            }
        }
        .modifier(TimeAxis(start: s.start, end: s.end, zoom: zoom, selected: $selected))
    }

    private var hrChart: some View {
        let lo = (report.hr.map { $0.1 }.min() ?? 40) - 5
        let hi = (report.hr.map { $0.1 }.max() ?? 100) + 5
        return Chart {
            ForEach(0..<report.hr.count, id: \.self) { i in
                AreaMark(x: .value("Hora", report.hr[i].0), yStart: .value("lpm", lo), yEnd: .value("lpm", report.hr[i].1))
                    .interpolationMethod(.monotone)
                    .foregroundStyle(LinearGradient(colors: [Th.hr.opacity(0.35), Th.hr.opacity(0.02)], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Hora", report.hr[i].0), y: .value("lpm", report.hr[i].1))
                    .interpolationMethod(.monotone)
                    .foregroundStyle(Th.hr)
                    .lineStyle(StrokeStyle(lineWidth: 2))
            }
            if let th = report.threshold {
                RuleMark(y: .value("Umbral", th))
                    .foregroundStyle(Th.awake.opacity(0.7))
                    .lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 4]))
                    .annotation(position: .top, alignment: .trailing) {
                        Text("despierto ≥ \(th)").font(.caption2).foregroundStyle(Th.awake)
                    }
            }
            if let t = selected {
                RuleMark(x: .value("Seleccion", t)).foregroundStyle(Color.white.opacity(0.7)).lineStyle(StrokeStyle(lineWidth: 1.5))
            }
        }
        .chartYScale(domain: lo...hi)
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 3)) { _ in
                AxisGridLine().foregroundStyle(Th.stroke)
                AxisValueLabel().font(.caption2)
            }
        }
        .modifier(TimeAxis(start: s.start, end: s.end, zoom: zoom, selected: $selected))
    }
}

/// Eje de horas común: una marca por hora, zoom de 2 h desplazable y selección con el dedo
private struct TimeAxis: ViewModifier {
    let start: Date
    let end: Date
    let zoom: Bool
    @Binding var selected: Date?

    func body(content: Content) -> some View {
        let total = max(3600, end.timeIntervalSince(start))
        content
            .chartXScale(domain: start...end)
            .chartXAxis {
                AxisMarks(values: .stride(by: .hour, count: zoom ? 1 : (total > 8 * 3600 ? 2 : 1))) { _ in
                    AxisGridLine().foregroundStyle(Th.stroke)
                    AxisTick().foregroundStyle(Th.stroke)
                    AxisValueLabel(format: .dateTime.hour(.twoDigits(amPM: .omitted)).minute())
                        .font(.caption2)
                }
                if zoom {
                    AxisMarks(values: .stride(by: .minute, count: 30)) { _ in
                        AxisGridLine().foregroundStyle(Th.stroke.opacity(0.5))
                    }
                }
            }
            .chartScrollableAxes(zoom ? .horizontal : [])
            .chartXVisibleDomain(length: zoom ? min(total, 2 * 3600) : total)
            .chartXSelection(value: $selected)
    }
}
