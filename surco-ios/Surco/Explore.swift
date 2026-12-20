import SwiftUI

// MARK: - Datos de Deezer

struct DzArtist: Hashable, Identifiable { var id: Int; var name: String; var pic: String?; var fans: Int = 0 }
struct DzAlbum: Hashable, Identifiable { var id: Int; var title: String; var cover: String?; var artist: String; var artistId: Int; var artistPic: String?; var type: String; var date: String? }
struct DzSong: Hashable, Identifiable {
    var id: String { "\(artist)|\(title)" }
    var title: String; var artist: String; var cover: String?; var album: String = ""; var albumId: Int = 0
    var artistId: Int = 0; var rank: Int = 0; var secs: Int = 0
    var video: String? = nil   // si viene de YouTube (no está en Deezer)
}

/// Ruta para abrir el perfil de un artista
struct ArtistRef: Hashable { var id: Int; var name: String; var pic: String? }

enum Explore {
    static func norm(_ s: String) -> String { MixStore.norm(s) }

    /// 3 igual · 2 empieza igual · 1 lo contiene
    static func match(_ name: String, _ q: String) -> Int {
        let n = norm(name), w = norm(q)
        if n.isEmpty || w.isEmpty { return 0 }
        if n == w { return 3 }
        if n.hasPrefix(w) || (w.hasPrefix(n) && n.count > 3) { return 2 }
        if n.contains(w) || (w.contains(n) && n.count > 3) { return 1 }
        return 0
    }
    static func lg(_ x: Int) -> Double { log10(Double(max(1, x))) }
    static func enc(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    static func artist(_ o: [String: Any]) -> DzArtist {
        DzArtist(id: o.i("id"), name: o.s("name"), pic: o["picture_xl"] as? String ?? o["picture_medium"] as? String, fans: o.i("nb_fan"))
    }
    static func song(_ o: [String: Any], artistName: String? = nil, cover: String? = nil, album: String? = nil) -> DzSong {
        let ar = o.d("artist"), al = o.d("album")
        let t = (o["title_short"] as? String) ?? o.s("title")
        return DzSong(title: t, artist: artistName ?? ar?.s("name") ?? "", cover: cover ?? al?.s("cover_medium"),
                      album: album ?? al?.s("title") ?? "", albumId: al?.i("id") ?? 0, artistId: ar?.i("id") ?? 0,
                      rank: o.i("rank"), secs: o.i("duration"))
    }
    static func album(_ o: [String: Any], artist: String? = nil, artistId: Int? = nil, artistPic: String? = nil) -> DzAlbum {
        let ar = o.d("artist")
        return DzAlbum(id: o.i("id"), title: o.s("title"), cover: o["cover_xl"] as? String ?? o["cover_medium"] as? String,
                       artist: artist ?? ar?.s("name") ?? "", artistId: artistId ?? ar?.i("id") ?? 0,
                       artistPic: artistPic ?? ar?["picture_xl"] as? String, type: o.s("record_type"),
                       date: o["release_date"] as? String)
    }

    enum Best { case artist(DzArtist), album(DzAlbum), song(DzSong) }
    struct Found { var best: Best?; var songs: [DzSong] = []; var artists: [DzArtist] = []; var albums: [DzAlbum] = [] }

    /// Búsqueda al estilo Spotify: lo que más se parece a lo escrito y es más popular, arriba.
    static func search(_ q: String) async -> Found {
        async let a = try? Deezer.data("https://api.deezer.com/search/artist?limit=6&q=\(enc(q))")
        async let b = try? Deezer.data("https://api.deezer.com/search/album?limit=10&q=\(enc(q))")
        async let t = try? Deezer.data("https://api.deezer.com/search?limit=15&q=\(enc(q))")
        let arts = (await a ?? []).map(artist)
        let albs = (await b ?? []).map { album($0) }
        var songs = (await t ?? []).map { song($0) }
        func sA(_ x: DzArtist) -> Double { Double(match(x.name, q) * 10) + lg(x.fans) * 1.3 }
        func sT(_ x: DzSong) -> Double { Double(max(match(x.title, q), match(x.artist + " " + x.title, q)) * 10) + lg(x.rank) }
        func sB(_ x: DzAlbum, _ i: Int) -> Double {
            let mr = songs.filter { $0.albumId == x.id }.map(\.rank).max() ?? 0
            let pop = mr > 0 ? lg(mr) : 4.2 - Double(i) * 0.35
            let full = x.type == "album" || x.type == "compile"
            return Double(match(x.title, q) * 10) + pop + (full ? 0.6 : -1)
        }
        let ta = arts.max { sA($0) < sA($1) }
        let ib = albs.indices.max { sB(albs[$0], $0) < sB(albs[$1], $1) }
        let tt = songs.max { sT($0) < sT($1) }
        let va = ta.map(sA) ?? -1, vb = ib.map { sB(albs[$0], $0) } ?? -1, vt = tt.map(sT) ?? -1
        var f = Found()
        if va >= vb && va >= vt, let x = ta { f.best = .artist(x) }
        else if vb >= vt, let i = ib { f.best = .album(albs[i]) }
        else if let x = tt { f.best = .song(x) }
        songs.sort { sT($0) > sT($1) }
        f.songs = songs
        f.artists = arts.sorted { sA($0) > sA($1) }
        f.albums = albs
        return f
    }

    static func label(_ type: String) -> String {
        switch type { case "single": return "Sencillo"; case "ep": return "EP"; case "compile": return "Recopilatorio"; default: return "Álbum" }
    }

    static func fans(_ n: Int) -> String {
        if n >= 1_000_000 { return String(format: "%.1f M", Double(n) / 1e6).replacingOccurrences(of: ".", with: ",") }
        if n >= 1000 { return String(format: "%.1f mil", Double(n) / 1e3).replacingOccurrences(of: ".", with: ",") }
        return "\(n)"
    }

    static func date(_ d: String?) -> String {
        guard let d = d, d.count >= 10 else { return d ?? "" }
        let m = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"]
        let p = d.split(separator: "-")
        guard p.count == 3, let mo = Int(p[1]), let day = Int(p[2]), (1...12).contains(mo) else { return d }
        return "\(day) \(m[mo - 1]) \(p[0])"
    }

    static func rec(_ x: DzAlbum) -> Discover.Rec {
        var r = Discover.Rec()
        r.id = x.artistId; r.albumId = x.id; r.name = x.artist; r.pic = x.artistPic; r.album = x.title; r.cover = x.cover
        return r
    }

    @MainActor static func items(_ songs: [DzSong]) -> [Player.QItem] {
        songs.map { AppModel.shared.streamItem(title: $0.title, artist: $0.artist, cover: $0.cover, videoId: $0.video, list: nil) }
    }

    /// Hasta ~80 canciones del artista (sus 50 más escuchadas y las de sus discos recientes)
    static func artistPool(id: Int, name: String, discs: [DzAlbum]) async -> [DzSong] {
        var pool: [DzSong] = [], seen = Set<String>()
        for o in (try? await Deezer.data("https://api.deezer.com/artist/\(id)/top?limit=50")) ?? [] {
            let x = song(o, artistName: name)
            if seen.insert(norm(x.title)).inserted { pool.append(x) }
        }
        for al in discs.prefix(8) where pool.count < 80 {
            for o in (try? await Deezer.data("https://api.deezer.com/album/\(al.id)/tracks?limit=40")) ?? [] {
                let x = song(o, artistName: name, cover: al.cover, album: al.title)
                if seen.insert(norm(x.title)).inserted { pool.append(x) }
            }
        }
        return pool
    }

    // MARK: invitados (ft.) reales, sin productores

    private static var featCache: [String: [String]] = [:]
    static func cachedFeats(_ artist: String, _ title: String) -> [String]? { featCache[norm(artist) + "|" + norm(title)] }

    static func contributors(artist: String, title: String) async -> [String]? {
        let key = norm(artist) + "|" + norm(title)
        if let c = featCache[key] { return c }
        let q = enc("artist:\"\(artist)\" track:\"\(title)\"")
        guard let d = try? await Deezer.data("https://api.deezer.com/search?limit=3&q=\(q)"), let first = d.first else { featCache[key] = []; return nil }
        guard let t = try? await Deezer.json("https://api.deezer.com/track/\(first.i("id"))") else { return nil }
        let st = norm(t.s("title_short")), want = norm(title)
        guard st.contains(want) || want.contains(st) else { featCache[key] = []; return nil }
        let names = ((t["contributors"] as? [[String: Any]]) ?? [])
            .filter { ["main", "featured"].contains(($0["role"] as? String ?? "Main").lowercased()) }
            .map { $0.s("name") }
        featCache[key] = names
        return names
    }

    /// «A, B & C x D» → nombres
    static func splitNames(_ s: String) -> [String] {
        var out: [String] = []
        let parts = s.replacingOccurrences(of: " & ", with: ",").replacingOccurrences(of: " x ", with: ",")
            .replacingOccurrences(of: " X ", with: ",").replacingOccurrences(of: " y ", with: ",")
            .replacingOccurrences(of: " and ", with: ",").replacingOccurrences(of: "/", with: ",").replacingOccurrences(of: "+", with: ",")
            .split(separator: ",")
        for p in parts { let n = p.trimmingCharacters(in: .whitespaces); if n.count > 1 && !out.contains(n) { out.append(n) } }
        return out
    }

    /// Canción y artistas (con invitados escritos en el título) a partir de «Artista - Canción (feat. X)»
    static func credits(_ full: String, fallbackArtist: String? = nil) -> (song: String, artists: [String]) {
        var song = Engine.song(full)
        var names: [String] = []
        var artistPart = Engine.titleArtist(full) ?? fallbackArtist ?? ""
        let featRe = try! NSRegularExpression(pattern: "\\s*(?:[\\(\\[]\\s*(?:feat\\.?|ft\\.?|featuring|with|con)\\s+([^\\)\\]]+)[\\)\\]]|\\s(?:feat\\.?|ft\\.?|featuring)\\s+(.+)$)", options: .caseInsensitive)
        func pull(_ s: inout String) -> [String] {
            let ns = s as NSString
            guard let m = featRe.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) else { return [] }
            let r = m.range(at: 1).location != NSNotFound ? m.range(at: 1) : m.range(at: 2)
            let g = r.location != NSNotFound ? ns.substring(with: r) : ""
            s = ns.substring(to: m.range.location).trimmingCharacters(in: .whitespaces)
            return splitNames(g)
        }
        let fa = pull(&artistPart)
        names = splitNames(artistPart)
        for n in fa + pull(&song) where !names.contains(n) { names.append(n) }
        return (song, names)
    }
}

