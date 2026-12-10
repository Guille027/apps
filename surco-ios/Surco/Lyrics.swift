import Speech
import Foundation

/// Letras sincronizadas (LRCLIB, gratis y sin cuenta). Si la canción tiene sincronización por
/// palabra se usa tal cual; si solo por línea, las palabras se reparten dentro de la línea.
struct LyricWord: Hashable {
    let text: String
    let start: Double
}

struct LyricLine: Identifiable, Hashable {
    let id: Int
    let start: Double
    var end: Double
    let words: [LyricWord]
    var text: String { words.map(\.text).joined(separator: " ") }
}

struct LyricsDoc {
    var lines: [LyricLine]
    var synced: Bool
    var wordSync: Bool
    var plain: String
    var guessed = false   // deducida escuchando la canción
    static let empty = LyricsDoc(lines: [], synced: false, wordSync: false, plain: "")
    var isEmpty: Bool { lines.isEmpty && plain.isEmpty }

    /// Línea que suena en el segundo t (-1 = aún no empezó)
    func lineIndex(at t: Double) -> Int {
        guard synced, !lines.isEmpty else { return -1 }
        var lo = 0, hi = lines.count - 1, best = -1
        while lo <= hi {
            let m = (lo + hi) / 2
            if lines[m].start <= t { best = m; lo = m + 1 } else { hi = m - 1 }
        }
        return best
    }
}

enum Lyrics {
    private static var mem: [String: LyricsDoc] = [:]
    private static let lock = NSLock()

