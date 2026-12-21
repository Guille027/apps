import Foundation

/// Resultado del análisis de una noche: lo que dice el anillo y lo que estima Aro
struct SleepReport {
    struct Segment: Identifiable, Hashable {
        let start: Date
        let end: Date
        var id: Date { start }
        var minutes: Int { Int(end.timeIntervalSince(start) / 60) }
    }

    let session: SleepSession
    let inBedMin: Int
    // Según el anillo
    let ringDeep: Int
    let ringLight: Int
    let ringREM: Int
    let ringAwake: Int
    // Según Aro
    let awakeSegments: [Segment]
    let awakeMin: Int
    let asleepMin: Int
    let efficiency: Double
    // Pulso
    let hr: [(Date, Int)]
    let baseline: Int?
    let threshold: Int?
    let sparseHR: Bool
}

enum SleepAnalyzer {
    static func analyze(_ s: SleepSession, store: Store) -> SleepReport {
        let n = max(1, Int(s.end.timeIntervalSince(s.start) / 60))
        var awake = [Bool](repeating: false, count: n)

        func mark(_ a: Date, _ b: Date) {
            let i0 = max(0, Int(a.timeIntervalSince(s.start) / 60))
            let i1 = min(n, Int(ceil(b.timeIntervalSince(s.start) / 60)))
            if i0 < i1 { for i in i0..<i1 { awake[i] = true } }
        }

        // Criterio: solo cuenta como "despierto" lo que es claro y dura. Un pico suelto de pulso
        // o un giro en la cama es normal (sobre todo en REM) y NO es estar despierto.
        var candidate = [Bool](repeating: false, count: n)
        func markC(_ a: Date, _ b: Date) {
            let i0 = max(0, Int(a.timeIntervalSince(s.start) / 60))
            let i1 = min(n, Int(ceil(b.timeIntervalSince(s.start) / 60)))
            if i0 < i1 { for i in i0..<i1 { candidate[i] = true } }
        }

        // 1) Fases del anillo: guardamos sus minutos y sus "despierto" como candidatos
        var deep = 0, light = 0, rem = 0, ringAwake = 0
        var ringAwakeSegs: [(Date, Date)] = []
        for st in s.stages {
            switch st.kind {
            case .deep: deep += st.minutes
            case .light: light += st.minutes
            case .rem: rem += st.minutes
            case .awake: ringAwake += st.minutes; ringAwakeSegs.append((st.start, st.end))
            case .none: break
            }
        }

        // 2) Pulso: base = mediana de la noche; despierto si sube claramente en 2 lecturas seguidas
        let hr = store.hrSamples(from: s.start, to: s.end).filter { $0.0 >= s.start.addingTimeInterval(-300) && $0.0 < s.end }
        var baseline: Int?
        var threshold: Int?
        var hrHigh: [(Date, Date)] = []
        if hr.count >= 6 {
            let sorted = hr.map { $0.1 }.sorted()
            let b = sorted[sorted.count / 2]
            let th = b + max(10, Int(Double(b) * 0.20))
            baseline = b; threshold = th
            for k in 1..<hr.count where hr[k].1 >= th && hr[k - 1].1 >= th {
                hrHigh.append((hr[k - 1].0, hr[k].0.addingTimeInterval(300)))
            }
        }
        for (a, b) in hrHigh { markC(a, b) }

        // 3) Fases "despierto" del anillo: solo si son largas (≥ 10 min) o las confirma el pulso
        for (a, b) in ringAwakeSegs {
            let long = b.timeIntervalSince(a) >= 600
            let confirmed = hrHigh.contains { $0.0 < b && $0.1 > a }
            if long || confirmed { markC(a, b) }
        }

        // 4) Pasos de verdad (levantarse al baño, etc.)
        for (t, steps) in store.stepQuarters(from: s.start, to: s.end) where steps >= 20 {
            markC(t, t.addingTimeInterval(Double(max(3, min(15, steps / 8))) * 60))
        }

        // Unir huecos < 3 min y descartar despertares de menos de 5 min (microdespertares normales)
        var gap = 0, lastC = -1
        for i in 0..<n {
            if candidate[i] {
                if lastC >= 0 && gap > 0 && gap < 3 { for k in (i - gap)..<i { candidate[k] = true } }
                lastC = i; gap = 0
            } else if lastC >= 0 { gap += 1 }
        }
        var i0 = 0
        while i0 < n {
            if candidate[i0] {
                var j = i0
                while j < n && candidate[j] { j += 1 }
                if j - i0 >= 5 { for k in i0..<j { awake[k] = true } }
                i0 = j
            } else { i0 += 1 }
        }

        // Tiempo hasta dormirte y despertar final: los extremos de la sesión cuentan si están despiertos
        var segs: [SleepReport.Segment] = []
        var i = 0
        while i < n {
            if awake[i] {
                var j = i
                while j < n && awake[j] { j += 1 }
                segs.append(.init(start: s.start.addingTimeInterval(Double(i) * 60), end: s.start.addingTimeInterval(Double(j) * 60)))
                i = j
            } else { i += 1 }
        }

        let awakeMin = awake.filter { $0 }.count
        let expectedSamples = Double(n) / 5
        return SleepReport(
            session: s, inBedMin: n,
            ringDeep: deep, ringLight: light, ringREM: rem, ringAwake: ringAwake,
            awakeSegments: segs, awakeMin: awakeMin, asleepMin: n - awakeMin,
            efficiency: Double(n - awakeMin) / Double(n),
            hr: hr, baseline: baseline, threshold: threshold,
            sparseHR: Double(hr.count) < expectedSamples * 0.4
        )
    }
}