// MARK: - Recomendaciones dentro de una lista

/// Canciones sugeridas para una lista: se quedan como temporales hasta que las dejas o las quitas.
final class ListRecs: ObservableObject {
    static let shared = ListRecs()
    struct Item: Codable, Hashable, Identifiable {
        var id: String { "\(artist)|\(title)" }
        var title: String; var artist: String; var cover: String?; var secs: Int
    }
    struct Store: Codable { var recs: [String: [Item]] = [:]; var no: [String: [String]] = [:] }
    @Published private(set) var s = Store()
    @Published var busy: Set<String> = []
    private var pools: [String: [Item]] = [:]
    private let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("surco_recomendadas.json")

    init() { if let d = try? Data(contentsOf: file), let x = try? JSONDecoder().decode(Store.self, from: d) { s = x } }
    private func save() { if let d = try? JSONEncoder().encode(s) { try? d.write(to: file, options: .atomic) } }

    func items(_ list: String) -> [Item] { s.recs[list] ?? [] }

    func remove(_ list: String, _ it: Item) {
        s.recs[list]?.removeAll { $0 == it }
        s.no[list, default: []].append(Explore.norm(it.title))
        save()
    }

    /// Dejarla: pasa a ser una canción normal de la lista (sin descargar o descargándola, según el modo)
    @MainActor func keep(_ list: String, _ it: Item) {
        s.recs[list]?.removeAll { $0 == it }
        s.no[list, default: []].append(Explore.norm(it.title))
        save()
        let app = AppModel.shared
        if app.nube {
            _ = Library.shared.addCloud(title: "\(it.artist) - \(it.title)", cover: it.cover, videoId: nil, list: list, secs: Double(it.secs))
            app.reload()
            app.toast("«\(it.title)» añadida a la lista")
        } else {
            _ = Downloader.shared.add(query: (it.title, it.artist), title: "\(it.artist) - \(it.title)", list: list, cover: it.cover)
            app.toast("Descargando «\(it.title)» en la lista")
        }
    }

