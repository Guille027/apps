import Foundation

/// Recomendaciones de artistas y álbumes que aún no tienes (Deezer). Port de Discover.java.
enum Discover {
    struct Rec: Codable, Identifiable, Hashable {
        var id: Int = 0
        var albumId: Int = 0
        var name = ""
        var pic: String?
        var because: String?
        var album: String?
        var cover: String?
        var genre: String?
        var info: String?
        var fans = 0
        var score = 0.0
        var uid: String { "\(id)-\(albumId)-\(album ?? "")" }
    }

    struct Result: Codable {
        var ts: Double = 0
        var sig = ""
        var items: [Rec] = []
        var genres: [String] = []
        var genrePct: [Int] = []
        var error: String?
    }

    struct Like { var seeds: [Rec] = []; var artists: [Rec] = []; var albums: [Rec] = [] }
    struct Song: Identifiable { let id = UUID(); let title: String; let artist: String; let secs: Int }

    static var file: URL { Library.shared.data.appendingPathComponent("surco_descubre.json") }

    static func cached() -> Result? {
        guard let d = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Result.self, from: d)
    }

    static func save(_ r: Result) { if let d = try? JSONEncoder().encode(r) { try? d.write(to: file, options: .atomic) } }

    static func seeds(_ s: Snap) -> [Coll] {
        Array(s.artists.sorted { Double($0.plays * 2 + $0.tracks.count) > Double($1.plays * 2 + $1.tracks.count) }.prefix(6))
    }

    static func sig(_ seeds: [Coll]) -> String { seeds.map { $0.key }.joined(separator: "|") }

    static func stale(_ s: Snap) -> Bool {
        let sd = seeds(s)
        if sd.isEmpty { return false }
        guard let r = cached() else { return true }
        return sig(sd) != r.sig || Date().timeIntervalSince1970 * 1000 - r.ts > 24 * 3600000 || r.items.isEmpty
    }

    private static var genreCache: [Int: String] = [:]

    static func genreNames() async -> [Int: String] {
        if !genreCache.isEmpty { return genreCache }
        var m: [Int: String] = [:]
        if let d = try? await Deezer.data("https://api.deezer.com/genre") { for g in d { m[g.i("id")] = g.s("name") } }
        genreCache = m
        return m
    }

    static func compute(_ s: Snap) async throws -> Result {
        let sd = seeds(s)
        let mine = Set(s.artists.map { Engine.normKey($0.name) })
        let gn = await genreNames()
        var cand: [Int: Rec] = [:]
        var genreCount: [String: Int] = [:]
        var ok = 0
        for (si, seed) in sd.enumerated() {
            guard let found = try? await Deezer.data("https://api.deezer.com/search/artist?limit=3&q=" + Deezer.q(seed.name)), !found.isEmpty else { continue }
            let sn = Engine.normKey(seed.name)
            let best = found.first { Engine.normKey($0.s("name")) == sn } ?? found[0]
            let id = best.i("id")
            ok += 1
            if let al = try? await Deezer.data("https://api.deezer.com/artist/\(id)/albums?limit=5"), let g = pickGenre(al, gn) {
                genreCount[g, default: 0] += 1 + seed.plays
            }
            guard let rel = try? await Deezer.data("https://api.deezer.com/artist/\(id)/related?limit=12") else { continue }
            let w = 1.0 + 0.15 * Double(sd.count - si)
            for (i, a) in rel.enumerated() {
                if mine.contains(Engine.normKey(a.s("name"))) { continue }
                var e = cand[a.i("id")] ?? Rec(id: a.i("id"), name: a.s("name"), pic: a.s("picture_medium"), because: seed.name, fans: a.i("nb_fan"))
                e.score += w / (1 + Double(i) * 0.25)
                cand[e.id] = e
            }
        }
        if ok == 0 { throw URLError(.notConnectedToInternet) }
        var list = cand.values.sorted { $0.score + log10(1 + Double($0.fans)) * 0.08 > $1.score + log10(1 + Double($1.fans)) * 0.08 }
        list = Array(list.prefix(18))
        for i in list.indices {
            if let al = try? await Deezer.data("https://api.deezer.com/artist/\(list[i].id)/albums?limit=30"), let pick = pickAlbum(al) {
                list[i].album = pick.s("title"); list[i].cover = pick.s("cover_medium"); list[i].albumId = pick.i("id")
                let g = gn[pick.i("genre_id")] ?? ""
                list[i].genre = g.isEmpty ? "Otros" : g
            } else { list[i].genre = "Otros" }
        }
        var r = Result()
        r.ts = Date().timeIntervalSince1970 * 1000; r.sig = sig(sd); r.items = list
        let total = max(1, genreCount.values.reduce(0, +))
        for (g, v) in genreCount.sorted(by: { $0.value > $1.value }) {
            r.genres.append(g); r.genrePct.append(max(1, Int((Double(v) * 100 / Double(total)).rounded())))
        }
        return r
    }

    static func pickAlbum(_ al: [[String: Any]]) -> [String: Any]? {
        var best: [String: Any]?; var bv = -1.0
        for x in al {
            let t = x.s("title").lowercased()
            var v = Double(x.i("fans"))
            if x.s("record_type") != "album" { v *= 0.3 }
            if t.range(of: "\\b(live|en vivo|directo|remix|mixes|remixes|karaoke|instrumental|acoustic)\\b", options: .regularExpression) != nil { v *= 0.2 }
            if t.range(of: "(deluxe|anniversary|edition|edición|remaster)", options: .regularExpression) != nil { v *= 0.7 }
            if v > bv { bv = v; best = x }
        }
        return best
    }

    static func pickGenre(_ al: [[String: Any]], _ gn: [Int: String]) -> String? {
        for a in al { let g = a.i("genre_id"); if g > 0, let n = gn[g], !n.isEmpty { return n } }
        return nil
    }

    static func byGenre(_ r: Result) -> [(String, [Rec])] {
        var m: [String: [Rec]] = [:]; var order: [String] = []
        for g in r.genres { if m[g] == nil { m[g] = []; order.append(g) } }
        for e in r.items {
            let g = e.genre ?? "Otros"
            if m[g] == nil { m[g] = []; order.append(g) }
            m[g]!.append(e)
        }
        return order.compactMap { g in (m[g]?.isEmpty ?? true) ? nil : (g, m[g]!) }
    }

    /// «Quiero algo como…»
    static func like(_ query: String, mine: Set<String>) async throws -> Like {
        let gn = await genreNames()
        var out = Like()
        let parts = query.components(separatedBy: CharacterSet(charactersIn: ",;+")).flatMap { $0.components(separatedBy: " y ") }
        var cand: [Int: Rec] = [:]
        var seedIds = Set<Int>()
        for p0 in parts {
            var p = p0.trimmingCharacters(in: .whitespaces)
            p = p.replacingOccurrences(of: "^(algo|quiero|como|parecido a|tipo|rollo|estilo)\\s+", with: "", options: [.regularExpression, .caseInsensitive])
            p = p.replacingOccurrences(of: "^(algo|como|a)\\s+", with: "", options: [.regularExpression, .caseInsensitive]).trimmingCharacters(in: .whitespaces)
            if p.count < 2 { continue }
            let found = try await Deezer.data("https://api.deezer.com/search/artist?limit=5&q=" + Deezer.q(p))
            if found.isEmpty { continue }
            let pn = Engine.normKey(p)
            let best = found.first { Engine.normKey($0.s("name")) == pn } ?? found[0]
            let seed = Rec(id: best.i("id"), name: best.s("name"), pic: best.s("picture_medium"), fans: best.i("nb_fan"))
            out.seeds.append(seed); seedIds.insert(seed.id)
            let rel = (try? await Deezer.data("https://api.deezer.com/artist/\(seed.id)/related?limit=20")) ?? []
            for (i, a) in rel.enumerated() {
                var e = cand[a.i("id")] ?? Rec(id: a.i("id"), name: a.s("name"), pic: a.s("picture_medium"), because: seed.name,
                                                 info: mine.contains(Engine.normKey(a.s("name"))) ? "Ya lo tienes" : nil, fans: a.i("nb_fan"))
                e.score += 1 / (1 + Double(i) * 0.2)
                cand[e.id] = e
            }
        }
        if out.seeds.isEmpty { return out }
        for id in seedIds { cand[id] = nil }
        var list = cand.values.sorted { x, y in
            let hx = x.info != nil ? 1 : 0, hy = y.info != nil ? 1 : 0
            if hx != hy { return hx < hy }
            return x.score + log10(1 + Double(x.fans)) * 0.05 > y.score + log10(1 + Double(y.fans)) * 0.05
        }
        list = Array(list.prefix(16))
        var n = 0
        for i in list.indices {
            if n >= 10 { break }
            guard let al = try? await Deezer.data("https://api.deezer.com/artist/\(list[i].id)/albums?limit=30"), let pick = pickAlbum(al) else { continue }
            list[i].album = pick.s("title"); list[i].cover = pick.s("cover_medium"); list[i].albumId = pick.i("id")
            let g = gn[pick.i("genre_id")] ?? ""
            list[i].genre = g.isEmpty ? "Otros" : g
            out.albums.append(list[i]); n += 1
        }
        out.artists = list
        return out
    }

    static func searchAlbums(_ query: String) async throws -> [Rec] {
        let gn = await genreNames()
        let d = try await Deezer.data("https://api.deezer.com/search/album?limit=30&q=" + Deezer.q(query))
        var out: [Rec] = []; var seen = Set<String>()
        for x in d {
            let ar = x.d("artist") ?? [:]
            var e = Rec(id: ar.i("id"), albumId: x.i("id"), name: ar.s("name"), pic: ar.s("picture_medium"), album: x.s("title"), cover: x.s("cover_medium"))
            let g = gn[x.i("genre_id")] ?? ""
            e.genre = g.isEmpty ? "Otros" : g
            let n = x.i("nb_tracks"), type = x.s("record_type")
            e.info = (type == "single" ? "Single" : type == "ep" ? "EP" : "Álbum") + (n > 0 ? " · " + songs(n) : "")
            if seen.insert((e.name + "|" + (e.album ?? "")).lowercased()).inserted { out.append(e) }
        }
        return out
    }

    static func tracks(_ e: inout Rec) async throws -> [Song] {
        var id = e.albumId
        if id <= 0 {
            let f = try await Deezer.data("https://api.deezer.com/search/album?limit=5&q=" + Deezer.q(e.name + " " + (e.album ?? "")))
            guard !f.isEmpty else { throw URLError(.fileDoesNotExist) }
            id = (f.first { $0.s("title").caseInsensitiveCompare(e.album ?? "") == .orderedSame } ?? f[0]).i("id")
            e.albumId = id
        }
        let d = try await Deezer.data("https://api.deezer.com/album/\(id)/tracks?limit=100")
        return d.map { t in Song(title: t.s("title"), artist: t.d("artist")?.s("name") ?? e.name, secs: t.i("duration")) }
    }
}
