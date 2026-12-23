import SwiftUI

struct DiscoverView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @State private var like = ""

    var embedded = false

    var body: some View {
        if embedded { content } else {
            ZStack {
                GlowBg()
                ScrollView(showsIndicators: false) { content.padding(.bottom, 170) }
            }
        }
    }

    var content: some View {
                VStack(alignment: .leading, spacing: 0) {
                    Text("DESCUBRIR").font(.dm(11.5, .bold)).kerning(1.6).foregroundColor(T.warmText).padding(.horizontal, 20).padding(.top, 18)
                    Text("Algo nuevo para ti").font(.dm(28, .bold)).foregroundColor(T.t1).padding(.horizontal, 20).padding(.top, 6)
                    // Quiero algo como…
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 8) {
                            Image(systemName: "sparkles").foregroundColor(T.warm)
                            Text("Quiero algo como…").font(.dm(16, .bold)).foregroundColor(T.t1)
                        }
                        HStack {
                            TextField("", text: $like, prompt: Text("The Smiths, Radiohead…").foregroundColor(T.t3))
                                .font(.dm(16)).foregroundColor(T.t1).submitLabel(.search)
                                .onSubmit { go() }
                            Button(action: go) {
                                Image(systemName: "arrow.right").font(.system(size: 16, weight: .bold)).foregroundColor(T.bg)
                                    .frame(width: 40, height: 40).background(Circle().fill(T.mint))
                            }.buttonStyle(.plain)
                        }
                        .padding(.leading, 16).padding(.trailing, 6).frame(height: 52)
                        .background(Capsule().fill(Color.white.opacity(0.09)))
                        Text("Escribe uno o varios artistas y te busco parecidos, con un disco para empezar.").font(.dm(12.5)).foregroundColor(T.t2)
                    }
                    .padding(16).cardBg(20).padding(.horizontal, 18).padding(.top, 18)

                    Button { ui.push(.albumSearch("")) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "magnifyingglass").foregroundColor(T.pl)
                            Text("Busca cualquier álbum o artista").font(.dm(16)).foregroundColor(T.t2)
                            Spacer()
                        }
                        .padding(.horizontal, 18).frame(height: 52)
                        .overlay(Capsule().stroke(T.stroke, lineWidth: 1.2))
                    }.buttonStyle(.plain).padding(.horizontal, 18).padding(.top, 14)

                    if let r = app.discover {
                        if !r.genres.isEmpty {
                            SectionTitle(title: "Tus géneros")
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(r.genres.indices, id: \.self) { i in
                                        Text("\(r.genres[i]) · \(r.genrePct.indices.contains(i) ? r.genrePct[i] : 0) %")
                                            .font(.dm(13.5, .semibold)).foregroundColor(T.t1)
                                            .padding(.horizontal, 14).frame(height: 34)
                                            .background(Capsule().fill(T.pair(for: r.genres[i]).0.opacity(0.35)))
                                    }
                                }.padding(.horizontal, 18)
                            }
                        }
                        ForEach(Discover.byGenre(r), id: \.0) { g in
                            SectionTitle(title: g.0 == "Otros" ? "Más para ti" : g.0)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(alignment: .top, spacing: 14) {
                                    ForEach(g.1, id: \.uid) { e in
                                        Button { ui.push(.album(e)) } label: { RecCard(r: e, size: 140) }.buttonStyle(.plain)
                                            .contextMenu {
                                                Button("Ver más artistas como \(e.name)") { ui.push(.like(e.name)) }
                                            }
                                    }
                                }.padding(.horizontal, 18)
                            }
                        }
                        if let err = r.error { Text(err).font(.dm(13)).foregroundColor(T.t3).padding(20) }
                    }
                    if app.discoverLoading {
                        HStack { ProgressView().tint(T.pl); Text("Buscando recomendaciones…").font(.dm(14)).foregroundColor(T.t2) }.padding(20)
                    } else if app.discover == nil || app.discover?.items.isEmpty == true {
                        EmptyCard(title: "Recomendaciones",
                                  text: app.snap.artists.isEmpty ? "Cuando tengas música con «Artista - Canción» en el nombre, aquí te recomiendo artistas y álbumes parecidos." : "Necesito internet para buscar artistas parecidos a los tuyos.",
                                  button: "Reintentar") { app.refreshDiscover(force: true) }
                            .padding(18)
                    } else {
                        Button { app.refreshDiscover(force: true) } label: {
                            Label("Actualizar recomendaciones", systemImage: "arrow.clockwise").font(.dm(14, .semibold)).foregroundColor(T.pl)
                        }.padding(20)
                    }
                }
    }

    func go() {
        let q = like.trimmingCharacters(in: .whitespaces)
        guard q.count >= 2 else { return }
        ui.push(.like(q))
    }
}

