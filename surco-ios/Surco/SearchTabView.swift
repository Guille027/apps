import SwiftUI

/// Fuente de canciones de Deezer que se abre como una lista (playlist editorial o lo más escuchado de un género).
struct DeezerSrc: Hashable {
    let title: String
    let cover: String?
    let url: String
}

/// Pestaña «Buscar», al estilo de Spotify: barra de búsqueda, listas del momento y géneros para explorar.
struct SearchTabView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @State private var playlists: [DeezerSrc] = []
    @State private var genres: [(DeezerSrc, Color)] = []
    @State private var loaded = false

    static let palette: [Color] = [Color(hex: 0x006450), Color(hex: 0x2D46B9), Color(hex: 0x8C1932), Color(hex: 0x1E77E8),
                                   Color(hex: 0x503750), Color(hex: 0x0D7354), Color(hex: 0xBA5D07), Color(hex: 0x8D67AB),
                                   Color(hex: 0xE13300), Color(hex: 0x477D95), Color(hex: 0x148A08), Color(hex: 0xAF2896)]

    var body: some View {
        ZStack {
            T.bg.ignoresSafeArea()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Buscar").font(.dm(28, .bold)).foregroundColor(T.t1).padding(.horizontal, 18).padding(.top, 12)
                    Button { ui.push(.online) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "magnifyingglass").font(.system(size: 21, weight: .semibold))
                            Text("Artistas, canciones o álbumes").font(.dm(17, .medium))
                            Spacer()
                        }
                        .foregroundColor(Color(hex: 0x121212))
                        .padding(.horizontal, 16).frame(height: 52)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.white))
                    }
                    .buttonStyle(.plain).padding(.horizontal, 18).padding(.top, 14)

                    if !playlists.isEmpty {
                        Text("Para empezar").font(.dm(18, .bold)).foregroundColor(T.t1).padding(.horizontal, 18).padding(.top, 22)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 14) {
                                ForEach(playlists, id: \.url) { p in
                                    Button { ui.push(.deezer(p)) } label: { tall(p) }.buttonStyle(.plain)
                                }
                            }
                            .padding(.horizontal, 18)
                        }
                        .padding(.top, 10)
                    }

                    Text("Explorar todo").font(.dm(18, .bold)).foregroundColor(T.t1).padding(.horizontal, 18).padding(.top, 24)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 14) {
                        tile(DeezerSrc(title: "Importar de Spotify", cover: nil, url: ""), Color(hex: 0x1DB954), icon: "square.and.arrow.down")
                        ForEach(genres, id: \.0.url) { g in tile(g.0, g.1, icon: nil) }
                    }
                    .padding(.horizontal, 18).padding(.top, 12)
                    if !loaded { ProgressView().tint(T.pl).frame(maxWidth: .infinity).padding(30) }
                    // lo que antes era la pestaña Descubrir
                    DiscoverView(embedded: true).padding(.top, 10)
                }
                .padding(.bottom, 170)
            }
            .refreshable { await load() }
        }
        .task { if !loaded { await load() } }
    }

    /// Tarjeta alta con imagen (listas del momento)
    func tall(_ p: DeezerSrc) -> some View {
        ZStack(alignment: .bottomLeading) {
            AsyncCover(key: p.cover) { Rectangle().fill(T.card) }
                .frame(width: 150, height: 220).clipped()
            LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom)
            Text("#" + p.title.lowercased()).font(.dm(15, .bold)).foregroundColor(.white).lineLimit(2)
                .multilineTextAlignment(.leading).padding(12)
        }
        .frame(width: 150, height: 220)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    /// Tarjeta de color con la portada inclinada en la esquina (géneros)
    func tile(_ g: DeezerSrc, _ color: Color, icon: String?) -> some View {
        Button {
            if g.url.isEmpty { ui.push(.spotify("")) } else { ui.push(.deezer(g)) }
        } label: {
            ZStack(alignment: .topLeading) {
                color
                Group {
                    if let i = icon {
                        Image(systemName: i).font(.system(size: 34, weight: .bold)).foregroundColor(.white.opacity(0.9))
                            .frame(width: 70, height: 70).background(RoundedRectangle(cornerRadius: 6).fill(.black.opacity(0.2)))
                    } else {
                        AsyncCover(key: g.cover) { Rectangle().fill(.black.opacity(0.2)) }
                            .frame(width: 70, height: 70).clipShape(RoundedRectangle(cornerRadius: 4))
                    }
                }
                .rotationEffect(.degrees(25))
                .shadow(color: .black.opacity(0.35), radius: 6, x: 2, y: 4)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                .offset(x: 16, y: 6)
                Text(g.title).font(.dm(17, .bold)).foregroundColor(.white).lineLimit(2)
                    .multilineTextAlignment(.leading).padding(12).frame(maxWidth: 130, alignment: .leading)
            }
            .frame(height: 100)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }.buttonStyle(.plain)
    }

    func load() async {
        if let ps = try? await Deezer.data("https://api.deezer.com/chart/0/playlists?limit=12") {
            playlists = ps.map { DeezerSrc(title: $0.s("title"), cover: $0.s("picture_xl"), url: "https://api.deezer.com/playlist/\($0.i("id"))/tracks?limit=100") }
        }
        if let gs = try? await Deezer.data("https://api.deezer.com/genre") {
            var out: [(DeezerSrc, Color)] = []
            for (i, g) in gs.enumerated() {
                let id = g.i("id")
                let name = id == 0 ? "Lo más escuchado" : g.s("name")
                out.append((DeezerSrc(title: name, cover: g.s("picture_medium"), url: "https://api.deezer.com/chart/\(id)/tracks?limit=50"),
                            Self.palette[i % Self.palette.count]))
            }
            genres = out
        }
        loaded = true
    }
}

