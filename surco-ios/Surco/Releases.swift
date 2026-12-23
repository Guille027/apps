import SwiftUI

/// «Novedades del viernes» (como el Radar de novedades de Spotify): cada viernes,
/// canciones recién salidas de los artistas que más escuchas (y, si hacen falta, de parecidos).
@MainActor
final class Releases: ObservableObject {
    static let shared = Releases()
    @Published var songs: [DzSong] = []
    @Published var week: String?
    @Published var loading = false
    private let key = "surco_novedades"
    static let limit = 30

    struct Saved: Codable { var w: String; var s: [S] }
    struct S: Codable { var t: String; var a: String; var c: String?; var al: String; var ai: Int; var d: Int }

    init() {
        if let d = UserDefaults.standard.data(forKey: key), let v = try? JSONDecoder().decode(Saved.self, from: d) {
            week = v.w
            songs = v.s.map { var x = DzSong(title: $0.t, artist: $0.a, cover: $0.c); x.album = $0.al; x.artistId = $0.ai; x.secs = $0.d; return x }
        }
    }

    static var fmt: DateFormatter { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX"); return f }

    /// El último viernes: la lista cambia ese día.
    static func friday(_ now: Date = Date()) -> String {
        let cal = Calendar(identifier: .gregorian)
        let wd = cal.component(.weekday, from: now)   // 1 domingo … 6 viernes
        let back = (wd - 6 + 7) % 7
        return fmt.string(from: cal.date(byAdding: .day, value: -back, to: now) ?? now)
    }

    var label: String {
        guard let d = Releases.fmt.date(from: week ?? Releases.friday()) else { return "Esta semana" }
        let f = DateFormatter(); f.locale = Locale(identifier: "es_ES"); f.dateFormat = "d 'de' MMMM"
        return "Viernes " + f.string(from: d)
    }

    var stale: Bool { week != Releases.friday() || songs.isEmpty }

    /// Tus artistas, ordenados por lo que los escuchas.
    static func topArtists(_ snap: Snap) -> [String] {
        var score: [String: (String, Int)] = [:]
        for ar in snap.artists {
            let k = Explore.norm(ar.name)
            if k.isEmpty { continue }
            let sc = ar.tracks.reduce(0) { $0 + 1 + ($1.st?.plays ?? 0) * 3 }
            score[k] = (ar.name, (score[k]?.1 ?? 0) + sc)
        }
        return score.values.sorted { $0.1 > $1.1 }.map { $0.0 }
    }

    func refresh(_ snap: Snap) {
        guard stale, !loading else { return }
        let arts = Releases.topArtists(snap)
        guard !arts.isEmpty else { return }
        loading = true
        Task {
            let out = await Releases.build(arts)
            loading = false
            if !out.isEmpty {
                songs = out; week = Releases.friday()
                let v = Saved(w: week!, s: out.map { S(t: $0.title, a: $0.artist, c: $0.cover, al: $0.album, ai: $0.artistId, d: $0.secs) })
                if let d = try? JSONEncoder().encode(v) { UserDefaults.standard.set(d, forKey: key) }
            }
        }
    }

    static func build(_ arts: [String]) async -> [DzSong] {
        let since: String = {
            let f = fmt.date(from: friday()) ?? Date()
            return fmt.string(from: Calendar(identifier: .gregorian).date(byAdding: .day, value: -27, to: f) ?? f)
        }()
        var albums: [(String, [String: Any], String, Int)] = []
        var seenAlb = Set<Int>(), seenArt = Set<Int>()
        var main: [Int] = []
        func collect(_ id: Int, _ name: String) async {
            guard let al = try? await Deezer.data("https://api.deezer.com/artist/\(id)/albums?limit=100") else { return }
            for a in al {
                let d = a.s("release_date")
                if d < since || a.s("record_type") == "compile" || !seenAlb.insert(a.i("id")).inserted { continue }
                albums.append((d, a, name, id))
            }
        }
        var checked = 0
        for a in arts {
            if checked >= 25 { break }
            let id = await Similar.artistId(artist: a, title: "")
            if id <= 0 || !seenArt.insert(id).inserted { continue }
            checked += 1
            if main.count < 6 { main.append(id) }
            await collect(id, a)
        }
        if albums.count < 6 {   // pocas novedades: artistas parecidos a los tuyos
            for id in main {
                let rel = (try? await Deezer.data("https://api.deezer.com/artist/\(id)/related?limit=6")) ?? []
                for r in rel.prefix(5) where seenArt.insert(r.i("id")).inserted { await collect(r.i("id"), r.s("name")) }
                if albums.count >= 12 { break }
            }
        }
        albums.sort { $0.0 > $1.0 }
        var out: [DzSong] = []
        var seen = Set<String>()
        for (_, a, name, aid) in albums {
            if out.count >= limit { break }
            guard var tr = try? await Deezer.data("https://api.deezer.com/album/\(a.i("id"))/tracks?limit=50") else { continue }
            let single = ["single", "ep"].contains(a.s("record_type"))
            if !single { tr.sort { $0.i("rank") > $1.i("rank") } }   // de un álbum, sus más escuchadas
            var take = 3
            for t in tr where take > 0 && out.count < limit {
                let ar = t.d("artist")
                var s = DzSong(title: t.s("title_short").isEmpty ? t.s("title") : t.s("title_short"),
                               artist: ar?.s("name") ?? name, cover: a.s("cover_xl").isEmpty ? a.s("cover_big") : a.s("cover_xl"))
                s.artistId = ar?.i("id") ?? aid; s.secs = t.i("duration"); s.album = a.s("title")
                if !seen.insert(Explore.norm(s.artist) + "|" + Explore.norm(Similar.cleanTitle(s.title))).inserted { continue }
                out.append(s); take -= 1
            }
        }
        return out
    }
}

/// Tarjeta de Inicio.
struct ReleasesCard: View {
    @EnvironmentObject var ui: UiState
    @ObservedObject var r = Releases.shared
    var body: some View {
        if r.songs.isEmpty { Color.clear.frame(height: 0) } else {
            SectionTitle(title: "Novedades del viernes", action: "Ver todo") { ui.push(.releases) }
            Button { ui.push(.releases) } label: {
                HStack(spacing: 14) {
                    ZStack(alignment: .leading) {
                        ForEach(Array(r.songs.prefix(3).enumerated()).reversed(), id: \.offset) { i, s in
                            AsyncCover(key: s.cover) { RoundedRectangle(cornerRadius: 8).fill(T.card) }
                                .frame(width: 76, height: 76).clipShape(RoundedRectangle(cornerRadius: 8))
                                .shadow(color: .black.opacity(0.35), radius: 4, y: 2)
                                .rotationEffect(.degrees(i == 0 ? 0 : i == 1 ? -4 : 5))
                                .offset(x: CGFloat(i * 14))
                        }
                    }.frame(width: 104, height: 80, alignment: .leading)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Novedades").font(.dm(18, .bold)).foregroundColor(T.t1)
                        Text(r.label + " · " + Array(NSOrderedSet(array: r.songs.map { $0.artist })).prefix(3).map { "\($0)" }.joined(separator: ", "))
                            .font(.dm(12.5)).foregroundColor(T.t2).lineLimit(2).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                }
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 14).fill(LinearGradient(colors: [Color(hex: 0x3A2A6B), Color(hex: 0x16443F)], startPoint: .topLeading, endPoint: .bottomTrailing)))
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 18)
        }
    }
}

