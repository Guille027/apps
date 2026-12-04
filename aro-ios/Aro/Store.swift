import Foundation

/// Datos de un día: pasos/energía/distancia en tramos de 15 min (96) y pulso en tramos de 5 min (288).
struct DayData: Codable {
    var steps = [Int](repeating: 0, count: 96)
    var cal = [Int](repeating: 0, count: 96)      // calorías (no kcal)
    var dist = [Int](repeating: 0, count: 96)     // metros
    var hr = [Int](repeating: 0, count: 288)      // lpm, 0 = sin medida

    var totalSteps: Int { steps.reduce(0, +) }
    var totalKcal: Int { cal.reduce(0, +) / 1000 }
    var totalKm: Double { Double(dist.reduce(0, +)) / 1000 }
    var hourlySteps: [Int] { (0..<24).map { h in steps[h*4..<h*4+4].reduce(0, +) } }
}

/// Tipos de fase que manda el anillo
enum StageType: Int, Codable {
    case light = 2, deep = 3, rem = 4, awake = 5
    var name: String {
        switch self {
        case .light: return "Ligero"
        case .deep: return "Profundo"
        case .rem: return "REM"
        case .awake: return "Despierto"
        }
    }
}

struct Stage: Codable, Hashable {
    var type: Int
    var start: Date
    var minutes: Int
    var end: Date { start.addingTimeInterval(Double(minutes) * 60) }
    var kind: StageType? { StageType(rawValue: type) }
}

struct SleepSession: Codable {
    var start: Date
    var end: Date
    var stages: [Stage]
}

final class Store: ObservableObject {
    static let shared = Store()

    @Published var days: [String: DayData] = [:]
    @Published var sleeps: [String: SleepSession] = [:]

    private struct Saved: Codable {
        var days: [String: DayData]
        var sleeps: [String: SleepSession]
    }

    private let url: URL = {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("aro.json")
    }()

    static let fmt: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func key(_ d: Date) -> String { fmt.string(from: d) }
    static func date(_ key: String) -> Date? { fmt.date(from: key) }

    init() { load() }

    func day(_ d: Date) -> DayData { days[Store.key(d)] ?? DayData() }

    func setActivity(date: Date, quarter: Int, steps: Int, cal: Int, dist: Int) {
        guard (0..<96).contains(quarter) else { return }
        let k = Store.key(date)
        var d = days[k] ?? DayData()
        d.steps[quarter] = steps
        d.cal[quarter] = cal
        d.dist[quarter] = dist
        days[k] = d
    }

    func setHR(date: Date, values: [Int]) {
        let k = Store.key(date)
        var d = days[k] ?? DayData()
        let cal = Calendar.current
        let isToday = cal.isDateInToday(date)
        let nowSlot = isToday ? (cal.component(.hour, from: Date()) * 60 + cal.component(.minute, from: Date())) / 5 : 288
        for i in 0..<min(288, values.count) {
            var v = values[i]
            if v > 220 || v < 30 { v = 0 }          // valores imposibles
            if i > nowSlot { v = 0 }                // huecos del futuro con basura de otro día
            if v > 0 || d.hr[i] == 0 { d.hr[i] = v }
        }
        days[k] = d
    }

    func setSleep(_ s: SleepSession, dayKey: String) {
        sleeps[dayKey] = s
    }

    /// Muestras de pulso (inicio del tramo, lpm) entre dos fechas, aunque crucen la medianoche
    func hrSamples(from a: Date, to b: Date) -> [(Date, Int)] {
        var out: [(Date, Int)] = []
        let cal = Calendar.current
        var day = cal.startOfDay(for: a)
        while day <= b {
            if let d = days[Store.key(day)] {
                for i in 0..<288 where d.hr[i] > 0 {
                    let t = day.addingTimeInterval(Double(i) * 300)
                    if t >= a.addingTimeInterval(-300) && t <= b { out.append((t, d.hr[i])) }
                }
            }
            guard let n = cal.date(byAdding: .day, value: 1, to: day) else { break }
            day = n
        }
        return out
    }

    /// Pasos por tramos de 15 min entre dos fechas
    func stepQuarters(from a: Date, to b: Date) -> [(Date, Int)] {
        var out: [(Date, Int)] = []
        let cal = Calendar.current
        var day = cal.startOfDay(for: a)
        while day <= b {
            if let d = days[Store.key(day)] {
                for q in 0..<96 where d.steps[q] > 0 {
                    let t = day.addingTimeInterval(Double(q) * 900)
                    if t.addingTimeInterval(900) > a && t < b { out.append((t, d.steps[q])) }
                }
            }
            guard let n = cal.date(byAdding: .day, value: 1, to: day) else { break }
            day = n
        }
        return out
    }

    func save() {
        // Guardamos los últimos 120 días
        let limit = Store.key(Date().addingTimeInterval(-120 * 86400))
        days = days.filter { $0.key >= limit }
        sleeps = sleeps.filter { $0.key >= limit }
        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .secondsSince1970
        if let data = try? enc.encode(Saved(days: days, sleeps: sleeps)) {
            try? data.write(to: url, options: .atomic)
        }
    }

    private func load() {
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .secondsSince1970
        if let data = try? Data(contentsOf: url), let s = try? dec.decode(Saved.self, from: data) {
            days = s.days
            sleeps = s.sleeps
        }
    }

    // MARK: - Datos de ejemplo (solo para capturas en el simulador: -aroDemo)
    func seedDemo() {
        let cal = Calendar.current
        let today = cal.startOfDay(for: Date())
        var rng = SystemRandomNumberGenerator()
        for back in 0..<7 {
            let d = cal.date(byAdding: .day, value: -back, to: today)!
            var dd = DayData()
            for q in 32..<92 where Int.random(in: 0..<3, using: &rng) > 0 {
                dd.steps[q] = Int.random(in: 20...900, using: &rng)
                dd.cal[q] = dd.steps[q] * 40
                dd.dist[q] = dd.steps[q] * 7 / 10
            }
            for i in 0..<288 {
                let h = Double(i) / 12
                let base = (h < 8 || h > 23.3) ? 54.0 : 72.0
                dd.hr[i] = Int(base + Double.random(in: -4...6, using: &rng))
            }
            if back == 0 { dd.hr[48] = 78; dd.hr[49] = 74 }   // despertar a las 4:00
            days[Store.key(d)] = dd
        }
        let start = today.addingTimeInterval(-50 * 60)
        var stages: [Stage] = []
        var t = start
        let pattern: [(Int, Int)] = [(2, 20), (3, 35), (2, 30), (4, 20), (2, 40), (3, 30), (4, 25), (2, 45), (3, 56), (2, 35), (4, 30), (2, 50), (4, 40), (2, 30)]
        for (ty, m) in pattern { stages.append(Stage(type: ty, start: t, minutes: m)); t = t.addingTimeInterval(Double(m) * 60) }
        sleeps[Store.key(today)] = SleepSession(start: start, end: t, stages: stages)
    }
}
