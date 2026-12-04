import SwiftUI
import Charts

struct SleepView: View {
    @EnvironmentObject var ring: Ring
    @EnvironmentObject var store: Store
    @State private var selected: String?

    private var keys: [String] { store.sleeps.keys.sorted(by: >) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    StatusPill().frame(maxWidth: .infinity, alignment: .leading)
                    if keys.isEmpty {
                        emptyState
                    } else {
                        dayPicker
                        if let k = selected ?? keys.first, let s = store.sleeps[k] {
                            SleepReportView(report: SleepAnalyzer.analyze(s, store: store))
                        }
                    }
                }
                .padding(16)
            }
            .background(Th.bg.ignoresSafeArea())
            .navigationTitle("Sueño")
            .refreshable { await ring.syncAndWait() }
        }
    }

    private var emptyState: some View {
        Card {
            Image(systemName: "moon.zzz.fill").font(.largeTitle).foregroundStyle(Th.accent)
            Text("Aún no hay noches").font(.title3.weight(.semibold))
            Text("Duerme con el anillo puesto y por la mañana abre Aro con el anillo cerca. El anillo guarda la noche y Aro la descarga al sincronizar.")
                .font(.subheadline).foregroundStyle(Th.t2)
        }
    }

    private var dayPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(keys.prefix(14), id: \.self) { k in
                    let on = (selected ?? keys.first) == k
                    Button {
                        selected = k
                    } label: {
                        Text(Store.date(k).map(Fmt.dayName) ?? k)
                            .font(.subheadline.weight(on ? .semibold : .regular))
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .background(on ? Th.accent : Th.card, in: Capsule())
                            .foregroundStyle(on ? Color.black : Color.white)
                    }
                }
            }
        }
    }
}

struct SleepReportView: View {
    let report: SleepReport
    private var s: SleepSession { report.session }

    var body: some View {
        VStack(spacing: 16) {
            Card {
                Text("\(Fmt.hm(s.start)) – \(Fmt.hm(s.end))").font(.subheadline).foregroundStyle(Th.t2)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(Fmt.dur(report.asleepMin)).font(.system(size: 36, weight: .bold, design: .rounded))
                    Text("dormido").font(.subheadline).foregroundStyle(Th.t2)
                }
                HStack(spacing: 10) {
                    chip("En la cama", Fmt.dur(report.inBedMin), Th.t2)
                    chip("Despierto", Fmt.dur(report.awakeMin), Th.awake)
                    chip("Eficiencia", "\(Int((report.efficiency * 100).rounded()))%", Th.steps)
                }
            }

            Card(title: "Fases de la noche") {
                Hypnogram(report: report).frame(height: 170)
                legend
            }

            compareCard

            if !report.hr.isEmpty { hrCard }

            if !report.awakeSegments.isEmpty {
                Card(title: "Despertares detectados (\(report.awakeSegments.count))") {
                    ForEach(report.awakeSegments) { seg in
                        HStack {
                            Circle().fill(Th.awake).frame(width: 8, height: 8)
                            Text("\(Fmt.hm(seg.start)) – \(Fmt.hm(seg.end))").monospacedDigit()
                            Spacer()
                            Text(Fmt.dur(seg.minutes)).foregroundStyle(Th.t2)
                        }
                        .font(.subheadline)
                    }
                }
            }

            if report.sparseHR {
                Card {
                    Label("Mejora la detección", systemImage: "lightbulb.fill").font(.subheadline.weight(.semibold)).foregroundStyle(Th.awake)
                    Text("El anillo apenas midió el pulso esta noche. En la pestaña Anillo pon «Medir pulso cada 5 min» y Aro detectará mucho mejor cuándo te despiertas.")
                        .font(.footnote).foregroundStyle(Th.t2)
                }
            }
        }
    }

    private func chip(_ t: String, _ v: String, _ c: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(t).font(.caption).foregroundStyle(Th.t3)
            Text(v).font(.subheadline.weight(.semibold)).foregroundStyle(c)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var legend: some View {
        HStack(spacing: 12) {
            ForEach([StageType.awake, .rem, .light, .deep], id: \.self) { k in
                HStack(spacing: 4) {
                    Circle().fill(Th.color(k)).frame(width: 7, height: 7)
                    Text(k.name).font(.caption).foregroundStyle(Th.t2)
                }
            }
        }
    }

    private var compareCard: some View {
        Card(title: "Anillo vs Aro") {
            Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 8) {
                GridRow {
                    Text("").font(.caption)
                    Text("Anillo").font(.caption.weight(.semibold)).foregroundStyle(Th.t2)
                    Text("Aro").font(.caption.weight(.semibold)).foregroundStyle(Th.accent)
                }
                GridRow {
                    Text("Despierto").foregroundStyle(Th.t2)
                    Text(Fmt.dur(report.ringAwake)).monospacedDigit()
                    Text(Fmt.dur(report.awakeMin)).monospacedDigit().foregroundStyle(Th.awake)
                }
                GridRow {
                    Text("Profundo").foregroundStyle(Th.t2)
                    Text(Fmt.dur(report.ringDeep)).monospacedDigit()
                    Text("—").foregroundStyle(Th.t3)
                }
                GridRow {
                    Text("Ligero").foregroundStyle(Th.t2)
                    Text(Fmt.dur(report.ringLight)).monospacedDigit()
                    Text("—").foregroundStyle(Th.t3)
                }
                GridRow {
                    Text("REM").foregroundStyle(Th.t2)
                    Text(Fmt.dur(report.ringREM)).monospacedDigit()
                    Text("—").foregroundStyle(Th.t3)
                }
            }
            .font(.subheadline)
            Text("Aro marca como despierto lo que el anillo dice, más las subidas de pulso por encima de tu pulso dormido y los pasos durante la noche.")
                .font(.caption).foregroundStyle(Th.t3)
        }
    }

    private var hrCard: some View {
        Card(title: "Pulso durante la noche") {
            Chart {
                ForEach(0..<report.hr.count, id: \.self) { i in
                    LineMark(x: .value("Hora", report.hr[i].0), y: .value("lpm", report.hr[i].1))
                        .foregroundStyle(Th.hr)
                        .interpolationMethod(.monotone)
                    PointMark(x: .value("Hora", report.hr[i].0), y: .value("lpm", report.hr[i].1))
                        .foregroundStyle((report.threshold.map { report.hr[i].1 >= $0 } ?? false) ? Th.awake : Th.hr)
                        .symbolSize(18)
                }
                if let th = report.threshold {
                    RuleMark(y: .value("Umbral", th))
                        .foregroundStyle(Th.awake.opacity(0.6))
                        .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
                        .annotation(position: .top, alignment: .leading) {
                            Text("umbral despierto \(th)").font(.caption2).foregroundStyle(Th.awake)
                        }
                }
            }
            .chartXScale(domain: s.start...s.end)
            .chartXAxis { AxisMarks(values: .stride(by: .hour, count: 2)) { _ in
                AxisGridLine().foregroundStyle(Th.stroke)
                AxisValueLabel(format: .dateTime.hour())
            } }
            .chartYAxis { AxisMarks(position: .leading) { _ in AxisGridLine().foregroundStyle(Th.stroke); AxisValueLabel() } }
            .frame(height: 160)
            if let b = report.baseline {
                Text("Tu pulso dormido de base: \(b) lpm").font(.caption).foregroundStyle(Th.t2)
            }
        }
    }
}

