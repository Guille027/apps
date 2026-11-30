import Foundation

/// Modelo de la biblioteca + Mix diarios + recomendaciones (port de Engine.java).
final class Track: Identifiable, Hashable {
    let item: Item
    var id: String { item.id }
    let song: String
    var artist: String?
    var artistKey: String?
    var albumKey: String?
    var dur: Double = 0
    let added: Date
    let audio: Bool
    var temp = false
    var lists: [String] = []
    var st: PlayLog.Stat?
    var plays: Int { st?.plays ?? 0 }
    var last: Double { st?.last ?? 0 }

    init(_ it: Item) {
        item = it
        song = Engine.song(it.title)
        added = it.added
        audio = it.isAudio
    }
    static func == (a: Track, b: Track) -> Bool { a.id == b.id }
    func hash(into h: inout Hasher) { h.combine(id) }
}

final class Coll: Identifiable, Hashable {
    var key: String
    var name: String
    var album = false, special = false, artist = false
    var tracks: [Track] = []
    var last: Double = 0, created: Double = 0, dur: Double = 0
    var plays = 0
    var idx = -1           // índice de Mix
    var desc: String?
    var nuevas: [NewSong]? // solo Mix
    var own: [Track]?
    var id: String { key }
    init(key: String, name: String) { self.key = key; self.name = name }
    static func == (a: Coll, b: Coll) -> Bool { a.key == b.key }
    func hash(into h: inout Hasher) { h.combine(key) }
}

final class Snap {
    var all: [Track] = []
    var byId: [String: Track] = [:]
    var lists: [Coll] = [], albums: [Coll] = []
    var everything = Coll(key: Library.ALL, name: "Todas las canciones")
    var loose = Coll(key: Library.LOOSE, name: "Sin lista")
    var byKey: [String: Coll] = [:]
    var mixes: [Coll] = []
    var artists: [Coll] = []
    var hasHistory = false
    var items: [Item] = []
}

enum Engine {
    // MARK: títulos

    private static let junk = try! NSRegularExpression(pattern: "\\s*[\\(\\[][^\\)\\]]*(official|oficial|video|vídeo|audio|lyric|letra|visuali[sz]er|hd|4k|mv|m/v|clip|remaster|en vivo|live)[^\\)\\]]*[\\)\\]]", options: [.caseInsensitive])

    static func song(_ title: String) -> String {
        var t = junk.stringByReplacingMatches(in: title, range: NSRange(title.startIndex..., in: title), withTemplate: "")
        if let r = t.range(of: " | ") { t = String(t[..<r.lowerBound]) }
        if let r = dash(t), t.distance(from: r.upperBound, to: t.endIndex) > 0, t.distance(from: t.startIndex, to: r.lowerBound) > 0 {
            t = String(t[r.upperBound...])
        }
        t = t.replacingOccurrences(of: "\"", with: "").trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? title : t
    }

    private static func dash(_ t: String) -> Range<String.Index>? {
        t.range(of: " - ") ?? t.range(of: " – ") ?? t.range(of: " — ")
    }

    static func titleArtist(_ title: String) -> String? {
        guard let r = dash(title) else { return nil }
        let n = title.distance(from: title.startIndex, to: r.lowerBound)
        guard n > 0, n <= 45 else { return nil }
        return String(title[..<r.lowerBound]).trimmingCharacters(in: .whitespaces)
    }

    static func artistKey(_ a: String?) -> String? {
        guard var k = a?.lowercased() else { return nil }
        for sep in [" feat", " ft.", " ft ", ",", " & ", " x ", " y ", "/"] {
            if let r = k.range(of: sep), k.distance(from: k.startIndex, to: r.lowerBound) > 0 { k = String(k[..<r.lowerBound]) }
        }
        k = k.filter { $0.isLetter || $0.isNumber }
        return k.count < 2 ? nil : k
    }

    static func norm(_ s: String?) -> String {
        guard let s = s else { return "" }
        return s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es")).lowercased()
    }

    static func normKey(_ s: String?) -> String { norm(s).filter { $0.isLetter || $0.isNumber } }

    // MARK: construcción