    /// Añade 5 recomendaciones más según los artistas de la lista
    @MainActor func more(_ list: String, tracks: [Track], count: Int = 5) {
        guard !busy.contains(list) else { return }
        busy.insert(list)
        let have = Set(tracks.map { Explore.norm($0.song) } + items(list).map { Explore.norm($0.title) } + (s.no[list] ?? []))
        var counts: [String: Int] = [:]
        var sample: [String: (String, String)] = [:]
        for t in tracks {
            guard let a0 = t.artist else { continue }
            let a = Similar.cleanArtist(a0), k = Explore.norm(a)
            guard k.count >= 2 else { continue }
            counts[k, default: 0] += 1
            if sample[k] == nil { sample[k] = (a, t.song) }
        }
        let seeds = counts.sorted { $0.value > $1.value }.prefix(6).compactMap { sample[$0.key] }
        Task {
            if (pools[list] ?? []).filter({ !have.contains(Explore.norm($0.title)) }).count < count {
                pools[list] = await Self.buildPool(seeds: seeds)
            }
            var pool = (pools[list] ?? []).filter { !have.contains(Explore.norm($0.title)) }
            var got: [Item] = []
            var perArtist: [String: Int] = [:]
            pool.shuffle()
            for it in pool where got.count < count {
                if perArtist[it.artist, default: 0] >= 2 { continue }   // variedad: máximo 2 del mismo artista por tanda
                perArtist[it.artist, default: 0] += 1
                got.append(it)
            }
            pool.removeAll { got.contains($0) }
            pools[list] = pool
            await MainActor.run {
                s.recs[list, default: []].append(contentsOf: got)
                save()
                busy.remove(list)
                if got.isEmpty { AppModel.shared.toast(seeds.isEmpty ? "Necesito canciones con artista para recomendar" : "No encontré más recomendaciones") }
            }
        }
    }