/// Canciones de una lista de Deezer: se escuchan al momento y se pueden guardar como lista tuya.
struct DeezerListView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var player = Player.shared
    let src: DeezerSrc
    @State private var songsList: [(title: String, artist: String, cover: String?, secs: Double)] = []
    @State private var loading = true

    var body: some View {
        ZStack {
            T.bg.ignoresSafeArea()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .top) {
                        LinearGradient(colors: [T.pl.opacity(0.45), T.bg], startPoint: .top, endPoint: .bottom).padding(.top, -120)
                        VStack(alignment: .leading, spacing: 0) {
                            BackBar()
                            AsyncCover(key: src.cover) { LetterTile(key: src.title, name: src.title, radius: 10) }
                                .frame(width: 210, height: 210).clipShape(RoundedRectangle(cornerRadius: 10))
                                .shadow(color: .black.opacity(0.45), radius: 16, y: 8)
                                .frame(maxWidth: .infinity)
                            Text(src.title).font(.dm(26, .bold)).foregroundColor(T.t1).lineLimit(2).padding(.horizontal, 20).padding(.top, 14)
                            Text(loading ? "Cargando…" : songs(songsList.count) + " · de Deezer").font(.dm(13)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 6)
                            HStack(spacing: 6) {
                                Button(action: save) {
                                    Image(systemName: app.nube ? "plus.circle" : "arrow.down.circle").font(.system(size: 26)).foregroundColor(T.t1).frame(width: 42, height: 42)
                                }.buttonStyle(.plain)
                                Text(app.nube ? "Guardar lista" : "Descargar lista").font(.dm(13.5, .semibold)).foregroundColor(T.t2)
                                Spacer()
                                Button { play(Int.random(in: 0..<max(1, songsList.count)), shuffle: true) } label: {
                                    Image(systemName: "shuffle").font(.system(size: 22, weight: .semibold)).foregroundColor(T.t2).frame(width: 46, height: 46)
                                }.buttonStyle(.plain)
                                Button { play(0, shuffle: false) } label: {
                                    Image(systemName: "play.fill").font(.system(size: 24)).foregroundColor(T.bg).frame(width: 58, height: 58)
                                        .background(Circle().fill(T.mint))
                                }.buttonStyle(.plain)
                            }
                            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 8)
                            .disabled(songsList.isEmpty)
                        }
                    }
                    if loading { ProgressView().tint(T.pl).frame(maxWidth: .infinity).padding(30) }
                    ForEach(Array(songsList.enumerated()), id: \.offset) { i, s in
                        Button { play(i, shuffle: false) } label: {
                            HStack(spacing: 12) {
                                AsyncCover(key: s.cover) { RoundedRectangle(cornerRadius: 6).fill(T.card) }
                                    .frame(width: 48, height: 48).clipShape(RoundedRectangle(cornerRadius: 6))
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(s.title).font(.dm(15, .semibold)).foregroundColor(player.current?.title.hasSuffix(s.title) == true ? T.pl : T.t1).lineLimit(1)
                                    HStack(spacing: 4) {
                                        Image(systemName: "icloud").font(.system(size: 11, weight: .semibold)).foregroundColor(T.pl)
                                        Text(s.artist).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                                    }
                                }
                                Spacer(minLength: 4)
                                if s.secs > 0 { Text(fmtDur(s.secs)).font(.dm(12.5)).foregroundColor(T.t3) }
                            }
                            .padding(.horizontal, 16).padding(.vertical, 6).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
                .padding(.bottom, 170)
            }
        }
        .task { await load() }
    }

    func load() async {
        guard songsList.isEmpty else { return }
        let d = (try? await Deezer.data(src.url)) ?? []
        songsList = d.compactMap { t in
            let title = t.s("title")
            guard !title.isEmpty else { return nil }
            return (title: title, artist: t.d("artist")?.s("name") ?? "", cover: t.d("album")?.s("cover_medium"), secs: Double(t.i("duration")))
        }
        loading = false
        // las primeras, preparadas para sonar al tocarlas
        for s in songsList.prefix(3) { Streamer.warm(vid: nil, query: "\(s.artist)|\(s.title)") }
    }

    func play(_ i: Int, shuffle: Bool) {
        guard !songsList.isEmpty else { return }
        let items = songsList.map { app.streamItem(title: $0.title, artist: $0.artist, cover: $0.cover, list: nil) }
        Player.shared.play(items, start: i, label: src.title, source: nil, shuffle: shuffle)
    }

    func save() {
        guard !songsList.isEmpty else { return }
        let list = Library.shared.createList(src.title)
        if let c = src.cover {
            Task { if let img = await ImageCache.shared.load(c) { Library.shared.setCover(list, image: img); app.reload() } }
        }
        app.saveSongs(songsList, list: list)
        app.toast(app.nube ? "Lista «\(list)» guardada" : "Descargando \(songs(songsList.count)) en «\(list)»")
        if app.nube { ui.push(.coll(list)) }
    }
}
