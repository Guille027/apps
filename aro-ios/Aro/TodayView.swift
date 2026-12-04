import SwiftUI
import Charts

struct TodayView: View {
    @EnvironmentObject var ring: Ring
    @EnvironmentObject var store: Store
    @AppStorage("aro.goal") private var goal = 8000

    private var today: DayData { store.day(Date()) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    StatusPill().frame(maxWidth: .infinity, alignment: .leading)
                    stepsCard
                    HStack(spacing: 12) {
                        metric("Distancia", String(format: "%.2f", today.totalKm), "km", "point.topleft.down.to.point.bottomright.curvepath")
                        metric("Energía", Fmt.num(today.totalKcal), "kcal", "flame.fill")
                    }
                    hourlyCard
                    weekCard
                    LiveHRCard()
                }
                .padding(16)
            }
            .background(Th.bg.ignoresSafeArea())
            .navigationTitle("Hoy")
            .refreshable { await ring.syncAndWait() }
        }
    }

    private var stepsCard: some View {
        Card {
            HStack(spacing: 20) {
                ZStack {
                    Circle().stroke(Th.steps.opacity(0.15), lineWidth: 14)
                    Circle()
                        .trim(from: 0, to: min(1, Double(today.totalSteps) / Double(max(goal, 1))))
                        .stroke(Th.steps, style: StrokeStyle(lineWidth: 14, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Image(systemName: "shoeprints.fill").font(.title2).foregroundStyle(Th.steps)
                }
                .frame(width: 104, height: 104)
                VStack(alignment: .leading, spacing: 4) {
                    Text(Fmt.num(today.totalSteps))
                        .font(.system(size: 44, weight: .bold, design: .rounded)).monospacedDigit()
                    Text("pasos de \(Fmt.num(goal))").font(.subheadline).foregroundStyle(Th.t2)
                    Stepper("Meta", value: $goal, in: 2000...30000, step: 500)
                        .labelsHidden().scaleEffect(0.85, anchor: .leading)
                }
                Spacer(minLength: 0)
            }
        }
    }

    private func metric(_ title: String, _ value: String, _ unit: String, _ icon: String) -> some View {
        Card {
            Label(title, systemImage: icon).font(.footnote).foregroundStyle(Th.t2)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value).font(.system(size: 26, weight: .semibold, design: .rounded)).monospacedDigit()
                Text(unit).font(.footnote).foregroundStyle(Th.t2)
            }
        }
    }

    private var hourlyCard: some View {
        let hours = today.hourlySteps
        return Card(title: "Pasos por horas") {
            Chart {
                ForEach(0..<24, id: \.self) { h in
                    BarMark(x: .value("Hora", h), y: .value("Pasos", hours[h]), width: 7)
                        .foregroundStyle(Th.steps.gradient)
                        .cornerRadius(3)
                }
            }
            .chartXScale(domain: 0...23)
            .chartXAxis { AxisMarks(values: [0, 6, 12, 18, 23]) { v in
                AxisValueLabel { if let h = v.as(Int.self) { Text("\(h)h") } }
            } }
            .chartYAxis { AxisMarks(position: .leading) { _ in AxisGridLine().foregroundStyle(Th.stroke); AxisValueLabel() } }
            .frame(height: 150)
        }
    }

    private var weekCard: some View {
        let cal = Calendar.current
        let days: [(Date, Int)] = (0..<7).reversed().map { back in
            let d = cal.date(byAdding: .day, value: -back, to: Date())!
            return (d, store.day(d).totalSteps)
        }
        return Card(title: "Últimos 7 días") {
            Chart {
                ForEach(0..<days.count, id: \.self) { i in
                    BarMark(x: .value("Día", Fmt.weekday(days[i].0) + "\(cal.component(.day, from: days[i].0))"), y: .value("Pasos", days[i].1), width: 22)
                        .foregroundStyle(days[i].1 >= goal ? Th.steps : Th.accent.opacity(0.7))
                        .cornerRadius(5)
                }
                RuleMark(y: .value("Meta", goal))
                    .foregroundStyle(Th.steps.opacity(0.5))
                    .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
            }
            .chartXAxis { AxisMarks { v in AxisValueLabel { if let s = v.as(String.self) { Text(String(s.prefix(1))) } } } }
            .chartYAxis { AxisMarks(position: .leading) { _ in AxisGridLine().foregroundStyle(Th.stroke); AxisValueLabel() } }
            .frame(height: 150)
        }
    }
}

struct LiveHRCard: View {
    @EnvironmentObject var ring: Ring
    @State private var beat = false

    var body: some View {
        Card(title: "Pulso en directo") {
            HStack(spacing: 16) {
                Image(systemName: "heart.fill")
                    .font(.system(size: 34))
                    .foregroundStyle(Th.hr)
                    .scaleEffect(ring.liveOn && beat ? 1.15 : 1)
                    .animation(ring.liveOn ? .easeInOut(duration: 0.45).repeatForever() : .default, value: beat)
                    .onAppear { beat = true }
                VStack(alignment: .leading, spacing: 2) {
                    if let hr = ring.liveHR {
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Text("\(hr)").font(.system(size: 34, weight: .bold, design: .rounded)).monospacedDigit()
                            Text("lpm").font(.footnote).foregroundStyle(Th.t2)
                        }
                    } else {
                        Text(ring.liveOn ? "Midiendo…" : "—").font(.title2.weight(.semibold))
                    }
                    Text(!ring.liveStatus.isEmpty ? ring.liveStatus : "Tarda unos 30 s en dar la primera lectura")
                        .font(.footnote).foregroundStyle(Th.t2)
                }
                Spacer()
                Button(ring.liveOn ? "Parar" : "Medir") { ring.liveOn ? ring.stopLive() : ring.startLive() }
                    .buttonStyle(.borderedProminent)
                    .tint(ring.liveOn ? Th.hr : Th.accent)
                    .disabled(ring.phase != .connected && ring.phase != .syncing)
            }
        }
    }
}