    /// Canciones candidatas: de los artistas de la lista (las que no tienes) y, sobre todo, de artistas parecidos
    static func buildPool(seeds: [(String, String)]) async -> [Item] {
        var out: [Item] = []
        for (name, song) in seeds {
            let id = await Similar.artistId(artist: name, title: song)
            for x in await Similar.radio(id, limit: 30) { out.append(Item(title: x.title, artist: x.artist, cover: x.cover, secs: x.secs)) }
        }
        var seen = Set<String>()
        return out.filter { seen.insert(Explore.norm($0.title) + "|" + Explore.norm($0.artist)).inserted }
    }
}

// MARK: - Vistas de búsqueda

/// «Mejor resultado», canciones, artistas y álbumes (arriba del buscador)
struct FoundSection: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let f: Explore.Found

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let b = f.best {
                SectionTitle(title: "Mejor resultado")
                best(b).padding(.horizontal, 18)
            }
            if !f.songs.isEmpty {
                SectionTitle(title: "Canciones")
                ForEach(Array(f.songs.prefix(5).enumerated()), id: \.element.id) { i, x in
                    DzSongRow(s: x, sub: "Canción · " + x.artist) { if let it = Explore.items([x]).first { app.playRadio(it) } }
                }
            }
            if !f.artists.isEmpty {
                SectionTitle(title: "Artistas")
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) { ForEach(f.artists) { a in ArtistBubble(a: a) } }.padding(.horizontal, 18)
                }
            }
            if !f.albums.isEmpty {
                SectionTitle(title: "Álbumes y sencillos")
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) { ForEach(f.albums) { a in AlbumCardDz(a: a, showArtist: true) } }.padding(.horizontal, 18)
                }
            }
        }
    }

    @ViewBuilder func best(_ b: Explore.Best) -> some View {
        switch b {
        case .artist(let a): bestCard(a.pic, a.name, "Artista", round: true) { ui.push(.artist(ArtistRef(id: a.id, name: a.name, pic: a.pic))) }
        case .album(let a): bestCard(a.cover, a.title, Explore.label(a.type) + " · " + a.artist, round: false) { ui.push(.album(Explore.rec(a))) }
        case .song(let s): bestCard(s.cover, s.title, "Canción · " + s.artist, round: false) { if let it = Explore.items([s]).first { app.playRadio(it) } }
        }
    }

    func bestCard(_ img: String?, _ title: String, _ sub: String, round: Bool, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            VStack(alignment: .leading, spacing: 4) {
                AsyncCover(key: img) { LetterTile(key: title, name: title, radius: round ? 46 : 8) }
                    .frame(width: 92, height: 92).clipShape(RoundedRectangle(cornerRadius: round ? 46 : 8))
                Text(title).font(.dm(24, .bold)).foregroundColor(T.t1).lineLimit(2).padding(.top, 10)
                Text(sub).font(.dm(13, .semibold)).foregroundColor(T.t2).lineLimit(1)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.07)))
        }.buttonStyle(.plain)
    }
}