    static func build() -> Snap {
        let s = Snap()
        let L = Library.shared
        var items = L.allItems()
        if MixStore.shared.rollover(items) { items = L.allItems() }
        s.items = items
        let (stats, pairs, _) = PlayLog.shared.snapshot()
        s.hasHistory = !stats.isEmpty
        var tempIds = Set<String>()
        for it in items where MixStore.isTemp(it.list) { tempIds.insert(it.id) }

        for it in items {
            let t = Track(it)
            t.st = stats[it.id]
            t.temp = tempIds.contains(it.id)
            let (d, a) = L.meta(it)
            t.dur = d
            if let a = a, !a.isEmpty, !a.hasPrefix("<") { t.artist = a }
            if let ta = titleArtist(it.title) { t.artist = ta }
            t.artistKey = artistKey(t.artist)
            if !t.temp { s.all.append(t) }
            s.byId[t.id] = t
        }

        for n in L.listNames() {
            let col = Coll(key: n, name: n)
            col.album = L.isAlbum(n)
            col.created = L.createdAt(n)
            if MixStore.isTemp(n) {
                col.special = true
                col.tracks = L.items(for: n, all: items).compactMap { s.byId[$0.id] }
                finish(col); s.byKey[n] = col
                continue
            }
            for it in L.items(for: n, all: items) {
                if let t = s.byId[it.id] { col.tracks.append(t); t.lists.append(n) }
            }
            finish(col)
            if col.album { s.albums.append(col) } else { s.lists.append(col) }
            s.byKey[n] = col
        }
        // artistas
        var arts: [String: Coll] = [:]
        var order: [String] = []
        for t in s.all {
            guard let k = t.artistKey else { continue }
            if arts[k] == nil {
                let a = Coll(key: "artist:" + k, name: t.artist ?? k); a.special = true; a.artist = true
                arts[k] = a; order.append(k)
            }
            arts[k]!.tracks.append(t)
        }
        for k in order {
            let a = arts[k]!
            a.tracks.sort { $0.plays != $1.plays ? $0.plays > $1.plays : $0.song.localizedCaseInsensitiveCompare($1.song) == .orderedAscending }
            finish(a); s.artists.append(a); s.byKey[a.key] = a
        }
        s.artists.sort { $0.plays != $1.plays ? $0.plays > $1.plays : $0.tracks.count > $1.tracks.count }
        for al in s.albums { for t in al.tracks where t.albumKey == nil { t.albumKey = al.key } }

        s.everything = special(s, Library.ALL, "Todas las canciones", items)
        s.loose = special(s, Library.LOOSE, "Sin lista", items)
        mixes(s, pairs)
        MixStore.shared.apply(s)
        return s
    }

    private static func special(_ s: Snap, _ key: String, _ name: String, _ items: [Item]) -> Coll {
        let col = Coll(key: key, name: name); col.special = true
        for it in Library.shared.items(for: key, all: items) {
            if let t = s.byId[it.id], !t.temp { col.tracks.append(t) }
        }
        finish(col); s.byKey[key] = col
        return col
    }

    static func finish(_ c: Coll) {
        c.last = 0; c.plays = 0; c.dur = 0
        for t in c.tracks { c.last = max(c.last, t.last); c.plays += t.plays; c.dur += t.dur }
    }

    // MARK: Mix diarios (propagación de etiquetas, igual que en Android)

