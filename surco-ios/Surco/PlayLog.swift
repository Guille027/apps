import Foundation

/// Registro local de escuchas (mismo formato que la APK): cuántas veces suena cada canción,
/// cuándo, a qué hora, cuántas veces se salta y qué canciones suenan seguidas.
final class PlayLog {
    static let shared = PlayLog()

    final class Stat {
        var plays = 0, skips = 0
        var last: Double = 0, first: Double = 0   // ms desde 1970
        var ms: Double = 0
        var hours = [Int](repeating: 0, count: 24)
    }
    struct Day { var plays = 0; var ms: Double = 0 }

    private let lock = NSLock()
    private(set) var stats: [String: Stat] = [:]
    private(set) var pairs: [String: Int] = [:]
    private(set) var days: [String: Day] = [:]
    private let file: URL
    private var saveWork: DispatchWorkItem?

    private init() {
        file = Library.shared.data.appendingPathComponent("surco_escuchas.json")
        load()
    }

    static func dayKey(_ d: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d%02d%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    func snapshot() -> ([String: Stat], [String: Int], [String: Day]) {
        lock.lock(); defer { lock.unlock() }
        // copia profunda de las estadísticas para leerlas sin bloquear
        var s: [String: Stat] = [:]
        for (k, v) in stats {
            let c = Stat(); c.plays = v.plays; c.skips = v.skips; c.last = v.last; c.first = v.first; c.ms = v.ms; c.hours = v.hours
            s[k] = c
        }
        return (s, pairs, days)
    }

    private func load() {
        guard let d = try? Data(contentsOf: file), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return }
        merge(o)
    }

    /// Une un historial (de este iPhone o importado de la APK).
    func merge(_ o: [String: Any], map: ((String) -> String?)? = nil) {
        lock.lock()
        if let t = o["t"] as? [String: [Any]] {
            for (k0, a) in t {
                guard let k = map == nil ? k0 : map!(k0) else { continue }
                let s = stats[k] ?? Stat()
                func n(_ i: Int) -> Double { i < a.count ? ((a[i] as? NSNumber)?.doubleValue ?? 0) : 0 }
                s.plays += Int(n(0)); s.last = max(s.last, n(1)); s.skips += Int(n(2))
                let f = n(3); if f > 0 { s.first = s.first == 0 ? f : min(s.first, f) }
                if a.count > 4, let hh = a[4] as? [Any] {
                    for i in 0..<min(24, hh.count) { s.hours[i] += (hh[i] as? NSNumber)?.intValue ?? 0 }
                }
                s.ms += n(5)
                stats[k] = s
            }
        }
        if let dd = o["d"] as? [String: [Any]] {
            for (k, a) in dd {
                var day = days[k] ?? Day()
                day.plays += (a.first as? NSNumber)?.intValue ?? 0
                day.ms += a.count > 1 ? ((a[1] as? NSNumber)?.doubleValue ?? 0) : 0
                days[k] = day
            }
        }
        if let x = o["x"] as? [String: Any] {
            for (k0, v) in x {
                let ab = k0.components(separatedBy: ">")
                guard ab.count == 2 else { continue }
                let a = map == nil ? ab[0] : map!(ab[0]), b = map == nil ? ab[1] : map!(ab[1])
                guard let a1 = a, let b1 = b else { continue }
                pairs["\(a1)>\(b1)", default: 0] += (v as? NSNumber)?.intValue ?? 0
            }
        }
        lock.unlock()
        if map != nil { saveNow() }
    }

    private func saveSoon() {
        saveWork?.cancel()
        let w = DispatchWorkItem { [weak self] in self?.saveNow() }
        saveWork = w
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 2, execute: w)
    }

    func saveNow() {
        lock.lock()
        var t: [String: Any] = [:]
        for (k, s) in stats { t[k] = [s.plays, s.last, s.skips, s.first, s.hours, s.ms] }
        var x: [String: Int] = [:]
        for (k, v) in pairs.sorted(by: { $0.value > $1.value }).prefix(4000) { x[k] = v }
        var d: [String: Any] = [:]
        for (k, v) in days { d[k] = [v.plays, v.ms] }
        lock.unlock()
        let o: [String: Any] = ["t": t, "x": x, "d": d, "v": 2]
        if let data = try? JSONSerialization.data(withJSONObject: o) { try? data.write(to: file, options: .atomic) }
    }

    private func stat(_ id: String) -> Stat {
        if let s = stats[id] { return s }
        let s = Stat(); stats[id] = s; return s
    }

    func count(_ id: String, prev: String?, prevAt: Date?) {
        lock.lock()
        let s = stat(id)
        let now = Date().timeIntervalSince1970 * 1000
        s.plays += 1
        if s.first == 0 { s.first = now }
        s.last = now
        s.hours[Calendar.current.component(.hour, from: Date())] += 1
        days[PlayLog.dayKey(), default: Day()].plays += 1
        if let p = prev, p != id, let at = prevAt, Date().timeIntervalSince(at) < 20 * 60 {
            pairs["\(p)>\(id)", default: 0] += 1
        }
        lock.unlock()
        saveSoon()
    }

    func listened(_ id: String, ms: Double) {
        guard ms > 0, ms < 6 * 3600000 else { return }
        lock.lock()
        stat(id).ms += ms
        days[PlayLog.dayKey(), default: Day()].ms += ms
        lock.unlock()
        saveSoon()
    }

    func skip(_ id: String) {
        lock.lock(); stat(id).skips += 1; lock.unlock()
        saveSoon()
    }

    func rename(_ old: String, to new: String) {
        lock.lock()
        if let s = stats.removeValue(forKey: old) { stats[new] = s }
        var np: [String: Int] = [:]
        for (k, v) in pairs {
            let ab = k.components(separatedBy: ">")
            if ab.count == 2 { np["\(ab[0] == old ? new : ab[0])>\(ab[1] == old ? new : ab[1])", default: 0] += v }
        }
        pairs = np
        lock.unlock()
        saveSoon()
    }

    func renamePrefix(_ old: String, to new: String) {
        lock.lock()
        func fix(_ k: String) -> String { k.hasPrefix(old) ? new + k.dropFirst(old.count) : k }
        var ns: [String: Stat] = [:]
        for (k, v) in stats { ns[fix(k)] = v }
        stats = ns
        var np: [String: Int] = [:]
        for (k, v) in pairs {
            let ab = k.components(separatedBy: ">")
            if ab.count == 2 { np["\(fix(ab[0]))>\(fix(ab[1]))", default: 0] += v }
        }
        pairs = np
        lock.unlock()
        saveSoon()
    }
}