/// Fila de canción de internet: tocar = suena; + / ↓ = guardarla
struct DzSongRow: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let s: DzSong
    var number: Int? = nil
    var sub: String? = nil
    let play: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            if let n = number { Text("\(n)").font(.dm(14, .medium)).foregroundColor(T.t2).frame(width: 22) }
            AsyncCover(key: s.cover) { LetterTile(key: s.title, name: s.title, radius: 6) }
                .frame(width: 48, height: 48).clipShape(RoundedRectangle(cornerRadius: 6))
            VStack(alignment: .leading, spacing: 3) {
                Text(s.title).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                Text(sub ?? (s.album.isEmpty ? s.artist : s.album)).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
            }
            Spacer(minLength: 4)
            Button { save(cloud: app.nube) } label: {
                Image(systemName: app.nube ? "plus.circle" : "arrow.down.circle").font(.system(size: 22)).foregroundColor(T.pl).frame(width: 36, height: 44)
            }.buttonStyle(.plain)
            Button {
                ui.actions(s.title, [
                    ActionItem(title: app.nube ? "Descargar" : "Guardar sin descargar") { save(cloud: !app.nube) },
                    ActionItem(title: "Ir al artista") { ui.push(.artist(ArtistRef(id: s.artistId, name: s.artist, pic: nil))) },
                    ActionItem(title: "Añadir a la cola") { Player.shared.add(Explore.items([s])); app.toast("Añadida a la cola") },
                ])
            } label: {
                Image(systemName: "ellipsis").rotationEffect(.degrees(90)).foregroundColor(T.t3).frame(width: 30, height: 44)
            }.buttonStyle(.plain)
        }
        .padding(.leading, number == nil ? 18 : 12).padding(.trailing, 6).padding(.vertical, 5)
        .contentShape(Rectangle())
        .onTapGesture(perform: play)
    }
    func save(cloud: Bool) {
        if cloud {
            _ = Library.shared.addCloud(title: "\(s.artist) - \(s.title)", cover: s.cover, videoId: nil, list: "Descubiertas", secs: Double(s.secs))
            app.reload()
            app.toast("Guardada en «Descubiertas» (sin descargar)")
        } else {
            _ = Downloader.shared.add(query: (s.title, s.artist), title: "\(s.artist) - \(s.title)", list: nil, cover: s.cover)
            app.toast("Descargando «\(s.title)»")
        }
    }
}

struct ArtistBubble: View {
    @EnvironmentObject var ui: UiState
    let a: DzArtist
    var body: some View {
        Button { ui.push(.artist(ArtistRef(id: a.id, name: a.name, pic: a.pic))) } label: {
            VStack(spacing: 6) {
                AsyncCover(key: a.pic) { LetterTile(key: a.name, name: a.name, radius: 50) }
                    .frame(width: 100, height: 100).clipShape(Circle())
                Text(a.name).font(.dm(13, .semibold)).foregroundColor(T.t1).lineLimit(1)
                Text("Artista").font(.dm(11.5)).foregroundColor(T.t2)
            }
            .frame(width: 108)
        }.buttonStyle(.plain)
    }
}

struct AlbumCardDz: View {
    @EnvironmentObject var ui: UiState
    let a: DzAlbum
    var showArtist = false
    var body: some View {
        Button { ui.push(.album(Explore.rec(a))) } label: {
            VStack(alignment: .leading, spacing: 3) {
                AsyncCover(key: a.cover) { LetterTile(key: a.title, name: a.title, radius: 8) }
                    .frame(width: 132, height: 132).clipShape(RoundedRectangle(cornerRadius: 8))
                Text(a.title).font(.dm(13.5, .semibold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 6)
                Text((a.date.map { String($0.prefix(4)) + " · " } ?? "") + Explore.label(a.type) + (showArtist ? " · " + a.artist : ""))
                    .font(.dm(12)).foregroundColor(T.t2).lineLimit(1)
            }
            .frame(width: 132, alignment: .leading)
        }.buttonStyle(.plain)
    }
}

// MARK: - Perfil de artista

struct ArtistView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let ref: ArtistRef
    @State private var id = 0
    @State private var pic: String?
    @State private var fans = 0
    @State private var top: [DzSong] = []
    @State private var albums: [DzAlbum] = []
    @State private var singles: [DzAlbum] = []
    @State private var related: [DzArtist] = []
    @State private var loading = true
    @State private var starting = false

    var latest: DzAlbum? { (albums + singles).max { ($0.date ?? "") < ($1.date ?? "") } }