    static func mixes(_ s: Snap, _ pairs: [String: Int]) {
        let audio = s.all.filter { $0.audio }.sorted { $0.id < $1.id }
        let n = audio.count
        guard n >= 6 else { return }
        var index: [String: Int] = [:]
        for (i, t) in audio.enumerated() { index[t.id] = i }
        var w: [Int64: Float] = [:]
        func addW(_ a: Int, _ b: Int, _ v: Float) {
            if a == b { return }
            let k = a < b ? (Int64(a) << 32) | Int64(b) : (Int64(b) << 32) | Int64(a)
            w[k, default: 0] += v
        }
        for col in s.lists + s.albums {
            var idx = col.tracks.compactMap { index[$0.id] }
            if idx.count < 2 { continue }
            if idx.count > 350 { idx = Array(idx.prefix(350)) }
            let v = 3 * min(1, 30 / Float(idx.count))
            for a in 0..<idx.count { for b in (a + 1)..<idx.count { addW(idx[a], idx[b], v) } }
        }
        var byArtist: [String: [Int]] = [:]
        for i in 0..<n { if let k = audio[i].artistKey { byArtist[k, default: []].append(i) } }
        for l in byArtist.values where l.count >= 2 && l.count <= 80 {
            for a in 0..<l.count { for b in (a + 1)..<l.count { addW(l[a], l[b], 2) } }
        }
        for (k, v) in pairs {
            let ab = k.components(separatedBy: ">")
            if ab.count == 2, let a = index[ab[0]], let b = index[ab[1]] { addW(a, b, 1.5 * Float(min(4, v))) }
        }
        var adj = [[(Int, Float)]](repeating: [], count: n)
        for (k, v) in w {
            let a = Int(k >> 32), b = Int(k & 0xffffffff)
            adj[a].append((b, v)); adj[b].append((a, v))
        }
        var label = Array(0..<n)
        var rng = SeededRandom(seed: 7)
        var seq = Array(0..<n)
        for _ in 0..<25 {
            seq.shuffle(using: &rng)
            var changed = false
            for i in seq {
                if adj[i].isEmpty { continue }
                var votes: [Int: Float] = [:]
                for (nb, wt) in adj[i] { votes[label[nb], default: 0] += wt }
                var best = label[i]; var bw: Float = -1
                for (l, v) in votes.sorted(by: { $0.key < $1.key }) where v > bw + 1e-4 { bw = v; best = l }
                if best != label[i] { label[i] = best; changed = true }
            }
            if !changed { break }
        }
        var groups: [Int: [Track]] = [:]
        var gorder: [Int] = []
        for i in 0..<n where !adj[i].isEmpty {
            if groups[label[i]] == nil { gorder.append(label[i]) }
            groups[label[i], default: []].append(audio[i])
        }
        var fam = gorder.compactMap { groups[$0] }.filter { $0.count >= 6 }
        var split: [[Track]] = []
        for g in fam {
            if g.count > 120 && Double(g.count) > Double(n) * 0.6 {
                var byList: [String: [Track]] = [:]; var lo: [String] = []
                for t in g {
                    let k = t.lists.first ?? ""
                    if byList[k] == nil { lo.append(k) }
                    byList[k, default: []].append(t)
                }
                for k in lo where byList[k]!.count >= 6 { split.append(byList[k]!) }
            } else { split.append(g) }
        }
        fam = split.sorted { weight($0) > weight($1) }
        if fam.count > MixStore.MIXES { fam = Array(fam.prefix(MixStore.MIXES)) }

        let cal = Calendar.current
        let day = Int64(cal.component(.year, from: Date())) * 1000 + Int64(cal.ordinality(of: .day, in: .year, for: Date()) ?? 0)
        let now = Date().timeIntervalSince1970 * 1000
        for (f, g) in fam.enumerated() {
            let anchor = g.map { $0.id }.min() ?? ""
            var rnd = SeededRandom(seed: UInt64(bitPattern: day &* 131 &+ Int64(stableHash(anchor))))
            let mix = Coll(key: "mix:\(f + 1)", name: "Mix diario \(f + 1)")
            mix.idx = f; mix.special = true
            mix.tracks = pick(g, &rnd, now)
            if mix.tracks.count < MixStore.OWN { pad(&mix.tracks, g, audio, &rnd, now) }
            mix.desc = describe(g)
            finish(mix)
            s.mixes.append(mix); s.byKey[mix.key] = mix
        }
    }

    static func stableHash(_ s: String) -> Int32 {
        var h: Int32 = 0
        for u in s.utf16 { h = h &* 31 &+ Int32(u) }
        return h
    }

    private static func weight(_ g: [Track]) -> Float { g.reduce(0) { $0 + 1 + Float($1.plays) } }

    static func score(_ t: Track, _ now: Double) -> Double {
        if t.plays == 0 { return 0.2 }
        let days = (now - t.last) / 86400000
        return Double(t.plays) * exp(-days / 45) + 0.3 - 0.4 * Double(min(3, t.st?.skips ?? 0))
    }