    static var dir: URL {
        let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("letras", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    static func key(_ artist: String, _ title: String) -> String {
        let k = Engine.normKey(artist) + "_" + Engine.normKey(title)
        return String(k.prefix(120))
    }

    /// Busca la letra (memoria → disco → LRCLIB). nil = no hay.
    static func fetch(artist: String, title: String, duration: Double) async -> LyricsDoc? {
        let k = key(artist, title)
        lock.lock(); let m = mem[k]; lock.unlock()
        if let m { return m.isEmpty ? nil : m }
        let file = dir.appendingPathComponent(k + ".json")
        if let d = try? Data(contentsOf: file), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
            let doc = parse(o)
            lock.lock(); mem[k] = doc; lock.unlock()
            return doc.isEmpty ? nil : doc
        }
        guard let (o, raw) = await query(artist: artist, title: title, duration: duration) else { return nil }
        try? raw.write(to: file, options: .atomic)
        let doc = parse(o)
        lock.lock(); mem[k] = doc; lock.unlock()
        return doc.isEmpty ? nil : doc
    }

    private static func get(_ url: String) async -> (Any, Data)? {
        guard let u = URL(string: url) else { return nil }
        var req = URLRequest(url: u, timeoutInterval: 12)
        req.setValue("Surco/1.0 (app personal de música)", forHTTPHeaderField: "User-Agent")
        guard let (d, r) = try? await URLSession.shared.data(for: req), (r as? HTTPURLResponse)?.statusCode == 200,
              let o = try? JSONSerialization.jsonObject(with: d) else { return nil }
        return (o, d)
    }

    private static func q(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    private static func query(artist: String, title: String, duration: Double) async -> ([String: Any], Data)? {
        let t = Similar.cleanTitle(title).isEmpty ? title : Similar.cleanTitle(title)
        let a = Similar.cleanArtist(artist).isEmpty ? artist : Similar.cleanArtist(artist)
        // 1) exacta (con la duración, para coger la versión buena)
        var u = "https://lrclib.net/api/get?artist_name=\(q(a))&track_name=\(q(t))"
        if duration > 20 { u += "&duration=\(Int(duration.rounded()))" }
        if let (o, d) = await get(u), let dict = o as? [String: Any], has(dict) { return (dict, d) }
        if duration > 20, let (o, d) = await get("https://lrclib.net/api/get?artist_name=\(q(a))&track_name=\(q(t))"),
           let dict = o as? [String: Any], has(dict) { return (dict, d) }
        // 2) búsqueda: la sincronizada con la duración más parecida
        var urls = ["https://lrclib.net/api/search?track_name=\(q(t))&artist_name=\(q(a))", "https://lrclib.net/api/search?q=\(q(a + " " + t))"]
        if duration > 20 { urls.append("https://lrclib.net/api/search?track_name=\(q(t))") }   // solo por título (se comprueba la duración)
        for url in urls {
            guard let (o, _) = await get(url), let arr = o as? [[String: Any]], !arr.isEmpty else { continue }
            let good = arr.filter { has($0) && Similar.same(($0["artistName"] as? String) ?? "", a) }
            var pool = good.isEmpty ? arr.filter { has($0) && Explore.norm(($0["trackName"] as? String) ?? "") == Explore.norm(t) } : good
            // solo por el título: tiene que durar casi lo mismo (si no, sería otra canción)
            if good.isEmpty && duration > 20 { pool = pool.filter { abs((($0["duration"] as? Double) ?? 0) - duration) < 4 } }
            let best = pool.min { x, y in
                func score(_ o: [String: Any]) -> Double {
                    let dur = (o["duration"] as? Double) ?? 0
                    let synced = (o["syncedLyrics"] as? String)?.isEmpty == false ? 0.0 : 30.0
                    let word = (o["lyricsfile"] as? String)?.isEmpty == false ? 0.0 : 3.0
                    return (duration > 20 ? abs(dur - duration) : 0) + synced + word
                }
                return score(x) < score(y)
            }
            if let b = best, let d = try? JSONSerialization.data(withJSONObject: b) { return (b, d) }
        }
        return nil
    }

    private static func has(_ o: [String: Any]) -> Bool {
        for k in ["syncedLyrics", "plainLyrics", "lyricsfile"] { if let s = o[k] as? String, !s.isEmpty { return true } }
        return false
    }

    // MARK: - lectura

    static func parse(_ o: [String: Any]) -> LyricsDoc {
        let plain = (o["plainLyrics"] as? String) ?? ""
        if let lf = o["lyricsfile"] as? String, !lf.isEmpty {
            let lines = parseLyricsfile(lf)
            if lines.count >= 2 { return LyricsDoc(lines: lines, synced: true, wordSync: true, plain: plain) }
        }
        if let s = o["syncedLyrics"] as? String, !s.isEmpty {
            let lines = parseLRC(s)
            if lines.count >= 2 { return LyricsDoc(lines: lines, synced: true, wordSync: false, plain: plain) }
        }
        return LyricsDoc(lines: [], synced: false, wordSync: false, plain: plain)
    }

    /// Formato «lyricsfile» de LRCLIB (YAML con tiempos de cada palabra)
    static func parseLyricsfile(_ s: String) -> [LyricLine] {
        struct L { var text = ""; var start = -1.0; var end = -1.0; var words: [LyricWord] = [] }
        var out: [L] = []
        var cur: L?
        var inLines = false, inWords = false
        var wText: String?
        func unq(_ v: String) -> String {
            var x = v.trimmingCharacters(in: .whitespaces)
            if x.count >= 2, x.hasPrefix("'"), x.hasSuffix("'") { x = String(x.dropFirst().dropLast()).replacingOccurrences(of: "''", with: "'") }
            else if x.count >= 2, x.hasPrefix("\""), x.hasSuffix("\"") {
                x = String(x.dropFirst().dropLast()).replacingOccurrences(of: "\\\"", with: "\"").replacingOccurrences(of: "\\\\", with: "\\")
            }
            return x
        }
        func flushWord(_ start: Double) {
            if let t = wText { cur?.words.append(LyricWord(text: t, start: start)); wText = nil }
        }
        for raw in s.components(separatedBy: "\n") {
            let indent = raw.prefix(while: { $0 == " " }).count
            let line = raw.trimmingCharacters(in: .whitespaces)
            if line.isEmpty { continue }
            if indent == 0 && line == "lines:" { inLines = true; continue }
            if indent == 0 && !line.hasPrefix("-") && line.hasSuffix(":") { inLines = false; continue }
            guard inLines else { continue }
            if indent == 0 && line.hasPrefix("- ") {
                if let c = cur { out.append(c) }
                cur = L(); inWords = false; wText = nil
                let rest = String(line.dropFirst(2))
                if rest.hasPrefix("text:") { cur?.text = unq(String(rest.dropFirst(5))) }
                continue
            }
            if indent == 2 && line == "words:" { inWords = true; continue }
            if indent == 2 && line.hasPrefix("- ") && inWords {
                let rest = String(line.dropFirst(2))
                if rest.hasPrefix("text:") { wText = unq(String(rest.dropFirst(5))) }
                continue
            }
            if let c = line.firstIndex(of: ":") {
                let k = String(line[..<c]), v = String(line[line.index(after: c)...]).trimmingCharacters(in: .whitespaces)
                if indent >= 4 && inWords {
                    if k == "start_ms", let ms = Double(v) { flushWord(ms / 1000) }
                    else if k == "text" { wText = unq(v) }
                } else if indent == 2 {
                    if k == "text" { cur?.text = unq(v) }
                    else if k == "start_ms", let ms = Double(v) { cur?.start = ms / 1000 }
                    else if k == "end_ms", let ms = Double(v) { cur?.end = ms / 1000 }
                    else { inWords = false }
                }
            }
        }
        if let c = cur { out.append(c) }
        var res: [LyricLine] = []
        for l in out where l.start >= 0 {
            var words = l.words.map { LyricWord(text: $0.text.trimmingCharacters(in: .whitespaces), start: $0.start) }.filter { !$0.text.isEmpty }
            if words.isEmpty { words = spread(l.text, from: l.start, to: l.end > l.start ? l.end : l.start + 3) }
            res.append(LyricLine(id: res.count, start: l.start, end: l.end > l.start ? l.end : l.start + 3, words: words))
        }
        return res.sorted { $0.start < $1.start }.enumerated().map { LyricLine(id: $0.offset, start: $0.element.start, end: $0.element.end, words: $0.element.words) }
    }

    /// LRC clásico «[mm:ss.xx] texto»
    static func parseLRC(_ s: String) -> [LyricLine] {
        var raw: [(Double, String)] = []
        let rx = try! NSRegularExpression(pattern: "\\[(\\d+):(\\d+(?:[.:]\\d+)?)\\]")
        for line in s.components(separatedBy: "\n") {
            let ns = line as NSString
            let ms = rx.matches(in: line, range: NSRange(location: 0, length: ns.length))
            guard let last = ms.last else { continue }
            let text = ns.substring(from: last.range.location + last.range.length).trimmingCharacters(in: .whitespaces)
            for m in ms {
                let mm = Double(ns.substring(with: m.range(at: 1))) ?? 0
                let ss = Double(ns.substring(with: m.range(at: 2)).replacingOccurrences(of: ":", with: ".")) ?? 0
                raw.append((mm * 60 + ss, text))
            }
        }
        raw.sort { $0.0 < $1.0 }
        var out: [LyricLine] = []
        for (i, r) in raw.enumerated() {
            guard !r.1.isEmpty else { continue }
            let next = i + 1 < raw.count ? raw[i + 1].0 : r.0 + 5
            // lo que se tarda en cantar la línea (no el hueco hasta la siguiente)
            let sing = min(next - r.0, max(1.2, Double(r.1.count) * 0.075 + 0.6))
            out.append(LyricLine(id: out.count, start: r.0, end: r.0 + sing, words: spread(r.1, from: r.0, to: r.0 + sing)))
        }
        return out
    }

    /// Reparte las palabras de una línea según su longitud
    static func spread(_ text: String, from a: Double, to b: Double) -> [LyricWord] {
        let ws = text.split(separator: " ").map(String.init)
        let total = Double(ws.reduce(0) { $0 + $1.count + 1 })
        var t = a, out: [LyricWord] = []
        for w in ws {
            out.append(LyricWord(text: w, start: t))
            t += (b - a) * Double(w.count + 1) / max(1, total)
        }
        return out
    }
}


/// Cuando no hay letra en internet: se deduce escuchando la canción con el reconocimiento de voz
/// del propio iPhone (sin conexión si el idioma está descargado). Con música de fondo puede fallar
/// palabras, pero da la letra con el tiempo de cada palabra.
enum LyricsGuess {
    private static var mem: [String: LyricsDoc] = [:]

    static func authorized() async -> Bool {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: return true
        case .notDetermined:
            return await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
        default: return false
        }
    }

    /// Letra deducida (va llamando a `update` según la va oyendo)
    @MainActor
    static func run(q: Player.QItem, artist: String, title: String, progress: @escaping (String) -> Void, update: @escaping (LyricsDoc) -> Void) async -> LyricsDoc? {
        let key = "oida_" + Lyrics.key(artist, title)
        if let m = mem[key] { return m }
        let file = Lyrics.dir.appendingPathComponent(key + ".json")
        if let d = try? Data(contentsOf: file), let o = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] {
            let doc = fromJSON(o); mem[key] = doc; return doc
        }
        guard await authorized() else { progress("Activa «Reconocimiento de voz» para Surco en Ajustes"); return nil }
        guard let audio = await Chords.localAudio(for: q, progress: progress) else { return nil }
        progress("Escuchando la letra…")
        // idioma: español primero; si no entiende casi nada, inglés
        var best: LyricsDoc?
        var bestConf: Float = -1
        for lang in ["es-ES", "en-US"] {
            guard let (doc, conf) = await recognize(audio, lang: lang, update: { d in if bestConf < 0 { update(d) } }) else { continue }
            if conf > bestConf { best = doc; bestConf = conf }
            if conf > 0.45 { break }
            progress("Probando en inglés…")
        }
        guard let b = best, b.lines.count >= 2 else { return nil }
        mem[key] = b
        if let d = try? JSONSerialization.data(withJSONObject: toJSON(b)) { try? d.write(to: file, options: .atomic) }
        return b
    }