    var body: some View {
        ZStack(alignment: .top) {
            T.bg.ignoresSafeArea()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .bottomLeading) {
                        AsyncCover(key: pic ?? ref.pic) { Color(hex: 0x15302F) }
                            .frame(maxWidth: .infinity).frame(height: 330).clipped()
                        LinearGradient(colors: [.black.opacity(0.35), .clear, .clear, T.bg], startPoint: .top, endPoint: .bottom)
                        Text(ref.name).font(.dm(40, .bold)).foregroundColor(.white).lineLimit(2)
                            .shadow(color: .black.opacity(0.5), radius: 8).padding(.horizontal, 18).padding(.bottom, 8)
                    }
                    .frame(height: 330)
                    HStack {
                        Text(fans > 0 ? "\(Explore.fans(fans)) seguidores" : " ").font(.dm(13.5)).foregroundColor(T.t2)
                        Spacer()
                        Button { start(shuffle: true) } label: {
                            Image(systemName: "shuffle").font(.system(size: 22, weight: .semibold)).foregroundColor(T.t2).frame(width: 46, height: 46)
                        }.buttonStyle(.plain)
                        Button { start(shuffle: false) } label: {
                            Group {
                                if starting { ProgressView().tint(T.bg) } else { Image(systemName: "play.fill").font(.system(size: 24)) }
                            }
                            .foregroundColor(T.bg).frame(width: 58, height: 58).background(Circle().fill(T.mint))
                        }.buttonStyle(.plain)
                    }
                    .padding(.horizontal, 18).padding(.top, 4)
                    if loading { ProgressView().tint(T.pl).frame(maxWidth: .infinity).padding(30) }
                    if !top.isEmpty {
                        SectionTitle(title: "Populares")
                        ForEach(Array(top.enumerated()), id: \.element.id) { i, x in
                            DzSongRow(s: x, number: i + 1) { app.playStreams(Explore.items(top), start: i, label: ref.name) }
                        }
                    }
                    if let l = latest {
                        SectionTitle(title: "Novedades")
                        Button { ui.push(.album(Explore.rec(l))) } label: {
                            HStack(spacing: 14) {
                                AsyncCover(key: l.cover) { RoundedRectangle(cornerRadius: 8).fill(T.card) }
                                    .frame(width: 84, height: 84).clipShape(RoundedRectangle(cornerRadius: 8))
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("ÚLTIMO LANZAMIENTO").font(.dm(11, .bold)).kerning(1).foregroundColor(T.warmText)
                                    Text(l.title).font(.dm(16, .bold)).foregroundColor(T.t1).lineLimit(1)
                                    Text(Explore.date(l.date) + " · " + Explore.label(l.type)).font(.dm(12.5)).foregroundColor(T.t2)
                                }
                                Spacer()
                            }.padding(.horizontal, 18)
                        }.buttonStyle(.plain)
                    }
                    if !albums.isEmpty { shelf("Álbumes", albums) }
                    if !singles.isEmpty { shelf("Sencillos y EP", singles) }
                    if !related.isEmpty {
                        SectionTitle(title: "A sus fans también les gusta")
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(alignment: .top, spacing: 14) { ForEach(related) { a in ArtistBubble(a: a) } }.padding(.horizontal, 18)
                        }
                    }
                    if let mine = app.snap.artists.first(where: { Explore.match($0.name, ref.name) == 3 }) {
                        SectionTitle(title: "En tu música")
                        Button { ui.push(.coll(mine.key)) } label: {
                            HStack(spacing: 12) {
                                CollCover(c: mine, radius: 24).frame(width: 48, height: 48)
                                VStack(alignment: .leading) {
                                    Text(mine.name).font(.dm(15, .semibold)).foregroundColor(T.t1)
                                    Text(songs(mine.tracks.count)).font(.dm(12.5)).foregroundColor(T.t2)
                                }
                                Spacer()
                            }.padding(.horizontal, 18)
                        }.buttonStyle(.plain)
                    }
                }
                .padding(.bottom, 170)
            }
            .ignoresSafeArea(edges: .top)
            HStack {
                BackBar().frame(width: 50).background(Circle().fill(.black.opacity(0.35)).frame(width: 40, height: 40))
                Spacer()
            }.padding(.horizontal, 6)
        }
        .task { if loading { await load() } }
    }

    func shelf(_ title: String, _ xs: [DzAlbum]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            SectionTitle(title: title)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) { ForEach(xs) { a in AlbumCardDz(a: a) } }.padding(.horizontal, 18)
            }
        }
    }

    func load() async {
        var aid = ref.id
        if aid <= 0, let r = try? await Deezer.data("https://api.deezer.com/search/artist?limit=1&q=\(Explore.enc(ref.name))"), let f = r.first { aid = f.i("id") }
        id = aid
        guard aid > 0 else { loading = false; return }
        async let info = try? Deezer.json("https://api.deezer.com/artist/\(aid)")
        async let t = try? Deezer.data("https://api.deezer.com/artist/\(aid)/top?limit=10")
        async let al = try? Deezer.data("https://api.deezer.com/artist/\(aid)/albums?limit=60")
        async let rel = try? Deezer.data("https://api.deezer.com/artist/\(aid)/related?limit=12")
        if let i = await info { fans = i.i("nb_fan"); if ref.pic == nil { pic = i["picture_xl"] as? String } }
        top = (await t ?? []).map { Explore.song($0, artistName: ref.name) }
        let all = (await al ?? []).map { Explore.album($0, artist: ref.name, artistId: aid, artistPic: ref.pic ?? pic) }
            .sorted { ($0.date ?? "") > ($1.date ?? "") }
        albums = all.filter { $0.type == "album" || $0.type == "compile" }
        singles = all.filter { !($0.type == "album" || $0.type == "compile") }
        related = (await rel ?? []).map(Explore.artist)
        loading = false
    }

    func start(shuffle: Bool) {
        guard !starting, id > 0 else { return }
        starting = true
        Task {
            var pool = await Explore.artistPool(id: id, name: ref.name, discs: (albums + singles).sorted { ($0.date ?? "") > ($1.date ?? "") })
            if pool.isEmpty { pool = top }
            if shuffle { pool.shuffle() }
            starting = false
            guard !pool.isEmpty else { return }
            app.playStreams(Explore.items(pool), start: 0, label: ref.name)
        }
    }
}


