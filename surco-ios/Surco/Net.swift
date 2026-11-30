import Foundation

/// Llamadas a Deezer (API pública, sin cuenta) con un pequeño margen entre peticiones.
enum Deezer {
    private static let gate = Gate()

    actor Gate {
        var last = Date.distantPast
        func wait() async {
            let d = Date().timeIntervalSince(last)
            if d < 0.13 { try? await Task.sleep(nanoseconds: UInt64((0.13 - d) * 1_000_000_000)) }
            last = Date()
        }
    }

    static func q(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    static func json(_ url: String) async throws -> [String: Any] {
        var lastErr: Error = URLError(.unknown)
        for attempt in 0..<4 {
            await gate.wait()
            do {
                var req = URLRequest(url: URL(string: url)!, timeoutInterval: 12)
                req.setValue("es-ES,es", forHTTPHeaderField: "Accept-Language")
                let (d, _) = try await URLSession.shared.data(for: req)
                guard let o = try JSONSerialization.jsonObject(with: d) as? [String: Any] else { throw URLError(.cannotParseResponse) }
                if o["error"] != nil { throw URLError(.resourceUnavailable) }
                return o
            } catch {
                lastErr = error
                try? await Task.sleep(nanoseconds: UInt64(1_200_000_000) * UInt64(attempt + 1))
            }
        }
        throw lastErr
    }

    static func data(_ url: String) async throws -> [[String: Any]] {
        (try await json(url))["data"] as? [[String: Any]] ?? []
    }
}

extension Dictionary where Key == String, Value == Any {
    func s(_ k: String) -> String { (self[k] as? String) ?? (self[k].map { "\($0)" } ?? "") }
    func i(_ k: String) -> Int { (self[k] as? NSNumber)?.intValue ?? Int(s(k)) ?? 0 }
    func d(_ k: String) -> [String: Any]? { self[k] as? [String: Any] }
}

/// Busca el enlace de YouTube de una canción como el Exportador de Spotify:
/// primero YouTube Music (versión «audio» oficial, luego el videoclip) y si no, YouTube.
enum YtFind {
    struct Hit: Codable { let id: String; let kind: String; var url: String { "https://www.youtube.com/watch?v=\(id)" } }
    private static let UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36"

    static func find(title: String, artist: String?) async -> Hit? {
        let first = (artist ?? "").components(separatedBy: ",").first?.trimmingCharacters(in: .whitespaces) ?? ""
        let q = (first + " " + title).trimmingCharacters(in: .whitespaces)
        let key = "yt:" + q.lowercased()
        if let d = UserDefaults.standard.data(forKey: key), let h = try? JSONDecoder().decode(Hit.self, from: d) { return h }
        var atv: String?, omv: String?, other: String?
        if let s = try? await post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", origin: "https://music.youtube.com",
                                   body: ["context": ["client": ["clientName": "WEB_REMIX", "clientVersion": "1.20260901.01.00", "hl": "es", "gl": "ES"]], "query": q]) {
            let re = try! NSRegularExpression(pattern: "\"videoId\":\"([A-Za-z0-9_-]{11})\"")
            let tipo = try! NSRegularExpression(pattern: "\"musicVideoType\":\"(MUSIC_VIDEO_TYPE_\\w+)\"")
            let ns = s as NSString
            for m in re.matches(in: s, range: NSRange(location: 0, length: ns.length)) {
                if atv != nil { break }
                let id = ns.substring(with: m.range(at: 1))
                let start = m.range.location + m.range.length
                let len = min(700, ns.length - start)
                var t = ""
                if let tm = tipo.firstMatch(in: s, range: NSRange(location: start, length: len)) { t = ns.substring(with: tm.range(at: 1)) }
                if t == "MUSIC_VIDEO_TYPE_ATV" { atv = id }
                else if t == "MUSIC_VIDEO_TYPE_OMV" && omv == nil { omv = id }
                else if !t.isEmpty && !t.contains("PODCAST") && other == nil { other = id }
            }
        }
        var r: Hit?
        if let a = atv { r = Hit(id: a, kind: "audio") }
        else if let o = omv { r = Hit(id: o, kind: "vídeo") }
        else {
            if let id = await webSearch(q).first?.id { r = Hit(id: id, kind: "vídeo") }
            if r == nil, let o = other { r = Hit(id: o, kind: "vídeo") }
        }
        if let h = r, let d = try? JSONEncoder().encode(h) { UserDefaults.standard.set(d, forKey: key) }
        return r
    }

    struct Video: Identifiable { let id: String; let title: String; let channel: String; let length: String; var thumb: String { "https://i.ytimg.com/vi/\(id)/mqdefault.jpg" } }

