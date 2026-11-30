import Foundation
import Network

/// Canción nueva de un Mix (aún no está en el móvil, o está en la lista temporal).
final class NewSong: Codable {
    var title = "", artist = ""
    var cover: String?
    var because: String?
    var savedId: String?
    var dz = 0
    var requested = false
    var notFound = false
    var track: Track? = nil
    enum CodingKeys: String, CodingKey { case title = "t", artist = "a", cover = "c", because = "b", savedId = "sv", dz, requested = "rq", notFound = "nf" }
    init() {}
}

/// 3 Mix al día: 15 canciones tuyas + 15 nuevas parecidas (Deezer). Las nuevas se bajan a
/// «Mix diario N · nuevas» al abrir el Mix; las que no guardes se borran al día siguiente.
final class MixStore {
    static let shared = MixStore()
    static let MIXES = 3, OWN = 15, NEW = 15

    static func tempList(_ n: Int) -> String { "Mix diario \(n) · nuevas" }
    static func isTemp(_ name: String?) -> Bool {
        guard let n = name else { return false }
        return n.range(of: "^Mix diario \\d+ · nuevas$", options: .regularExpression) != nil
    }

    struct Plan: Codable {
        var day = ""
        var fetched = false
        var tries = 0
        var mixes: [[NewSong]] = []
    }

    private(set) var plan = Plan()
    private let lock = NSLock()
    private var fetching = false
    private var lastTry = Date.distantPast
    private var file: URL { Library.shared.data.appendingPathComponent("surco_mixes.json") }

    private init() {
        if let d = try? Data(contentsOf: file), let p = try? JSONDecoder().decode(Plan.self, from: d) { plan = p }
    }

    func save() {
        lock.lock(); let p = plan; lock.unlock()
        if let d = try? JSONEncoder().encode(p) { try? d.write(to: file, options: .atomic) }
    }

    /// Si ha cambiado el día: borra las nuevas que no guardaste y empieza un plan nuevo.
    func rollover(_ all: [Item]) -> Bool {
        let today = PlayLog.dayKey()
        if plan.day == today { return false }
        var deleted = false
        if !plan.day.isEmpty {
            for it in all where MixStore.isTemp(it.list) { Library.shared.delete(it); deleted = true }
            for n in 1...6 {
                let dir = Library.shared.lists.appendingPathComponent(MixStore.tempList(n))
                try? FileManager.default.removeItem(at: dir)
            }
        }
        lock.lock(); plan = Plan(); plan.day = today; lock.unlock()
        save()
        return deleted
    }

    /// Junta cada Mix con sus nuevas, en orden tuya, nueva, tuya, nueva…
    func apply(_ s: Snap) {
        lock.lock(); let news = plan.mixes; lock.unlock()
        for mix in s.mixes {
            let list = mix.idx < news.count ? news[mix.idx] : []
            var pool = s.byKey[MixStore.tempList(mix.idx + 1)]?.tracks ?? []
            for ns in list {
                ns.track = nil
                if let sv = ns.savedId { ns.track = s.byId[sv]; continue }
                let want = MixStore.norm(ns.title)
                if let i = pool.firstIndex(where: { let have = MixStore.norm($0.item.title); return !want.isEmpty && (have.contains(want) || want.contains(MixStore.norm($0.song))) }) {
                    ns.track = pool.remove(at: i)
                }
            }
            for ns in list where ns.track == nil && ns.savedId == nil && ns.requested && !ns.notFound && !pool.isEmpty {
                ns.track = pool.removeFirst()
            }
            mix.nuevas = list
            mix.own = mix.tracks
            var play: [Track] = []
            var i = 0, j = 0
            let own = mix.tracks
            while i < own.count || j < list.count {
                if i < own.count { play.append(own[i]); i += 1 }
                while j < list.count && list[j].track == nil { j += 1 }
                if j < list.count { play.append(list[j].track!); j += 1 }
            }
            mix.tracks = play
            Engine.finish(mix)
        }
    }

    static func norm(_ s: String) -> String {
        var t = Engine.norm(s)
        t = t.replacingOccurrences(of: "\\(.*?\\)|\\[.*?\\]", with: " ", options: .regularExpression)
        t = t.replacingOccurrences(of: "feat\\..*$", with: "", options: .regularExpression)
        return t.filter { $0.isLetter || $0.isNumber }
    }

    // MARK: buscar canciones nuevas (Deezer)