/// Música parecida de verdad: identifica bien al artista en Deezer usando también el título
/// (así «Eclipse» o «…VEVO» no acaban en un artista cualquiera) y usa la radio de Deezer del artista,
/// que mezcla canciones de su mismo estilo.
enum Similar {
    static var ids: [String: Int] = [:]

    static func cleanArtist(_ a: String) -> String {
        var s = a.components(separatedBy: CharacterSet(charactersIn: ",&")).first ?? a
        for sep in [" x ", " X ", " feat. ", " feat ", " ft. ", " ft ", " y "] { if let r = s.range(of: sep) { s = String(s[..<r.lowerBound]) } }
        s = s.replacingOccurrences(of: "(?i)\\s*-\\s*topic$", with: "", options: .regularExpression)
        s = s.replacingOccurrences(of: "(?i)vevo$", with: "", options: .regularExpression)
        s = s.replacingOccurrences(of: "(?i)\\b(official|oficial|music|tv|channel)\\b", with: "", options: .regularExpression)
        return s.trimmingCharacters(in: .whitespaces)
    }
    static func cleanTitle(_ t: String) -> String {
        var s = t.replacingOccurrences(of: "\\(.*?\\)|\\[.*?\\]", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "(?i)\\b(official|video|audio|lyrics?|letra|videoclip|visualizer)\\b", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "(?i)\\s(feat|ft)\\.?\\s.*$", with: "", options: .regularExpression)
        return s.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }
    static func same(_ a: String, _ b: String) -> Bool {
        let x = Explore.norm(a), y = Explore.norm(b)
        return !x.isEmpty && !y.isEmpty && (x == y || x.contains(y) || y.contains(x))
    }

    static func artistId(artist: String, title: String) async -> Int {
        let a = cleanArtist(artist), t = cleanTitle(title)
        let key = Explore.norm(a) + "|" + Explore.norm(t)
        if let c = await MainActor.run(body: { ids[key] }) { return c }
        var id = 0
        if !t.isEmpty, let r = try? await Deezer.data("https://api.deezer.com/search?limit=8&q=\(Explore.enc((a + " " + t).trimmingCharacters(in: .whitespaces)))") {
            if let hit = r.first(where: { same($0.d("artist")?.s("name") ?? "", a) }) { id = hit.d("artist")?.i("id") ?? 0 }
            if id == 0, a.isEmpty { id = r.first?.d("artist")?.i("id") ?? 0 }
        }
        if id == 0, !a.isEmpty, let r = try? await Deezer.data("https://api.deezer.com/search/artist?limit=8&q=\(Explore.enc(a))") {
            let exact = r.filter { Explore.norm($0.s("name")) == Explore.norm(a) }.max { $0.i("nb_fan") < $1.i("nb_fan") }
            id = exact?.i("id") ?? (r.first.map { same($0.s("name"), a) ? $0.i("id") : 0 } ?? 0)
        }
        if id != 0 { let v = id; await MainActor.run { ids[key] = v } }
        return id
    }

