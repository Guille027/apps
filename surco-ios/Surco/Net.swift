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
        let key = "yt2:" + q.lowercased()
        if let d = UserDefaults.standard.data(forKey: key), let h = try? JSONDecoder().decode(Hit.self, from: d) { return h }
        var atv: String?, omv: String?, other: String?
        if let s = try? await post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", origin: "https://music.youtube.com",
                                   body: ["context": ["client": ["clientName": "WEB_REMIX", "clientVersion": "1.20260901.01.00", "hl": "es", "gl": "ES"]], "query": q]) {
            // puntuamos cada resultado: la canción original del artista gana a remixes, mashups, covers, directos…
            if let best = pick(s, title: title, artist: first) {
                if best.1 == "ATV" { atv = best.0 } else if best.1 == "OMV" { omv = best.0 } else { other = best.0 }
            }
        }
        var r: Hit?
        if let a = atv { r = Hit(id: a, kind: "audio") }
        else if let o = omv { r = Hit(id: o, kind: "vídeo") }
        else if let o = other { r = Hit(id: o, kind: "vídeo") }
        else if let id = await webSearch(q).first?.id { r = Hit(id: id, kind: "vídeo") }
        if let h = r, let d = try? JSONEncoder().encode(h) { UserDefaults.standard.set(d, forKey: key) }
        return r
    }

    static let bad = ["remix", "rmx", "mashup", "mash up", "mezcla", "cover", "sped up", "speed up", "slowed", "nightcore",
                      "8d", "reverb", "bass boost", "karaoke", "instrumental", "live", "en vivo", "en directo", "directo", "concierto",
                      "edit", "versión", "version", "acoustic", "acústic", "tiktok", "loop", "1 hour", "1 hora", "lyrics", "letra", "parodia", "reacción", "reaction"].map { nrm($0) }

    static func nrm(_ x: String) -> String {
        let f = x.lowercased().folding(options: .diacriticInsensitive, locale: Locale(identifier: "es"))
        let cleaned = String(f.map { ($0.isLetter || $0.isNumber || $0 == " ") ? $0 : " " })
        return cleaned.split(separator: " ").joined(separator: " ")
    }
    static func hasWord(_ hay: String, _ w: String) -> Bool { (" " + hay + " ").contains(" " + w + " ") }

    /// (videoId, tipo) del resultado de YouTube Music que más se parece a la canción original.
    static func pick(_ body: String, title: String, artist: String) -> (String, String)? {
        guard let o = try? JSONSerialization.jsonObject(with: Data(body.utf8)) else { return nil }
        var cands: [(String, String, String, String)] = []
        func runs(_ x: Any?) -> String {
            var out = ""
            func w(_ y: Any?) {
                if let d = y as? [String: Any] {
                    if let t = d["text"] as? String { out += t }
                    for (k, v) in d where !(k == "text" && v is String) { w(v) }
                } else if let a = y as? [Any] { for v in a { w(v) } }
            }
            w(x); return out
        }
        func firstMatch(_ re: String, _ s: String) -> String? {
            guard let r = try? NSRegularExpression(pattern: re), let m = r.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) else { return nil }
            return (s as NSString).substring(with: m.range(at: 1))
        }
        func walk(_ x: Any) {
            if let d = x as? [String: Any] {
                var r = d["musicResponsiveListItemRenderer"] as? [String: Any]
                var card = false
                if r == nil, let c = d["musicCardShelfRenderer"] as? [String: Any] { r = c; card = true }
                if let r = r {
                    let js = String(decoding: (try? JSONSerialization.data(withJSONObject: r)) ?? Data(), as: UTF8.self)
                    if let vid = firstMatch("\"videoId\":\"([A-Za-z0-9_-]{11})\"", js) {
                        let tipo = (firstMatch("\"musicVideoType\":\"MUSIC_VIDEO_TYPE_(\\w+)\"", js)) ?? ""
                        var ti = "", sub = ""
                        if card { ti = runs(r["title"]); sub = runs(r["subtitle"]) }
                        else if let fc = r["flexColumns"] as? [Any] { ti = fc.count > 0 ? runs(fc[0]) : ""; sub = fc.count > 1 ? runs(fc[1]) : "" }
                        if !ti.isEmpty { cands.append((vid, tipo, ti, sub)) }
                    }
                    if !card { return }
                }
                for v in d.values { walk(v) }
            } else if let a = x as? [Any] { for v in a { walk(v) } }
        }
        walk(o)
        let nt = nrm(title), na = nrm(artist)
        var best: (String, String)?; var bs = -1e9
        for c in cands {
            let ct = nrm(c.2), sub = nrm(c.3), tipo = c.1
            if tipo.contains("PODCAST") { continue }
            var sc = 0.0
            sc += tipo == "ATV" ? 25 : tipo == "OMV" ? 15 : -10
            let artistOk = !na.isEmpty && (sub.contains(na) || ct.contains(na))
            if artistOk { sc += 40 } else if !na.isEmpty { sc -= 30 }
            let rest = na.isEmpty ? ct : ct.replacingOccurrences(of: na, with: " ")
            if rest.contains(nt) { sc += 25 } else {
                let w = nt.split(separator: " ").map(String.init)
                let hit = w.filter { !$0.isEmpty && rest.contains($0) }.count
                sc += 25.0 * Double(hit) / Double(max(1, w.count)) - 10
            }
            for b in bad where hasWord(ct, b) && !hasWord(nt, b) { sc -= 45 }
            if ct.contains(" x ") && !nt.contains(" x ") { sc -= 15 }
            sc -= Double(max(0, rest.count - nt.count - 25)) * 0.3
            if sc > bs { bs = sc; best = (c.0, tipo) }
        }
        return best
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

    /// Vídeos relacionados (lo que YouTube pondría a continuación).
    static func related(_ id: String) async -> [Video] {
        guard let s = try? await post("https://www.youtube.com/youtubei/v1/next?prettyPrint=false", origin: "https://www.youtube.com",
                                      body: ["context": ["client": ["clientName": "WEB", "clientVersion": "2.20260901.00.00", "hl": "es", "gl": "ES"]], "videoId": id]),
              let o = try? JSONSerialization.jsonObject(with: Data(s.utf8)) else { return [] }
        var out: [Video] = []
        let durRe = try! NSRegularExpression(pattern: "^\\d{1,2}(:\\d{2}){1,2}$")
        func findDur(_ x: Any) -> String? {
            if let st = x as? String, durRe.firstMatch(in: st, range: NSRange(location: 0, length: (st as NSString).length)) != nil { return st }
            if let d = x as? [String: Any] { for v in d.values { if let r = findDur(v) { return r } } }
            if let a = x as? [Any] { for v in a { if let r = findDur(v) { return r } } }
            return nil
        }
        func walk(_ x: Any) {
            if out.count >= 25 { return }
            if let d = x as? [String: Any] {
                if let vr = (d["compactVideoRenderer"] ?? d["videoRenderer"]) as? [String: Any], let vid = vr["videoId"] as? String {
                    let t = text(vr["title"])
                    if !t.isEmpty && vid != id { out.append(Video(id: vid, title: t, channel: text(vr["shortBylineText"] ?? vr["ownerText"]), length: text(vr["lengthText"]))) }
                    return
                }
                if let lk = d["lockupViewModel"] as? [String: Any], let vid = lk["contentId"] as? String {
                    let type = lk["contentType"] as? String ?? "LOCKUP_CONTENT_TYPE_VIDEO"
                    let md = (lk["metadata"] as? [String: Any])?["lockupMetadataViewModel"] as? [String: Any]
                    let t = (md?["title"] as? [String: Any])?["content"] as? String ?? ""
                    var ch = ""
                    if let rows = ((md?["metadata"] as? [String: Any])?["contentMetadataViewModel"] as? [String: Any])?["metadataRows"] as? [[String: Any]],
                       let parts = rows.first?["metadataParts"] as? [[String: Any]], let tx = parts.first?["text"] as? [String: Any] {
                        ch = tx["content"] as? String ?? ""
                    }
                    if type == "LOCKUP_CONTENT_TYPE_VIDEO", vid.count == 11, !t.isEmpty, vid != id {
                        out.append(Video(id: vid, title: t, channel: ch, length: findDur(lk["contentImage"] ?? [:]) ?? ""))
                    }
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