    private static func pick(_ g: [Track], _ rnd: inout SeededRandom, _ now: Double) -> [Track] {
        let size = min(MixStore.OWN, g.count)
        let top = g.sorted { score($0, now) > score($1, now) }
        var out: [Track] = []; var have = Set<String>()
        func add(_ t: Track) { if have.insert(t.id).inserted { out.append(t) } }
        var head = Array(top.prefix(30)); head.shuffle(using: &rnd)
        for t in head { if out.count >= size / 2 { break }; add(t) }
        var forgotten: [Track] = [], fresh: [Track] = []
        for t in g {
            let addedMs = t.added.timeIntervalSince1970 * 1000
            if (t.plays > 0 && now - t.last > 21 * 86400000) || (t.plays == 0 && now - addedMs > 30 * 86400000) { forgotten.append(t) }
            if now - addedMs < 21 * 86400000 { fresh.append(t) }
        }
        forgotten.shuffle(using: &rnd); fresh.shuffle(using: &rnd)
        let fq = out.count + Int((Float(size) * 0.3).rounded())
        for t in forgotten { if out.count >= fq { break }; add(t) }
        let nq = out.count + Int((Float(size) * 0.2).rounded())
        for t in fresh { if out.count >= nq { break }; add(t) }
        var rest = g; rest.shuffle(using: &rnd)
        for t in rest { if out.count >= size { break }; add(t) }
        out.shuffle(using: &rnd)
        return out
    }

    private static func pad(_ out: inout [Track], _ g: [Track], _ audio: [Track], _ rnd: inout SeededRandom, _ now: Double) {
        let arts = Set(g.compactMap { $0.artistKey })
        let have = Set(out.map { $0.id })
        var same: [Track] = [], rest: [Track] = []
        for t in audio where !have.contains(t.id) {
            if let k = t.artistKey, arts.contains(k) { same.append(t) } else { rest.append(t) }
        }
        same.shuffle(using: &rnd)
        rest.sort { score($0, now) > score($1, now) }
        var restTop = Array(rest.prefix(40)); restTop.shuffle(using: &rnd)
        for t in same + restTop { if out.count >= MixStore.OWN { break }; out.append(t) }
    }

    private static func describe(_ g: [Track]) -> String {
        var cnt: [String: Int] = [:], pretty: [String: String] = [:]
        var known = 0
        for t in g { guard let k = t.artistKey else { continue }; known += 1; cnt[k, default: 0] += 1; if pretty[k] == nil { pretty[k] = t.artist } }
        if Double(known) >= Double(g.count) * 0.3 && !cnt.isEmpty {
            let es = cnt.sorted { $0.value > $1.value }
            var s = es.prefix(3).compactMap { pretty[$0.key] }.joined(separator: ", ")
            if es.count > 3 { s += " y más" }
            return s
        }
        var lc: [String: Int] = [:]
        for t in g { for l in t.lists { lc[l, default: 0] += 1 } }
        if let best = lc.max(by: { $0.value < $1.value })?.key { return "Lo que pones en «\(best)»" }
        return "\(g.count) canciones parecidas"
    }

    // MARK: secciones de Inicio (filter: 0 todo, 1 música, 2 vídeos)

    static func ok(_ t: Track, _ f: Int) -> Bool { f == 0 || (f == 1) == t.audio }
    static func ok(_ c: Coll, _ f: Int) -> Bool { f == 0 ? !c.tracks.isEmpty : c.tracks.contains { ok($0, f) } }

    static func quick(_ s: Snap, _ f: Int) -> [Coll] {
        let res = (s.lists + s.albums).filter { ok($0, f) }.sorted { $0.last != $1.last ? $0.last > $1.last : $0.created > $1.created }
        return Array(res.prefix(6))
    }

    static func recent(_ s: Snap, _ f: Int) -> [Coll] {
        Array((s.lists + s.albums).filter { $0.last > 0 && ok($0, f) }.sorted { $0.last > $1.last }.prefix(10))
    }

    struct Rec { let coll: Coll; let kicker: String; let title: String; let sub: String }