    private static func recognize(_ url: URL, lang: String, update: @escaping (LyricsDoc) -> Void) async -> (LyricsDoc, Float)? {
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)), rec.isAvailable else { return nil }
        let req = SFSpeechURLRecognitionRequest(url: url)
        req.shouldReportPartialResults = true
        req.taskHint = .dictation
        if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        if #available(iOS 16.0, *) { req.addsPunctuation = false }
        return await withCheckedContinuation { (c: CheckedContinuation<(LyricsDoc, Float)?, Never>) in
            var done = false
            var lastPartial = Date.distantPast
            var keep: SFSpeechRecognitionTask?
            keep = rec.recognitionTask(with: req) { result, error in
                if done { return }
                if let r = result {
                    let segs = r.bestTranscription.segments
                    if r.isFinal {
                        done = true
                        let conf = segs.isEmpty ? 0 : segs.map(\.confidence).reduce(0, +) / Float(segs.count)
                        c.resume(returning: (build(segs), conf))
                        _ = keep
                        return
                    }
                    if Date().timeIntervalSince(lastPartial) > 1.5 {
                        lastPartial = Date()
                        let d = build(segs)
                        DispatchQueue.main.async { update(d) }
                    }
                }
                if error != nil {
                    done = true
                    // a veces corta antes del final: nos quedamos con lo que haya
                    if let r = result, !r.bestTranscription.segments.isEmpty {
                        let segs = r.bestTranscription.segments
                        c.resume(returning: (build(segs), segs.map(\.confidence).reduce(0, +) / Float(segs.count)))
                    } else { c.resume(returning: nil) }
                }
            }
        }
    }

    /// Palabras → líneas (corta en las pausas o cada ~8 palabras)
    static func build(_ segs: [SFTranscriptionSegment]) -> LyricsDoc {
        var lines: [LyricLine] = []
        var cur: [LyricWord] = []
        var lastEnd = 0.0
        func flush() {
            guard let f = cur.first else { return }
            lines.append(LyricLine(id: lines.count, start: f.start, end: lastEnd, words: cur))
            cur = []
        }
        for s in segs {
            let w = s.substring.trimmingCharacters(in: .whitespaces)
            guard !w.isEmpty else { continue }
            if !cur.isEmpty && (s.timestamp - lastEnd > 0.75 || cur.count >= 8) { flush() }
            cur.append(LyricWord(text: w, start: s.timestamp))
            lastEnd = s.timestamp + max(0.15, s.duration)
        }
        flush()
        var d = LyricsDoc(lines: lines, synced: true, wordSync: true, plain: "")
        d.guessed = true
        return d
    }

    static func toJSON(_ d: LyricsDoc) -> [[String: Any]] {
        d.lines.map { l in ["s": l.start, "e": l.end, "w": l.words.map { ["t": $0.text, "s": $0.start] }] }
    }

    static func fromJSON(_ a: [[String: Any]]) -> LyricsDoc {
        var lines: [LyricLine] = []
        for o in a {
            let ws = (o["w"] as? [[String: Any]] ?? []).map { LyricWord(text: $0["t"] as? String ?? "", start: $0["s"] as? Double ?? 0) }
            lines.append(LyricLine(id: lines.count, start: o["s"] as? Double ?? 0, end: o["e"] as? Double ?? 0, words: ws))
        }
        var d = LyricsDoc(lines: lines, synced: true, wordSync: true, plain: "")
        d.guessed = true
        return d
    }
}