/// «Quiero algo como…»
struct LikeView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let initial: String
    @State private var res: Discover.Like?
    @State private var loading = true
    @State private var error: String?

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    BackBar(title: "Algo como \(initial)")
                    if loading {
                        HStack { ProgressView().tint(T.pl); Text("Buscando…").font(.dm(14)).foregroundColor(T.t2) }.padding(20)
                    } else if let e = error {
                        Text(e).font(.dm(14)).foregroundColor(T.t2).padding(20)
                    } else if let r = res {
                        if r.seeds.isEmpty { Text("No encontré a ese artista.").font(.dm(14)).foregroundColor(T.t2).padding(20) }
                        if !r.albums.isEmpty {
                            SectionTitle(title: "Discos para empezar")
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(alignment: .top, spacing: 14) {
                                    ForEach(r.albums, id: \.uid) { e in Button { ui.push(.album(e)) } label: { RecCard(r: e, size: 140) }.buttonStyle(.plain) }
                                }.padding(.horizontal, 18)
                            }
                        }
                        if !r.artists.isEmpty {
                            SectionTitle(title: "Artistas parecidos")
                            ForEach(r.artists, id: \.uid) { e in
                                HStack(spacing: 14) {
                                    AsyncCover(key: e.pic) { LetterTile(key: e.name, name: e.name, radius: 30) }
                                        .frame(width: 56, height: 56).clipShape(Circle())
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(e.name).font(.dm(16, .semibold)).foregroundColor(T.t1)
                                        Text(e.info ?? ("Como " + (e.because ?? ""))).font(.dm(12.5)).foregroundColor(e.info != nil ? T.warmText : T.t2)
                                    }
                                    Spacer()
                                    Button { ui.push(.albumSearch(e.name)) } label: { Pill(text: "Discos", fill: T.card, fg: T.t1) }.buttonStyle(.plain)
                                }
                                .padding(.horizontal, 18).padding(.vertical, 6)
                            }
                        }
                    }
                }
                .padding(.bottom, 170)
            }
        }
        .task {
            if res != nil { return }
            do { res = try await Discover.like(initial, mine: app.myArtistKeys) }
            catch { self.error = "Sin conexión. Prueba otra vez en un momento." }
            loading = false
        }
    }
}

/// Buscador de álbumes (Deezer)
struct AlbumSearchView: View {
    @EnvironmentObject var ui: UiState
    let initial: String
    @State private var q = ""
    @State private var res: [Discover.Rec] = []
    @State private var loading = false
    @State private var msg: String?
    @FocusState private var focus: Bool

    var body: some View {
        ZStack {
            GlowBg()
            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    BackBar()
                        .frame(width: 50)
                    HStack {
                        Image(systemName: "magnifyingglass").foregroundColor(T.t2)
                        TextField("", text: $q, prompt: Text("Álbum o artista").foregroundColor(T.t3))
                            .font(.dm(16)).foregroundColor(T.t1).focused($focus).submitLabel(.search)
                            .onSubmit { run() }
                            .autocorrectionDisabled()
                    }
                    .padding(.horizontal, 14).frame(height: 46)
                    .background(Capsule().fill(Color.white.opacity(0.09)))
                }
                .padding(.trailing, 16).padding(.top, 4)
                ScrollView {
                    if loading { ProgressView().tint(T.pl).padding(30) }
                    if let m = msg { Text(m).font(.dm(14)).foregroundColor(T.t2).padding(20) }
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], alignment: .leading, spacing: 18) {
                        ForEach(res, id: \.uid) { e in
                            Button { ui.push(.album(e)) } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    AsyncCover(key: e.cover) { LetterTile(key: e.name, name: e.album ?? e.name) }
                                        .aspectRatio(1, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 10))
                                    Text(e.album ?? "").font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 4)
                                    Text(e.name).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                                    Text(e.info ?? "").font(.dm(11.5)).foregroundColor(T.t3).lineLimit(1)
                                }
                            }.buttonStyle(.plain)
                        }
                    }
                    .padding(18)
                    .padding(.bottom, 170)
                }
            }
        }
        .onAppear {
            if q.isEmpty && !initial.isEmpty { q = initial; run() }
            if initial.isEmpty { focus = true }
        }
    }

    func run() {
        let s = q.trimmingCharacters(in: .whitespaces)
        guard s.count >= 2 else { return }
        loading = true; msg = nil; focus = false
        Task {
            do { res = try await Discover.searchAlbums(s); if res.isEmpty { msg = "No encontré nada con «\(s)»." } }
            catch { msg = "Sin conexión." }
            loading = false
        }
    }
}