    func fetch(_ s: Snap, done: @escaping () -> Void) {
        lock.lock()
        let p = plan
        if p.fetched || fetching || s.mixes.isEmpty || Date().timeIntervalSince(lastTry) < (p.tries == 0 ? 0 : 300) { lock.unlock(); return }
        fetching = true; lastTry = Date()
        lock.unlock()
        Task.detached(priority: .utility) {
            var mineTitles = Set(s.all.map { MixStore.norm($0.song) })
            let mineArtists = Set(s.all.compactMap { $0.artistKey })
            var used = Set<Int>()
            for l in p.mixes { for ns in l { used.insert(ns.dz); mineTitles.insert(MixStore.norm(ns.title)) } }
            var added = false, full = true
            var extra: [[NewSong]] = []
            for mix in s.mixes {
                let already = mix.idx < p.mixes.count ? p.mixes[mix.idx].count : 0
                var l: [NewSong] = []
                if already < MixStore.NEW {
                    l = await MixStore.newFor(mix, want: MixStore.NEW - already, mineTitles: &mineTitles, mineArtists: mineArtists, used: &used)
                    if !l.isEmpty { added = true }
                    if already + l.count < MixStore.NEW { full = false }
                }
                extra.append(l)
            }
            self.lock.lock()
            if self.plan.day == PlayLog.dayKey() {
                for (i, l) in extra.enumerated() {
                    while self.plan.mixes.count <= i { self.plan.mixes.append([]) }
                    self.plan.mixes[i].append(contentsOf: l)
                }
                self.plan.tries += 1
                self.plan.fetched = full || self.plan.tries >= 4
            }
            self.fetching = false
            self.lock.unlock()
            self.save()
            NSLog("SURCO mix nuevas: %@", extra.map { "\($0.count)" }.joined(separator: ","))
            if added { await MainActor.run { done() } }
        }
    }

    static func newFor(_ mix: Coll, want: Int, mineTitles: inout Set<String>, mineArtists: Set<String>, used: inout Set<Int>) async -> [NewSong] {
        var cnt: [String: Int] = [:], pretty: [String: String] = [:]
        for t in mix.own ?? mix.tracks {
            guard let k = t.artistKey else { continue }
            cnt[k, default: 0] += 1 + t.plays
            pretty[k] = t.artist
        }
        let seeds = Array(cnt.keys.sorted { cnt[$0]! > cnt[$1]! }.prefix(6))
        var out: [NewSong] = []
        if seeds.isEmpty { return out }
        var rel: [[String: Any]] = [], because: [String] = []
        var relIds = Set<Int>()
        for sk in seeds {
            if rel.count >= 30 { break }
            let name = pretty[sk] ?? sk
            guard let f = try? await Deezer.data("https://api.deezer.com/search/artist?limit=3&q=" + Deezer.q(name)), let first = f.first else { continue }
            guard let r = try? await Deezer.data("https://api.deezer.com/artist/\(first.i("id"))/related?limit=15") else { continue }
            for a in r {
                if let k = Engine.artistKey(a.s("name")), mineArtists.contains(k) { continue }
                if !relIds.insert(a.i("id")).inserted { continue }
                rel.append(a); because.append(name)
            }
        }
        var rnd = SeededRandom(seed: UInt64(Int(PlayLog.dayKey()) ?? 0) &* 31 &+ UInt64(mix.idx))
        var order = Array(0..<rel.count); order.shuffle(using: &rnd)
        var tops: [Int: [[String: Any]]] = [:]
        for _ in 0..<4 where out.count < want {
            for oi in order {
                if out.count >= want { break }
                let a = rel[oi]
                var top = tops[oi]
                if top == nil {
                    top = (try? await Deezer.data("https://api.deezer.com/artist/\(a.i("id"))/top?limit=8")) ?? []
                    tops[oi] = top
                }
                for tr in top! {
                    let tid = tr.i("id")
                    if used.contains(tid) { continue }
                    let title = tr.s("title_short").isEmpty ? tr.s("title") : tr.s("title_short")
                    if mineTitles.contains(MixStore.norm(title)) { continue }
                    used.insert(tid); mineTitles.insert(MixStore.norm(title))
                    let s = NewSong()
                    s.title = title
                    s.artist = tr.d("artist")?.s("name") ?? a.s("name")
                    s.cover = tr.d("album")?.s("cover_medium")
                    s.dz = tid
                    s.because = because[oi]
                    out.append(s)
                    break
                }
            }
        }
        out.shuffle(using: &rnd)
        return out
    }

    // MARK: descargas

    static var onWifi = true
    private static let monitor: NWPathMonitor = {
        let m = NWPathMonitor()
        m.pathUpdateHandler = { p in MixStore.onWifi = p.status == .satisfied && !p.isExpensive && !p.isConstrained }
        m.start(queue: DispatchQueue(label: "red"))
        return m
    }()
    static func startMonitor() { _ = monitor }

    func pending(_ idx: Int) -> [NewSong] {
        lock.lock(); defer { lock.unlock() }
        guard idx < plan.mixes.count else { return [] }
        return plan.mixes[idx].filter { !$0.requested && $0.track == nil && $0.savedId == nil }
    }

    func markSaved(_ ns: NewSong, id: String) {
        lock.lock(); ns.savedId = id; lock.unlock()
        save()
    }
}