    static func recommend(_ s: Snap, _ f: Int) -> Rec? {
        let all = s.lists + s.albums
        if all.isEmpty { return nil }
        let h = Calendar.current.component(.hour, from: Date())
        var best: Coll?; var bv = 0.0
        for c in all where ok(c, f) {
            var v = 0.0
            for t in c.tracks { if let st = t.st { v += Double(st.hours[(h + 23) % 24] + 2 * st.hours[h] + st.hours[(h + 1) % 24]) } }
            v /= sqrt(Double(max(1, c.tracks.count)))
            if v > bv { bv = v; best = c }
        }
        let now = Date().timeIntervalSince1970 * 1000
        let franja = h < 6 ? "esta madrugada" : h < 13 ? "esta mañana" : h < 21 ? "esta tarde" : "esta noche"
        var old: Coll?
        for c in all where ok(c, f) && c.plays >= 3 && now - c.last >= 14 * 86400000 {
            if old == nil || c.plays > old!.plays { old = c }
        }
        let doy = Calendar.current.ordinality(of: .day, in: .year, for: Date()) ?? 0
        if let o = old, best == nil || doy % 2 == 0 {
            let n = o.tracks.filter { now - $0.last > 14 * 86400000 }.count
            let df = DateFormatter(); df.locale = Locale(identifier: "es_ES"); df.dateFormat = "d 'de' MMMM"
            return Rec(coll: o, kicker: "SURCO TE SUGIERE", title: "Redescubre «\(o.name)»",
                       sub: "\(songs(n)) que no suenan desde el \(df.string(from: Date(timeIntervalSince1970: o.last / 1000)))")
        }
        if let b = best { return Rec(coll: b, kicker: "SURCO TE SUGIERE", title: "«\(b.name)» para \(franja)", sub: "Es lo que más sueles poner a estas horas") }
        guard let big = all.filter({ ok($0, f) }).max(by: { $0.tracks.count < $1.tracks.count }) else { return nil }
        return Rec(coll: big, kicker: "SURCO TE SUGIERE", title: "Dale al play a «\(big.name)»", sub: songs(big.tracks.count) + (big.dur > 0 ? " · " + fmtLong(big.dur) : ""))
    }

    static func forgotten(_ s: Snap, _ f: Int) -> [Track] {
        let now = Date().timeIntervalSince1970 * 1000
        var res = Array(s.all.filter { ok($0, f) && $0.plays >= 2 && now - $0.last > 21 * 86400000 }.sorted { $0.plays > $1.plays }.prefix(15))
        var r = SeededRandom(seed: UInt64(Calendar.current.ordinality(of: .day, in: .year, for: Date()) ?? 1))
        res.shuffle(using: &r)
        return Array(res.prefix(5))
    }

    static func favourites(_ s: Snap, _ f: Int) -> [Track] {
        let now = Date().timeIntervalSince1970 * 1000
        return Array(s.all.filter { ok($0, f) && $0.plays >= 2 }.sorted { score($0, now) > score($1, now) }.prefix(10))
    }

    static func added(_ s: Snap, _ f: Int) -> [Track] {
        Array(s.all.filter { ok($0, f) }.sorted { $0.added > $1.added }.prefix(5))
    }
}