/// Un álbum de Deezer: ver canciones y descargarlo entero desde YouTube.
struct AlbumDownloadView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @State var rec: Discover.Rec
    @State private var tracks: [Discover.Song] = []
    @State private var loading = true
    @State private var error: String?
    @State private var selected: Set<UUID> = []

    var body: some View {
        ZStack {
            T.bg.ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .top) {
                        LinearGradient(colors: [T.pair(for: rec.name).0.opacity(0.7), T.bg], startPoint: .top, endPoint: .bottom)
                        VStack(alignment: .leading, spacing: 0) {
                            BackBar()
                            ZStack(alignment: .leading) {
                                Vinyl(label: T.pair(for: rec.name).1).frame(width: 196, height: 196).offset(x: 80)
                                AsyncCover(key: rec.cover ?? rec.pic) { LetterTile(key: rec.name, name: rec.album ?? rec.name) }
                                    .frame(width: 210, height: 210).clipShape(RoundedRectangle(cornerRadius: 10))
                                    .shadow(color: .black.opacity(0.4), radius: 14, y: 8)
                            }
                            .frame(width: 280, height: 220, alignment: .leading).frame(maxWidth: .infinity).offset(x: 30)
                            Text(rec.album ?? rec.name).font(.dm(25, .bold)).foregroundColor(T.t1).padding(.horizontal, 20).padding(.top, 10)
                            Text(rec.name + (rec.genre.map { " · " + $0 } ?? "")).font(.dm(14)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 4)
                            if let b = rec.because { Text("Porque escuchas \(b)").font(.dm(12.5)).foregroundColor(T.t3).padding(.horizontal, 20).padding(.top, 3) }
                            let partial = !(selected.count == tracks.count || selected.isEmpty)
                            Button { download(cloud: app.nube) } label: {
                                HStack(spacing: 8) {
                                    Image(systemName: app.nube ? "plus.circle.fill" : "arrow.down.circle.fill")
                                    Text(app.nube ? (partial ? "Guardar \(songs(selected.count))" : "Guardar el álbum")
                                                  : (partial ? "Descargar \(songs(selected.count))" : "Descargar el álbum")).font(.dm(15, .bold))
                                }
                                .foregroundColor(T.bg).frame(maxWidth: .infinity).frame(height: 50)
                                .background(Capsule().fill(T.mint))
                            }
                            .buttonStyle(.plain).disabled(tracks.isEmpty)
                            .padding(.horizontal, 18).padding(.top, 16)
                            HStack(spacing: 18) {
                                Button { playFrom(0) } label: { Label("Escuchar ya", systemImage: "play.fill") }
                                Button { addToList(tracks.filter { selected.isEmpty || selected.contains($0.id) }) } label: { Label("A una lista", systemImage: "text.badge.plus") }
                                if app.nube { Button { download(cloud: false) } label: { Label("Descargarlo", systemImage: "arrow.down.circle") } }
                            }
                            .font(.dm(14, .semibold)).foregroundColor(T.pl)
                            .padding(.horizontal, 20).padding(.top, 12)
                            .disabled(tracks.isEmpty)
                            Text(app.nube ? "Con + añades solo esa canción a una de tus listas (sin guardar el álbum). Se guarda como álbum sin ocupar espacio: suena desde internet. Toca una canción para oírla ya." : "Busco cada canción en YouTube y se guardan como álbum con su portada. Toca una canción para oírla ya (se va bajando mientras suena).").font(.dm(12)).foregroundColor(T.t3).padding(.horizontal, 20).padding(.top, 8)
                        }
                    }
                    if loading { ProgressView().tint(T.pl).padding(30).frame(maxWidth: .infinity) }
                    if let e = error { Text(e).font(.dm(14)).foregroundColor(T.t2).padding(20) }
                    ForEach(Array(tracks.enumerated()), id: \.element.id) { i, s in
                        Button { playFrom(i) } label: {
                            HStack(spacing: 12) {
                                Text("\(i + 1)").font(.dm(13.5)).foregroundColor(T.t2).frame(width: 24)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(s.title).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                                    Text(s.artist).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                                }
                                Spacer()
                                Text(fmtDur(Double(s.secs))).font(.dm(12.5)).foregroundColor(T.t3)
                                Button { addToList([s]) } label: {
                                    Image(systemName: "plus.circle").font(.system(size: 21)).foregroundColor(T.pl).frame(width: 36, height: 36)
                                }.buttonStyle(.plain)
                                Button {
                                    if selected.contains(s.id) { selected.remove(s.id) } else { selected.insert(s.id) }
                                } label: {
                                    Image(systemName: selected.contains(s.id) ? "checkmark.circle.fill" : "circle").font(.system(size: 20))
                                        .foregroundColor(selected.contains(s.id) ? T.p : T.t3).frame(width: 36, height: 36)
                                }.buttonStyle(.plain)
                            }
                            .padding(.horizontal, 16).padding(.vertical, 8).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
                .padding(.bottom, 170)
            }
        }
        .task {
            if !tracks.isEmpty { return }
            var r = rec
            do { tracks = try await Discover.tracks(&r); rec = r; selected = Set(tracks.map { $0.id }) }
            catch { self.error = "No se pudo cargar el álbum (¿sin internet?)." }
            loading = false
        }
    }

    /// Crea el álbum (con portada y el orden del disco) y devuelve su nombre.
    func prepareAlbum() -> String {
        let name = rec.album ?? rec.name
        let list = Library.shared.createList(name, album: true)
        if Library.shared.coverURL(list) == nil, let c = rec.cover ?? rec.pic {
            Task {
                var img = await ImageCache.shared.load(c.replacingOccurrences(of: "250x250", with: "500x500"))
                if img == nil { img = await ImageCache.shared.load(c) }
                if let img = img { Library.shared.setCover(list, image: img); app.reload() }
            }
        }
        // orden del disco (las canciones terminan de bajarse en cualquier orden)
        var expected: [String] = []
        for t in tracks {
            let full = "\(t.artist) - \(t.title)"
            expected.append("Listas/\(list)/" + Library.clean(full) + ".m4a")
            expected.append(CloudSong.makeId(videoId: nil, title: full))
            expected.append("Musica/" + Library.clean(full) + ".m4a")
        }
        let prev = Library.shared.state.order[list] ?? []
        Library.shared.saveOrder(list, ids: prev + expected.filter { !prev.contains($0) })
        return list
    }

    /// Suena ya desde internet (en modo descargar, cada una se baja mientras suena).
    func playFrom(_ i: Int) {
        guard !tracks.isEmpty else { return }
        let list: String? = app.nube ? nil : prepareAlbum()
        let items = tracks.map { app.streamItem(title: $0.title, artist: $0.artist, cover: rec.cover, list: list) }
        app.playStreams(items, start: i, label: rec.album ?? rec.name)
    }

    /// Añade canciones sueltas a una de tus listas, sin guardar el álbum ni descargar.
    func addToList(_ chosen: [Discover.Song]) {
        guard !chosen.isEmpty else { return }
        let all = app.snap.lists.filter { !$0.special }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        func put(_ key: String, _ name: String) {
            for s in chosen { _ = Library.shared.addCloud(title: "\(s.artist) - \(s.title)", cover: rec.cover ?? rec.pic, videoId: nil, list: key, secs: Double(s.secs)) }
            app.reload()
            app.toast(chosen.count == 1 ? "Añadida a «\(name)»" : "\(songs(chosen.count)) añadidas a «\(name)»")
        }
        var items = all.map { c in ActionItem(title: c.name) { put(c.key, c.name) } }
        items.insert(ActionItem(title: "Nueva lista…") {
            ui.prompt("Nueva lista", placeholder: "Nombre") { n in if !n.isEmpty { let k = Library.shared.createList(n); put(k, n) } }
        }, at: 0)
        ui.actions(chosen.count == 1 ? "Añadir «\(chosen[0].title)» a…" : "Añadir \(songs(chosen.count)) a…", items)
    }

    func download(cloud: Bool) {
        let chosen = tracks.filter { selected.isEmpty || selected.contains($0.id) }
        guard !chosen.isEmpty else { return }
        let list = prepareAlbum()
        let name = rec.album ?? rec.name
        if cloud {
            for s in chosen { Library.shared.addCloud(title: "\(s.artist) - \(s.title)", cover: rec.cover, videoId: nil, list: list, secs: Double(s.secs)) }
            app.reload()
            app.toast("«\(name)» guardado en tus álbumes")
            ui.push(.coll(list))
            return
        }
        for s in chosen {
            _ = Downloader.shared.add(query: (s.title, s.artist), title: "\(s.artist) - \(s.title)", list: list, cover: rec.cover)
        }
        app.reload()
        app.toast("\(songs(chosen.count)) de «\(name)» en cola")
        ui.push(.downloads(nil))
    }
}

struct DiscoverAllView: View {
    var body: some View { DiscoverView() }
}