/// Página de la lista: suena al tocar; + para guardar en una lista.
struct ReleasesView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var r = Releases.shared

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView(showsIndicators: false) {
                LazyVStack(alignment: .leading, spacing: 0) {
                    BackBar()
                    Text("Novedades del viernes").font(.dm(28, .bold)).foregroundColor(T.t1).padding(.horizontal, 20).padding(.top, 6)
                    Text(r.label + " · Canciones nuevas de los artistas que más escuchas. Cambia cada viernes.")
                        .font(.dm(13)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 6)
                    HStack {
                        Button { saveAll() } label: {
                            Label("Guardar todas en una lista", systemImage: "text.badge.plus").font(.dm(13.5, .semibold)).foregroundColor(T.t1)
                                .padding(.horizontal, 14).padding(.vertical, 9).background(Capsule().fill(Color.white.opacity(0.12)))
                        }.buttonStyle(.plain)
                        Spacer()
                        Button { app.playStreams(Explore.items(r.songs), start: 0, label: "Novedades del viernes") } label: {
                            Image(systemName: "play.fill").font(.system(size: 24)).foregroundColor(T.bg).frame(width: 58, height: 58).background(Circle().fill(T.mint))
                        }.buttonStyle(.plain)
                    }
                    .padding(.horizontal, 18).padding(.top, 12).padding(.bottom, 6).disabled(r.songs.isEmpty)
                    if r.songs.isEmpty {
                        Text(r.loading ? "Preparando las novedades…" : "Aún no hay novedades: escucha algo de tus artistas y vuelve más tarde.")
                            .font(.dm(14)).foregroundColor(T.t2).padding(20)
                    }
                    ForEach(Array(r.songs.enumerated()), id: \.element.id) { i, s in
                        DzSongRow(s: s, sub: s.artist + " · " + s.album) { app.playStreams(Explore.items(r.songs), start: i, label: "Novedades del viernes") }
                    }
                }
                .padding(.bottom, 170)
            }
        }
        .onAppear { r.refresh(app.snap) }
    }

    func saveAll() {
        let all = app.snap.lists.filter { !$0.special }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        func put(_ key: String, _ name: String) {
            for s in r.songs { _ = Library.shared.addCloud(title: "\(s.artist) - \(s.title)", cover: s.cover, videoId: nil, list: key, secs: Double(s.secs)) }
            app.reload(); app.toast("\(songs(r.songs.count)) guardadas en «\(name)»")
        }
        var items = all.map { c in ActionItem(title: c.name) { put(c.key, c.name) } }
        items.insert(ActionItem(title: "Nueva lista…") {
            ui.prompt("Nueva lista", placeholder: "Nombre") { n in if !n.isEmpty { put(Library.shared.createList(n), n) } }
        }, at: 0)
        ui.actions("Guardar las novedades en…", items)
    }
}