    /// Búsqueda normal en YouTube (para el buscador de descargas).
    static func webSearch(_ q: String) async -> [Video] {
        guard let s = try? await post("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", origin: "https://www.youtube.com",
                                      body: ["context": ["client": ["clientName": "WEB", "clientVersion": "2.20260901.00.00", "hl": "es", "gl": "ES"]], "query": q, "params": "EgIQAQ%3D%3D"]),
              let o = try? JSONSerialization.jsonObject(with: Data(s.utf8)) else { return [] }
        var out: [Video] = []
        func walk(_ x: Any) {
            if out.count >= 20 { return }
            if let d = x as? [String: Any] {
                if let vr = d["videoRenderer"] as? [String: Any], let id = vr["videoId"] as? String {
                    out.append(Video(id: id, title: text(vr["title"]), channel: text(vr["ownerText"]), length: text(vr["lengthText"])))
                    return
                }
                for v in d.values { walk(v) }
            } else if let a = x as? [Any] { for v in a { walk(v) } }
        }
        walk(o)
        return out
    }

    static func text(_ x: Any?) -> String {
        guard let d = x as? [String: Any] else { return "" }
        if let s = d["simpleText"] as? String { return s }
        if let runs = d["runs"] as? [[String: Any]] { return runs.compactMap { $0["text"] as? String }.joined() }
        return ""
    }

    /// Título de un vídeo (para nombrar el archivo).
    static func title(of id: String) async -> String? {
        guard let s = try? await post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", origin: "https://www.youtube.com",
                                      body: ["context": ["client": ["clientName": "WEB", "clientVersion": "2.20260901.00.00", "hl": "es", "gl": "ES"]], "videoId": id]),
              let o = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any],
              let vd = o["videoDetails"] as? [String: Any], let t = vd["title"] as? String else {
            // plan B: oEmbed
            if let u = URL(string: "https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=\(id)"),
               let res = try? await URLSession.shared.data(from: u),
               let o = try? JSONSerialization.jsonObject(with: res.0) as? [String: Any] { return o["title"] as? String }
            return nil
        }
        return t
    }

    static func videoId(from s: String) -> String? {
        let pats = ["(?:v=|/shorts/|youtu\\.be/|/embed/|/live/)([A-Za-z0-9_-]{11})", "^([A-Za-z0-9_-]{11})$"]
        for p in pats {
            let re = try! NSRegularExpression(pattern: p)
            let ns = s as NSString
            if let m = re.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) { return ns.substring(with: m.range(at: 1)) }
        }
        return nil
    }

    static func playlistId(from s: String) -> String? {
        let re = try! NSRegularExpression(pattern: "[?&]list=([A-Za-z0-9_-]+)")
        let ns = s as NSString
        if let m = re.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) { return ns.substring(with: m.range(at: 1)) }
        return nil
    }

    /// Vídeos de una lista de reproducción de YouTube.
    static func playlist(_ id: String) async -> (String, [Video]) {
        guard let s = try? await post("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", origin: "https://www.youtube.com",
                                      body: ["context": ["client": ["clientName": "WEB", "clientVersion": "2.20260901.00.00", "hl": "es", "gl": "ES"]], "browseId": "VL" + id]),
              let o = try? JSONSerialization.jsonObject(with: Data(s.utf8)) else { return ("", []) }
        var out: [Video] = []
        var name = ""
        if let d = o as? [String: Any], let md = d["metadata"] as? [String: Any], let pm = md["playlistMetadataRenderer"] as? [String: Any] {
            name = pm["title"] as? String ?? ""
        }
        func walk(_ x: Any) {
            if let d = x as? [String: Any] {
                if let vr = d["playlistVideoRenderer"] as? [String: Any], let vid = vr["videoId"] as? String {
                    out.append(Video(id: vid, title: text(vr["title"]), channel: text(vr["shortBylineText"]), length: text(vr["lengthText"])))
                    return
                }
                for v in d.values { walk(v) }
            } else if let a = x as? [Any] { for v in a { walk(v) } }
        }
        walk(o)
        return (name, out)
    }

    static func post(_ url: String, origin: String, body: [String: Any]) async throws -> String {
        var lastErr: Error = URLError(.unknown)
        for attempt in 0..<3 {
            do {
                var req = URLRequest(url: URL(string: url)!, timeoutInterval: 12)
                req.httpMethod = "POST"
                req.setValue("application/json", forHTTPHeaderField: "Content-Type")
                req.setValue(UA, forHTTPHeaderField: "User-Agent")
                req.setValue(origin, forHTTPHeaderField: "Origin")
                req.setValue(origin + "/", forHTTPHeaderField: "Referer")
                req.setValue("SOCS=CAI", forHTTPHeaderField: "Cookie")
                req.httpBody = try JSONSerialization.data(withJSONObject: body)
                let (d, resp) = try await URLSession.shared.data(for: req)
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 200
                if code == 429 || code >= 500 { throw URLError(.badServerResponse) }
                if code >= 400 { return "" }
                return String(decoding: d, as: UTF8.self)
            } catch {
                lastErr = error
                try? await Task.sleep(nanoseconds: UInt64(attempt + 1) * 1_500_000_000)
            }
        }
        throw lastErr
    }
}
