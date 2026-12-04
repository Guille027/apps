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

        // 1) Lo que el propio anillo ya marca como despierto
        var deep = 0, light = 0, rem = 0, ringAwake = 0
        for st in s.stages {
            switch st.kind {
            case .deep: deep += st.minutes
            case .light: light += st.minutes
            case .rem: rem += st.minutes
            case .awake: ringAwake += st.minutes; mark(st.start, st.end)
            case .none: break
            }
        }

        // 2) Subidas de pulso sobre tu pulso de base dormido
        let hr = store.hrSamples(from: s.start, to: s.end).filter { $0.0 >= s.start.addingTimeInterval(-300) && $0.0 < s.end }
        var baseline: Int?
        var threshold: Int?
        if hr.count >= 4 {
            let sorted = hr.map { $0.1 }.sorted()
            let b = sorted[sorted.count / 4]                      // percentil 25
            let th = b + max(8, Int(Double(b) * 0.15))
            baseline = b
            threshold = th
            for (t, v) in hr where v >= th { mark(t, t.addingTimeInterval(300)) }
        }

        // 3) Pasos durante la noche = te has levantado
        for (t, steps) in store.stepQuarters(from: s.start, to: s.end) where steps >= 8 {
            let mins = max(3, min(15, steps / 6))
            mark(t, t.addingTimeInterval(Double(mins) * 60))
        }

        // Unir despertares separados por menos de 3 min
        var gap = 0
        var lastAwake = -1
        for i in 0..<n {
            if awake[i] {
                if lastAwake >= 0 && gap > 0 && gap < 3 { for k in (i - gap)..<i { awake[k] = true } }
                lastAwake = i
                gap = 0
            } else if lastAwake >= 0 {
                gap += 1
            }
        }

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
