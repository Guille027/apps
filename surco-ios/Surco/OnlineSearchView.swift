import SwiftUI

/// Buscador de Inicio: busca canciones en internet y suenan al tocarlas.
/// (Para buscar entre las tuyas está la lupa de la Biblioteca.)
struct OnlineSearchView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var player = Player.shared
    @State private var q = ""
    @State private var results: [YtFind.Video] = []
    @State private var found: Explore.Found?
    @State private var loading = false
    @State private var msg: String?
    @State private var task: Task<Void, Never>?
    @FocusState private var focus: Bool

    var body: some View {
        ZStack {
            GlowBg()
            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    BackBar().frame(width: 50)
                    HStack {
                        Image(systemName: "magnifyingglass").foregroundColor(T.t2)
                        TextField("", text: $q, prompt: Text("Artistas, canciones o álbumes").foregroundColor(T.t3))
                            .font(.dm(16)).foregroundColor(T.t1).focused($focus).submitLabel(.search)
                            .autocorrectionDisabled()
                            .onSubmit { run(now: true) }
                            .onChange(of: q) { _ in run(now: false) }
                        if !q.isEmpty { Button { q = ""; results = []; found = nil } label: { Image(systemName: "xmark.circle.fill").foregroundColor(T.t3) }.buttonStyle(.plain) }
                    }
                    .padding(.horizontal, 14).frame(height: 46)
                    .background(Capsule().fill(Color.white.opacity(0.09)))
                }
                .padding(.trailing, 16).padding(.top, 4)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if q.trimmingCharacters(in: .whitespaces).isEmpty { SearchHistView { t in q = t; run(now: true) } }
                        if loading && results.isEmpty && found == nil { ProgressView().tint(T.pl).padding(30).frame(maxWidth: .infinity) }
                        if let f = found { FoundSection(f: f) }
                        mine
                        if !results.isEmpty { SectionTitle(title: "Más en YouTube") }
                        if let m = msg { Text(m).font(.dm(14)).foregroundColor(T.t2).padding(20) }
                        ForEach(Array(results.enumerated()), id: \.element.id) { i, v in row(v, i) }
                    }
                    .padding(.top, 8).padding(.bottom, 170)
                }
            }
        }
        .onAppear { focus = true }
        .onDisappear { SearchHist.lastQuery = nil }
    }

    func row(_ v: YtFind.Video, _ i: Int) -> some View {
        let playing = player.current?.vid == v.id
        return HStack(spacing: 12) {
            AsyncCover(key: v.thumb) { RoundedRectangle(cornerRadius: 6).fill(T.card) }
                .frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 6))
            VStack(alignment: .leading, spacing: 2) {
                Text(Engine.song(v.title)).font(.dm(15, .semibold)).foregroundColor(playing ? T.pl : T.t1).lineLimit(1)
                Text((Engine.titleArtist(v.title) ?? v.channel) + (v.length.isEmpty ? "" : " · " + v.length)).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
            }
            Spacer(minLength: 4)
            Button { save(v, list: nil, cloud: app.nube) } label: {
                Image(systemName: app.nube ? "plus.circle" : "arrow.down.circle").font(.system(size: 22)).foregroundColor(T.pl).frame(width: 36, height: 44)
            }.buttonStyle(.plain)
            Button {
                ui.actions(Engine.song(v.title), [
                    ActionItem(title: app.nube ? "Descargar" : "Guardar sin descargar") { save(v, list: nil, cloud: !app.nube) },
                    ActionItem(title: "Guardar en una lista…") { chooseList(v) },
                    ActionItem(title: "Reproducir a continuación") { Player.shared.add([item(v)], next: true); app.toast("Sonará a continuación") },
                    ActionItem(title: "Añadir a la cola") { Player.shared.add([item(v)]); app.toast("Añadida a la cola") },
                ])
            } label: {
                Image(systemName: "ellipsis").rotationEffect(.degrees(90)).foregroundColor(T.t3).frame(width: 34, height: 44)
            }.buttonStyle(.plain)
        }
        .padding(.leading, 16).padding(.trailing, 6).padding(.vertical, 6)
        .contentShape(Rectangle())
        .onTapGesture {
            focus = false
            // suena esa y, al acabar, canciones parecidas (radio)
            app.playRadio(item(v))
        }
    }

    /// Lo que coincide en tu música (listas, álbumes, artistas y canciones)
    @ViewBuilder var mine: some View {
        let n = Explore.norm(q)
        if n.count >= 2 {
            let colls = (app.snap.lists + app.snap.albums + app.snap.artists).filter { Explore.norm($0.name).contains(n) }.prefix(6)
            let ts = app.snap.all.filter { Explore.norm($0.song).contains(n) || Explore.norm($0.artist ?? "").contains(n) }.prefix(5)
            if !colls.isEmpty || !ts.isEmpty {
                SectionTitle(title: "En tu música")
                ForEach(Array(colls)) { c in
                    Button { ui.push(.coll(c.key)) } label: {
                        HStack(spacing: 12) {
                            CollCover(c: c, radius: c.artist ? 24 : 6).frame(width: 48, height: 48)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.name).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                                Text((c.artist ? "Artista" : c.album ? "Álbum" : "Lista") + " · " + songs(c.tracks.count)).font(.dm(12.5)).foregroundColor(T.t2)
                            }
                            Spacer()
                        }.padding(.horizontal, 18).padding(.vertical, 5).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
                ForEach(Array(ts.enumerated()), id: \.element.id) { i, t in
                    TrackRow(t: t, onTap: { app.play(Array(ts), start: i, label: "Búsqueda", source: nil) }, onMore: {})
                }
            }
        }
    }

    func item(_ v: YtFind.Video) -> Player.QItem {
        Player.QItem(id: "tmp:" + v.id, path: "", title: v.title, sub: v.channel, isAudio: true, vid: v.id, cover: v.thumb, dlList: nil)
    }

    func save(_ v: YtFind.Video, list: String?, cloud: Bool? = nil) {
        if cloud ?? app.nube {
            Library.shared.addCloud(title: v.title, cover: v.thumb, videoId: v.id, list: list)
            app.reload(); app.toast(list.map { "Guardada en «\($0)»" } ?? "Guardada")
        } else {
            _ = Downloader.shared.add(videoId: v.id, title: v.title, list: list)
            app.toast("Descargando «\(Engine.song(v.title))»")
        }
    }

    func chooseList(_ v: YtFind.Video) {
        let all = (app.snap.lists + app.snap.albums).sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        var items = all.map { c in ActionItem(title: (c.album ? "Álbum · " : "") + c.name) { save(v, list: c.key) } }
        items.insert(ActionItem(title: "Nueva lista…") {
            ui.prompt("Nueva lista", placeholder: "Nombre") { n in if !n.isEmpty { save(v, list: Library.shared.createList(n)) } }
        }, at: 0)
        ui.actions("Guardar en…", items)
    }

    /// Busca mientras escribes (con una pequeña pausa) y deja preparados los primeros resultados.
    func run(now: Bool) {
        task?.cancel()
        let s = q.trimmingCharacters(in: .whitespaces)
        SearchHist.lastQuery = s
        guard s.count >= 2 else { if s.isEmpty { results = []; found = nil }; return }
        task = Task {
            if !now { try? await Task.sleep(nanoseconds: 450_000_000) }
            if Task.isCancelled { return }
            loading = true; msg = nil
            async let dz = Explore.search(s)
            async let yt = YtFind.webSearch(s)
            let f = await dz
            if Task.isCancelled { return }
            found = f
            let r = await yt
            if Task.isCancelled { return }
            results = r
            loading = false
            if r.isEmpty { msg = "Sin resultados (¿hay internet?)." }
            // los primeros resultados quedan listos para sonar al tocarlos
            for (i, v) in r.prefix(6).enumerated() { Streamer.warm(vid: v.id, query: nil, preload: i < 3) }
        }
    }
}