/// Generador aleatorio con semilla (para que los Mix sean estables durante el día)
struct SeededRandom: RandomNumberGenerator {
    var state: UInt64
    init(seed: UInt64) { state = seed &+ 0x9E3779B97F4A7C15 }
    mutating func next() -> UInt64 {
        state = state &+ 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

// MARK: - Estadísticas (pestaña Tú)

final class Stats {
    var totalMs = 0.0, weekMs = 0.0, prevWeekMs = 0.0
    var totalPlays = 0, songsN = 0, streak = 0, bestStreak = 0, discoveries = 0, activeDays = 0
    var week = [Double](repeating: 0, count: 7)
    var weekLabels = [String](repeating: "", count: 7)
    var hours = [Int](repeating: 0, count: 24)
    var topHour = -1
    var topSongs: [Track] = [], topArtists: [Coll] = [], topColls: [Coll] = []
    var mostSkipped: Track?
    var comboA: Track?, comboB: Track?, comboN = 0
    var audioShare = 1.0

    static func msOf(_ t: Track) -> Double {
        guard let st = t.st else { return 0 }
        if st.ms > 0 { return st.ms }
        return Double(st.plays) * (t.dur > 0 ? t.dur * 1000 : 200000) * 0.85
    }

    static func build(_ s: Snap) -> Stats {
        let r = Stats()
        let (_, pairs, days) = PlayLog.shared.snapshot()
        let now = Date().timeIntervalSince1970 * 1000
        var audioMs = 0.0, allMs = 0.0
        for t in s.all {
            guard let st = t.st else { continue }
            let ms = msOf(t)
            r.totalMs += ms; allMs += ms
            if t.audio { audioMs += ms }
            r.totalPlays += st.plays
            if st.plays > 0 { r.songsN += 1 }
            for i in 0..<24 { r.hours[i] += st.hours[i] }
            if st.first > 0 && now - st.first < 30 * 86400000 && st.plays > 0 { r.discoveries += 1 }
            if st.skips >= 3 && (r.mostSkipped == nil || st.skips > (r.mostSkipped!.st?.skips ?? 0)) { r.mostSkipped = t }
        }
        if allMs > 0 { r.audioShare = audioMs / allMs }
        var best = 0
        for i in 0..<24 where r.hours[i] > best { best = r.hours[i]; r.topHour = i }
        let dn = ["D", "L", "M", "X", "J", "V", "S"]
        let cal = Calendar.current
        for i in 0..<7 {
            let d = cal.date(byAdding: .day, value: -(6 - i), to: Date())!
            r.week[i] = days[PlayLog.dayKey(d)]?.ms ?? 0
            r.weekLabels[i] = i == 6 ? "Hoy" : dn[cal.component(.weekday, from: d) - 1]
            r.weekMs += r.week[i]
        }
        for i in 7..<14 {
            let d = cal.date(byAdding: .day, value: -i, to: Date())!
            r.prevWeekMs += days[PlayLog.dayKey(d)]?.ms ?? 0
        }
        r.activeDays = days.values.filter { $0.plays > 0 }.count
        var d = Date()
        if (days[PlayLog.dayKey(d)]?.plays ?? 0) == 0 { d = cal.date(byAdding: .day, value: -1, to: d)! }
        while (days[PlayLog.dayKey(d)]?.plays ?? 0) > 0 {
            r.streak += 1
            d = cal.date(byAdding: .day, value: -1, to: d)!
        }
        var run = 0; var prev: Date?
        let fmt = DateFormatter(); fmt.dateFormat = "yyyyMMdd"
        for k in days.keys.sorted() {
            guard let dd = fmt.date(from: k) else { continue }
            if (days[k]?.plays ?? 0) == 0 { run = 0; prev = dd; continue }
            if let p = prev, let nx = cal.date(byAdding: .day, value: 1, to: p), cal.isDate(nx, inSameDayAs: dd) { run += 1 } else { run = 1 }
            r.bestStreak = max(r.bestStreak, run)
            prev = dd
        }
        r.bestStreak = max(r.bestStreak, r.streak)
        r.topSongs = Array(s.all.filter { $0.plays > 0 }.sorted { $0.plays != $1.plays ? $0.plays > $1.plays : $0.last > $1.last }.prefix(5))
        var arts: [String: Coll] = [:]
        for t in s.all where t.plays > 0 { if let k = t.artistKey, let a = s.byKey["artist:" + k] { arts[a.key] = a } }
        r.topArtists = Array(arts.values.sorted { $0.plays > $1.plays }.prefix(8))
        r.topColls = Array((s.lists + s.albums).filter { $0.plays > 0 }.sorted { $0.plays > $1.plays }.prefix(3))
        for (k, v) in pairs where v >= 2 && v > r.comboN {
            let ab = k.components(separatedBy: ">")
            guard ab.count == 2, let a = s.byId[ab[0]], let b = s.byId[ab[1]] else { continue }
            r.comboA = a; r.comboB = b; r.comboN = v
        }
        return r
    }

    var persona: String? {
        if topHour < 0 { return nil }
        if topHour >= 5 && topHour < 12 { return "Madrugador" }
        if topHour >= 12 && topHour < 18 { return "De sobremesa" }
        if topHour >= 18 && topHour < 22 { return "De tarde" }
        return "Noctámbulo"
    }

    static func hoursText(_ ms: Double) -> String {
        let h = ms / 3600000
        if h >= 10 { return "\(Int(h.rounded())) h" }
        if h >= 1 { return String(format: "%.1f h", h).replacingOccurrences(of: ".", with: ",") }
        return "\(Int((ms / 60000).rounded())) min"
    }
}