    static func radio(_ id: Int, limit: Int) async -> [DzSong] {
        guard id != 0 else { return [] }
        var d = (try? await Deezer.data("https://api.deezer.com/artist/\(id)/radio?limit=\(limit)")) ?? []
        if d.isEmpty { d = (try? await Deezer.data("https://api.deezer.com/artist/\(id)/top?limit=\(min(limit, 20))")) ?? [] }
        return d.map { Explore.song($0) }
    }
}

/// Canciones parecidas para la radio: de la radio de Deezer del artista que buscaste (mismo estilo)
enum Radio {
    @MainActor static var pool: [DzSong] = []

    @MainActor static func reset() { pool = []; ytMode = false }

    /// Para seguir después de una lista: radio de Deezer de los artistas que más salen en ella (y alguno al azar)
    @MainActor static func seed(_ seeds: [(String, String)]) async {
        var count: [String: Int] = [:], sample: [String: (String, String)] = [:]
        for (a, s) in seeds {
            let k = Explore.norm(Similar.cleanArtist(a))
            guard k.count >= 2 else { continue }
            count[k, default: 0] += 1
            if sample[k] == nil { sample[k] = (a, s) }
        }
        let keys = count.sorted { $0.value > $1.value }.map(\.key)
        var pick = Array(keys.prefix(4))
        pick += Array(keys.dropFirst(4)).shuffled().prefix(2)
        var out: [DzSong] = []
        for k in pick {
            guard let v = sample[k] else { continue }
            out += await Similar.radio(Similar.artistId(artist: v.0, title: v.1), limit: 25)
        }
        pool = out.shuffled()
    }

    @MainActor static var ytMode = false

    @MainActor static func similar(artist: String, title: String, seen: Set<String>, vid: String? = nil) async -> DzSong? {
        if pool.isEmpty && !ytMode { pool = await Similar.radio(Similar.artistId(artist: artist, title: title), limit: 50) }
        if pool.isEmpty && !ytMode { pool = await Similar.radio(Similar.artistId(artist: "", title: title), limit: 50) }   // solo por el título
        // no es una canción de Deezer (chirigotas, directos, podcasts…): lo que YouTube pondría después
        if pool.isEmpty { ytMode = true; pool = await yt(vid: vid, artist: artist, title: title) }
        if let s = pick(title: title, seen: seen) { return s }
        // agotada: seguimos desde la que suena
        pool = ytMode ? [] : await Similar.radio(Similar.artistId(artist: artist, title: title), limit: 50)
        if pool.isEmpty { pool = await yt(vid: vid, artist: artist, title: title) }
        if let s = pick(title: title, seen: seen) { return s }
        pool = await yt(vid: nil, artist: artist, title: "")   // último recurso: lo relacionado con el artista
        return pick(title: title, seen: seen)
    }

    /// Parecidas sacadas de YouTube: sus vídeos relacionados y, si no, una búsqueda del mismo estilo.
    static func yt(vid: String?, artist: String, title: String) async -> [DzSong] {
        var vs: [YtFind.Video] = []
        if let v = vid, !v.isEmpty { vs += await YtFind.related(v) }
        if vs.count < 6 {
            let q = (Similar.cleanArtist(artist) + " " + Similar.cleanTitle(title)).split(separator: " ").prefix(6).joined(separator: " ")
            if !q.isEmpty { vs += await YtFind.webSearch(q) }
        }
        var ids = Set<String>(); if let v = vid { ids.insert(v) }
        var out: [DzSong] = []
        for v in vs where ids.insert(v.id).inserted {
            var s = DzSong(title: Engine.song(v.title), artist: Engine.titleArtist(v.title) ?? v.channel.replacingOccurrences(of: " - Topic", with: ""), cover: v.thumb)
            s.video = v.id
            let p = v.length.split(separator: ":").compactMap { Int($0) }
            s.secs = p.reduce(0) { $0 * 60 + $1 }
            out.append(s)
        }
        return out
    }

    @MainActor static func pick(title: String, seen: Set<String>) -> DzSong? {
        let ok = pool.filter { !seen.contains(Explore.norm($0.title)) && Explore.norm($0.title) != Explore.norm(title) }
        guard let s = ok.prefix(12).randomElement() else { return nil }
        pool.removeAll { $0.title == s.title && $0.artist == s.artist }
        return s
    }
}