/// Gráfica de fases: filas Despierto / REM / Ligero / Profundo, con los despertares de Aro encima
struct Hypnogram: View {
    let report: SleepReport

    private func row(_ k: StageType?) -> Int {
        switch k {
        case .awake: return 0
        case .rem: return 1
        case .light: return 2
        case .deep: return 3
        case .none: return 2
        }
    }

    var body: some View {
        let s = report.session
        let total = max(60, s.end.timeIntervalSince(s.start))
        VStack(spacing: 6) {
            GeometryReader { g in
                let w = g.size.width
                let rowH = g.size.height / 4
                ZStack(alignment: .topLeading) {
                    ForEach(0..<4, id: \.self) { r in
                        Rectangle().fill(Th.stroke).frame(width: w, height: 1).offset(y: rowH * (CGFloat(r) + 0.5))
                    }
                    ForEach(s.stages, id: \.self) { st in
                        let x = CGFloat(st.start.timeIntervalSince(s.start) / total) * w
                        let bw = max(2, CGFloat(Double(st.minutes) * 60 / total) * w)
                        RoundedRectangle(cornerRadius: 3)
                            .fill(Th.color(st.kind))
                            .frame(width: bw, height: rowH * 0.72)
                            .offset(x: x, y: rowH * CGFloat(row(st.kind)) + rowH * 0.14)
                    }
                    ForEach(report.awakeSegments) { seg in
                        let x = CGFloat(seg.start.timeIntervalSince(s.start) / total) * w
                        let bw = max(3, CGFloat(seg.end.timeIntervalSince(seg.start) / total) * w)
                        RoundedRectangle(cornerRadius: 3)
                            .fill(Th.awake)
                            .frame(width: bw, height: rowH * 0.72)
                            .offset(x: x, y: rowH * 0.14)
                        Rectangle()
                            .fill(Th.awake.opacity(0.12))
                            .frame(width: bw, height: rowH * 4)
                            .offset(x: x)
                    }
                }
            }
            HStack {
                Text(Fmt.hm(s.start))
                Spacer()
                Text(Fmt.hm(s.end))
            }
            .font(.caption2).foregroundStyle(Th.t3)
        }
    }
}
