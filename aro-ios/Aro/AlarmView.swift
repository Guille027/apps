import SwiftUI

struct AlarmView: View {
    @EnvironmentObject var store: Store
    @StateObject private var alarm = AlarmCenter.shared

    @AppStorage("aro.mode") private var mode = 0                 // 0 = despiértame como muy tarde, 1 = a qué hora me acuesto
    @AppStorage("aro.deadline") private var deadlineRaw = 7 * 3600.0 + 30 * 60   // segundos desde medianoche
    @AppStorage("aro.wakeFixed") private var wakeRaw = 7 * 3600.0
    @AppStorage("aro.latency") private var latency = 15
    @AppStorage("aro.ringVibrate") private var ringVibrate = true
    @State private var bedTime = Date()
    @State private var bedIsNow = true
    @State private var now = Date()
    @State private var showWhy = false

    private let tick = Timer.publish(every: 30, on: .main, in: .common).autoconnect()

    private var learned: Int? { SleepPlanner.personalCycle(store) }
    private var cycle: Int { learned ?? 90 }

    private func clock(_ raw: Double) -> Date {
        Calendar.current.startOfDay(for: Date()).addingTimeInterval(raw)
    }
    private func raw(_ d: Date) -> Double {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        return Double((c.hour ?? 0) * 3600 + (c.minute ?? 0) * 60)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    SmartWakeCard(deadline: SleepPlanner.next(clock(deadlineRaw)), cycle: cycle)
                    if let d = alarm.alarmDate { activeCard(d) }
                    Picker("", selection: $mode) {
                        Text("Despertarme").tag(0)
                        Text("¿Cuándo me acuesto?").tag(1)
                    }
                    .pickerStyle(.segmented)
                    if mode == 0 { wakeMode } else { bedMode }
                    settingsCard
                    whyCard
                    if let e = alarm.lastError {
                        Text(e).font(.footnote).foregroundStyle(Th.awake)
                    }
                }
                .padding(16)
            }
            .background(Th.bg.ignoresSafeArea())
            .navigationTitle("Alarma")
            .onReceive(tick) { now = $0 }
        }
    }

    // MARK: Alarma activa

    private func activeCard(_ d: Date) -> some View {
        let left = max(0, Int(d.timeIntervalSince(now) / 60))
        return Card {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Label("Alarma puesta", systemImage: "alarm.fill").font(.footnote.weight(.semibold)).foregroundStyle(Th.steps)
                    Text(Fmt.hm(d)).font(.system(size: 48, weight: .bold, design: .rounded)).monospacedDigit()
                    Text(left > 0 ? "Suena en \(Fmt.dur(left))" : "Sonando").font(.subheadline).foregroundStyle(Th.t2)
                }
                Spacer()
                Button(role: .destructive) {
                    Task { await alarm.cancel() }
                } label: {
                    Image(systemName: "xmark").font(.headline).frame(width: 44, height: 44)
                }
                .buttonStyle(.bordered)
                .tint(Th.hr)
            }
        }
    }

    // MARK: Modo 1: no más tarde de…

    private var wakeMode: some View {
        let deadlineClock = Binding(get: { clock(deadlineRaw) }, set: { deadlineRaw = raw($0) })
        let bed = bedIsNow ? now : SleepPlanner.next(bedTime, after: now.addingTimeInterval(-6 * 3600))
        let deadline = SleepPlanner.next(clock(deadlineRaw), after: bed)
        let options = SleepPlanner.wakeOptions(bed: bed, latency: latency, cycle: cycle, deadline: deadline)
        let best = options.last
        return VStack(spacing: 16) {
            Card {
                DatePicker("Como muy tarde a las", selection: deadlineClock, displayedComponents: .hourAndMinute)
                    .font(.headline)
                Divider().overlay(Th.stroke)
                Toggle("Me acuesto ahora", isOn: $bedIsNow).tint(Th.accent)
                if !bedIsNow {
                    DatePicker("Me acostaré a las", selection: $bedTime, displayedComponents: .hourAndMinute)
                }
            }

            if let best {
                Card {
                    Text("Te despierto a las").font(.subheadline).foregroundStyle(Th.t2)
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Text(Fmt.hm(best.wake)).font(.system(size: 56, weight: .bold, design: .rounded)).monospacedDigit()
                        Text("\(best.cycles) ciclos").font(.headline).foregroundStyle(Th.accent)
                    }
                    Text("Dormirás unas \(Fmt.dur(best.cycles * cycle)) y te levantarás \(minutesBefore(best.wake, deadline)) antes de tu límite, justo al acabar un ciclo.")
                        .font(.footnote).foregroundStyle(Th.t2)
                    if best.cycles < 5 {
                        Label("Menos de 5 ciclos: vas a dormir poco. Si puedes, acuéstate antes.", systemImage: "exclamationmark.triangle.fill")
                            .font(.footnote).foregroundStyle(Th.awake)
                    }
                    Button {
                        Task { await alarm.set(best.wake) }
                    } label: {
                        Label(bedIsNow ? "Me voy a dormir" : "Poner alarma a las \(Fmt.hm(best.wake))", systemImage: bedIsNow ? "moon.zzz.fill" : "alarm.fill")
                            .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent).tint(Th.accent)
                }
                if options.count > 1 {
                    Card(title: "Otras opciones") {
                        ForEach(options.reversed().dropFirst()) { o in
                            Button {
                                Task { await alarm.set(o.wake) }
                            } label: {
                                optionRow(time: o.wake, detail: "\(o.cycles) ciclos · \(Fmt.dur(o.cycles * cycle))", good: o.cycles >= 5)
                            }
                        }
                    }
                }
            } else {
                Card {
                    Label("No da tiempo ni a 3 ciclos antes de tu límite", systemImage: "exclamationmark.triangle.fill").foregroundStyle(Th.awake)
                    Text("Pon una hora límite más tarde o acuéstate antes.").font(.footnote).foregroundStyle(Th.t2)
                }
            }
        }
    }

    private func minutesBefore(_ a: Date, _ b: Date) -> String {
        let m = Int(b.timeIntervalSince(a) / 60)
        return m <= 0 ? "0 min" : Fmt.dur(m)
    }

    // MARK: Modo 2: quiero levantarme a…

    private var bedMode: some View {
        let wakeClock = Binding(get: { clock(wakeRaw) }, set: { wakeRaw = raw($0) })
        let wake = SleepPlanner.next(clock(wakeRaw), after: now)
        let options = SleepPlanner.bedOptions(wake: wake, latency: latency, cycle: cycle)
        return VStack(spacing: 16) {
            Card {
                DatePicker("Quiero levantarme a las", selection: wakeClock, displayedComponents: .hourAndMinute)
                    .font(.headline)
            }
            Card(title: "Acuéstate a las…") {
                ForEach(options) { o in
                    let past = o.bed < now
                    optionRow(time: o.bed,
                              detail: "\(o.cycles) ciclos · \(Fmt.dur(o.cycles * cycle))" + (o.cycles == 5 ? " · recomendado" : "") + (past ? " · ya pasó" : ""),
                              good: o.cycles >= 5 && !past)
                        .opacity(past ? 0.45 : 1)
                }
                Text("Ya contamos \(latency) min para quedarte dormido.").font(.caption).foregroundStyle(Th.t3)
                Button {
                    Task { await alarm.set(wake) }
                } label: {
                    Label("Poner alarma a las \(Fmt.hm(wake))", systemImage: "alarm.fill")
                        .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent).tint(Th.accent)
            }
        }
    }

    private func optionRow(time: Date, detail: String, good: Bool) -> some View {
        HStack {
            Text(Fmt.hm(time)).font(.title2.weight(.semibold)).monospacedDigit().foregroundStyle(.white)
            Spacer()
            Text(detail).font(.footnote).foregroundStyle(good ? Th.steps : Th.t2)
        }
        .padding(.vertical, 4)
    }

    // MARK: Ajustes

    private var settingsCard: some View {
        Card(title: "Tus ajustes") {
            Stepper("Tardo en dormirme: \(latency) min", value: $latency, in: 0...45, step: 5)
            HStack {
                Text("Tu ciclo de sueño")
                Spacer()
                Text("\(cycle) min").monospacedDigit().foregroundStyle(Th.accent)
            }
            Text(learned != nil ? "Calculado con tus noches según el anillo." : "Uso 90 min, la media. Cuando el anillo registre unas cuantas noches, Aro calculará el tuyo.")
                .font(.caption).foregroundStyle(Th.t3)
        }
    }

    private var whyCard: some View {
        Card {
            Button {
                withAnimation { showWhy.toggle() }
            } label: {
                HStack {
                    Label("Por qué funciona así", systemImage: "brain.head.profile").font(.subheadline.weight(.semibold))
                    Spacer()
                    Image(systemName: showWhy ? "chevron.up" : "chevron.down")
                }
                .foregroundStyle(.white)
            }
            if showWhy {
                VStack(alignment: .leading, spacing: 8) {
                    tip("Por la noche pasas por ciclos de sueño ligero, profundo y REM. Despertar en profundo da esa resaca de sueño que dura un buen rato; al final de un ciclo te despiertas más despejado.")
                    tip("Para tu edad lo recomendado son 7–9 h. 5 ciclos (≈7,5 h) es la meta; 6 si puedes.")
                    tip("Lo que más mejora el descanso es levantarte siempre a la misma hora, también los findes.")
                    tip("No pospongas: volver a dormirte 10 min empieza un ciclo nuevo que cortas a medias y te levanta peor.")
                    tip("Al levantarte, luz fuerte (mejor la del sol) en los primeros minutos.")
                    tip("Los ciclos no duran exactamente 90 min, cambian según la persona y la noche. Por eso Aro aprende el tuyo y tu límite manda: nunca suena más tarde.")
                }
                .font(.footnote).foregroundStyle(Th.t2)
            }
        }
    }

    private func tip(_ t: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Circle().fill(Th.accent).frame(width: 5, height: 5).padding(.top, 6)
            Text(t)
        }
    }
}


struct SmartWakeCard: View {
    let deadline: Date
    let cycle: Int
    @ObservedObject var sw = SmartWake.shared
    @EnvironmentObject var ring: Ring

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 10) {
                Label("Despertador inteligente", systemImage: "moon.zzz.fill").font(.headline)
                switch sw.state {
                case .off:
                    Text("Pon tu hora máxima abajo (\(Fmt.hm(deadline))) y pulsa al meterte en la cama. El anillo mide tu pulso, ve cuándo te duermes y pone la alarma al final del último ciclo completo, nunca más tarde de tu hora máxima.")
                        .font(.subheadline).foregroundStyle(.secondary)
                    Button {
                        Task { await sw.start(deadline: deadline, cycle: cycle) }
                    } label: {
                        Label("Me voy a dormir", systemImage: "bed.double.fill").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(ring.phase != .connected)
                    if ring.phase != .connected { Text("Conecta el anillo primero.").font(.footnote).foregroundStyle(.secondary) }
                default:
                    Text(sw.status).font(.subheadline)
                    if let o = sw.onset { Text("Te dormiste ≈ \(Fmt.hm(o)) · ciclo de \(cycle) min").font(.footnote).foregroundStyle(.secondary) }
                    Text("Deja Aro abierta o en segundo plano (no la cierres del todo). Hora máxima: \(Fmt.hm(sw.deadline ?? deadline)).")
                        .font(.footnote).foregroundStyle(.secondary)
                    Button("Cancelar", role: .destructive) { Task { await sw.cancel() } }
                }
            }
        }
    }
}
