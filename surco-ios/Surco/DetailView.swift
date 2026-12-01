import SwiftUI
import PhotosUI

/// Detalle de una lista, álbum, Mix, artista o colección.
struct DetailView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var player = Player.shared
    let key: String
    @State private var photo: PhotosPickerItem?
    @State private var showPhoto = false
    @State private var editing = false
    @State private var selecting = false
    @State private var selected: Set<String> = []
    @State private var listsFor: [Track] = []
    @State private var showLists = false
    @State private var moveMode = false
    @State private var picking = false
    @State private var confirmDelete = false

    var coll: Coll? { app.snap.byKey[key] }

    enum Row: Identifiable {
        case track(Track, NewSong?)
        case pending(NewSong)
        var id: String {
            switch self {
            case .track(let t, _): return t.id
            case .pending(let n): return "p:\(n.dz):\(n.title)"
            }
        }
    }

    func rows(_ c: Coll) -> [Row] {
        guard c.idx >= 0, let news = c.nuevas, !news.isEmpty, let own = c.own else { return c.tracks.map { .track($0, nil) } }
        var out: [Row] = []
        var i = 0, j = 0
        while i < own.count || j < news.count {
            if i < own.count { out.append(.track(own[i], nil)); i += 1 }
            if j < news.count {
                let ns = news[j]; j += 1
                if let t = ns.track { out.append(.track(t, ns)) } else { out.append(.pending(ns)) }
            }
        }
        return out
    }

    var body: some View {
        ZStack {
            T.bg.ignoresSafeArea()
            if let c = coll {
                ScrollView(showsIndicators: false) {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        header(c)
                        let rs = rows(c)
                        if rs.isEmpty {
                            Text("Aún no hay canciones aquí.").font(.dm(14)).foregroundColor(T.t2).padding(20)
                        }
                        ForEach(Array(rs.enumerated()), id: \.element.id) { n, r in
                            switch r {
                            case .track(let t, let ns):
                                TrackRow(t: t, number: n + 1, ctx: c.special ? nil : c.key,
                                         sub: ns.map { ($0.savedId != nil ? "Guardada · " : "Nueva · ") + $0.artist },
                                         subColor: ns == nil || ns?.savedId != nil ? T.t2 : T.warmText,
                                         trailing: (ns != nil && ns?.savedId == nil && t.temp) ? AnyView(Button { saveMenu(ns!, t) } label: { Pill(text: "Guardar") }.buttonStyle(.plain)) : nil,
                                         selected: selecting ? selected.contains(t.id) : nil,
                                         onTap: {
                                            if selecting { toggle(t); return }
                                            if c.idx >= 0 { app.playMix(c, startId: t.id, shuffle: false); return }
                                            let i = c.tracks.firstIndex(of: t) ?? 0
                                            app.play(c.tracks, start: i, label: Library.shared.label(c.key), source: c.key)
                                         },
                                         onMore: { trackMenu(t, from: c) },
                                         onLong: {
                                            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                                            if !selecting { selecting = true; selected = [t.id] } else { toggle(t) }
                                         })
                            case .pending(let ns):
                                pendingRow(ns, n + 1, c)
                            }
                        }
                    }
                    .padding(.bottom, 170)
                }
                .onAppear {
                    if c.idx >= 0 { app.mixDownload(c, force: false) }
                    // las primeras que suenan desde internet, preparadas
                    for q in app.qitems(Array(c.tracks.filter { $0.item.cloud }.prefix(6))) { Streamer.warm(vid: q.vid, query: q.query) }
                }
                if selecting { selectionBars(c) }
            } else {
                VStack { BackBar(); Spacer(); Text("Esta lista ya no existe").foregroundColor(T.t2); Spacer() }
            }
        }
        .photosPicker(isPresented: $showPhoto, selection: $photo, matching: .images)
        .onChange(of: photo) { item in
            guard let item = item else { return }
            Task {
                if let d = try? await item.loadTransferable(type: Data.self) { Library.shared.setCover(key, data: d); app.reload() }
                photo = nil
            }
        }
        .sheet(isPresented: $editing) { if let c = coll { ReorderView(c: c).environmentObject(app) } }
        .sheet(isPresented: $showLists) {
            ListsSheet(tracks: listsFor, move: moveMode) { selecting = false; selected = [] }.environmentObject(app)
        }
        .sheet(isPresented: $picking) { SongPicker(list: key).environmentObject(app) }
        .confirmationDialog("¿Borrar \(songs(selected.count)) del iPhone?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Borrar", role: .destructive) {
                for id in selected { if let t = app.snap.byId[id] { Library.shared.delete(t.item) } }
                app.toast("\(songs(selected.count)) borradas")
                selecting = false; selected = []
                app.reload()
            }
            Button("Cancelar", role: .cancel) {}
        }
    }

    func toggle(_ t: Track) {
        if selected.contains(t.id) { selected.remove(t.id) } else { selected.insert(t.id) }
    }

    var chosenTracks: [Track] { coll?.tracks.filter { selected.contains($0.id) } ?? [] }

    /// Barras del modo selección (arriba: cuántas; abajo: acciones)
    @ViewBuilder func selectionBars(_ c: Coll) -> some View {
        VStack(spacing: 0) {
            HStack {
                Button("Cancelar") { selecting = false; selected = [] }.foregroundColor(T.pl)
                Spacer()
                Text(selected.isEmpty ? "Elige canciones" : songs(selected.count)).font(.dm(16, .bold)).foregroundColor(T.t1)
                Spacer()
                Button(selected.count == c.tracks.count ? "Ninguna" : "Todas") {
                    selected = selected.count == c.tracks.count ? [] : Set(c.tracks.map { $0.id })
                }.foregroundColor(T.pl)
            }
            .font(.dm(15, .semibold))
            .padding(.horizontal, 18).padding(.vertical, 12)
            .background(T.bg.opacity(0.97).ignoresSafeArea(edges: .top))
            Spacer()
            HStack(spacing: 0) {
                selAction("text.badge.plus", "A una lista") { listsFor = chosenTracks; moveMode = false; showLists = true }
                selAction("text.line.first.and.arrowtriangle.forward", "A la cola") {
                    Player.shared.add(app.qitems(chosenTracks)); app.toast("\(songs(selected.count)) a la cola"); selecting = false
                }
                selAction("folder", "Mover") { listsFor = chosenTracks; moveMode = true; showLists = true }
                if !c.special {
                    selAction("minus.circle", "Quitar") {
                        for t in chosenTracks { Library.shared.removeFromList(t.item, list: c.key) }
                        app.toast("Quitadas de «\(c.name)»"); selecting = false; selected = []; app.reload()
                    }
                }
                if chosenTracks.contains(where: { $0.item.cloud }) {
                    selAction("arrow.down.circle", "Descargar") {
                        let cl = chosenTracks.filter { $0.item.cloud }
                        for t in cl { app.downloadCloud(t.id) }
                        app.toast("Descargando \(songs(cl.count))"); selecting = false; selected = []
                    }
                }
                selAction("trash", "Borrar", tint: T.pink) { confirmDelete = true }
            }
            .padding(.vertical, 10).padding(.bottom, 4)
            .background(RoundedRectangle(cornerRadius: 18).fill(Color(hex: 0x17302F)))
            .padding(.horizontal, 8)
            .padding(.bottom, 150)
            .disabled(selected.isEmpty)
            .opacity(selected.isEmpty ? 0.5 : 1)
        }
    }

    func selAction(_ icon: String, _ label: String, tint: Color = T.t1, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 19, weight: .semibold))
                Text(label).font(.dm(11.5, .medium))
            }
            .foregroundColor(tint).frame(maxWidth: .infinity)
        }.buttonStyle(.plain)
    }

    func header(_ c: Coll) -> some View {
        let base: Color = c.idx >= 0 ? T.mix(c.idx).0 : c.artist ? T.pair(for: c.name).0 : c.key == Library.ALL ? T.p : T.pair(for: c.key).0
        let disc = c.album || c.idx >= 0
        return ZStack(alignment: .top) {
            LinearGradient(colors: [base.opacity(0.8), base.opacity(0.33), T.bg], startPoint: .top, endPoint: .bottom).padding(.top, -120)
            VStack(alignment: .leading, spacing: 0) {
                BackBar {
                    if !c.special || c.idx >= 0 {
                        Button { collMenu(c) } label: {
                            Image(systemName: "ellipsis").rotationEffect(.degrees(90)).font(.system(size: 18, weight: .bold)).foregroundColor(T.t1).frame(width: 44, height: 44)
                        }.buttonStyle(.plain)
                    }
                }
                ZStack(alignment: .leading) {
                    if disc {
                        Vinyl(label: c.idx >= 0 ? T.mix(c.idx).1 : T.pair(for: c.key).1, spinning: player.isPlaying && player.sourceKey == c.key)
                            .frame(width: 206, height: 206).offset(x: 84)
                    }
                    Group {
                        if c.artist {
                            LetterTile(key: c.name, name: c.name, radius: 110)
                        } else {
                            CollCover(c: c, radius: 10)
                        }
                    }
                    .frame(width: 220, height: 220)
                    .shadow(color: .black.opacity(0.4), radius: 14, y: 8)
                }
                .frame(width: disc ? 290 : 220, height: 234, alignment: .leading)
                .frame(maxWidth: .infinity)
                .offset(x: disc ? 30 : 0)
                Text(c.name).font(.dm(26, .bold)).foregroundColor(T.t1).lineLimit(2).padding(.horizontal, 20).padding(.top, 10)
                Text(kind(c) + " · " + meta(c)).font(.dm(13)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 5)
                if let d = c.desc {
                    Text(d + " · cambia cada día").font(.dm(12.5)).foregroundColor(T.t3).lineLimit(1).padding(.horizontal, 20).padding(.top, 3)
                }
                if c.idx >= 0 { mixBanner(c).padding(.horizontal, 20).padding(.top, 6) }
                Wave(seed: Int(Engine.stableHash(c.key)), bars: 46).frame(height: 30).padding(.horizontal, 20).padding(.top, 12)
                HStack(spacing: 10) {
                    if !c.special || c.key == Library.ALL || c.key == Library.LOOSE {
                        RoundIcon(system: "arrow.up.arrow.down", size: 48) { editing = true }
                    }
                    Button { app.playColl(c, shuffle: false) } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "play.fill")
                            Text("Reproducir").font(.dm(15, .bold))
                        }
                        .foregroundColor(T.bg).frame(maxWidth: .infinity).frame(height: 48)
                        .background(Capsule().fill(T.mint))
                    }.buttonStyle(.plain)
                    RoundIcon(system: "shuffle", size: 48) { app.playColl(c, shuffle: true) }
                }
                .padding(.horizontal, 18).padding(.top, 14).padding(.bottom, 10)
            }
        }
    }

    func kind(_ c: Coll) -> String { c.idx >= 0 ? "Mix diario" : c.artist ? "Artista" : c.album ? "Álbum" : c.special ? "Colección" : "Lista" }

    func meta(_ c: Coll) -> String {
        var s = songs(c.tracks.count)
        if c.dur > 0 { s += " · " + fmtLong(c.dur) }
        if c.plays > 0 { s += " · \(c.plays) escuchas" }
        return s
    }

    @ViewBuilder func mixBanner(_ c: Coll) -> some View {
        if let news = c.nuevas, !news.isEmpty {
            let have = news.filter { $0.track != nil || $0.savedId != nil }.count
            let saved = news.filter { $0.savedId != nil }.count
            VStack(alignment: .leading, spacing: 2) {
                Text("\(news.count) canciones nuevas (\(have) en el móvil)" + (saved > 0 ? " · \(saved) guardadas" : ""))
                    .font(.dm(12.5)).foregroundColor(T.warmText)
                Text("Las que no guardes se borran mañana, al crearse los Mix nuevos.").font(.dm(11.5)).foregroundColor(T.t3)
                if app.pendingNew(c) && app.mixWifi && !MixStore.onWifi {
                    Button { app.mixDownload(c, force: true) } label: {
                        Text("Sin WiFi · Bajar ahora igualmente").font(.dm(12.5, .bold)).foregroundColor(T.mint).padding(.top, 6)
                    }.buttonStyle(.plain)
                }
            }
        } else if !MixStore.shared.plan.fetched {
            Text("Buscando canciones nuevas para este Mix…").font(.dm(12.5)).foregroundColor(T.t3)
        }
    }

    func pendingRow(_ ns: NewSong, _ n: Int, _ c: Coll) -> some View {
        let st: String = ns.notFound ? "No se encontró en YouTube"
            : ns.requested ? "Descargando…"
            : (app.mixWifi && !MixStore.onWifi) ? "Se bajará con WiFi · tócala y suena ya" : "Tócala y suena ya"
        let sid = app.streamItem(title: ns.title, artist: ns.artist, cover: ns.cover, list: MixStore.tempList(c.idx + 1)).id
        let playing = Player.shared.current?.id == sid
        return HStack(spacing: 12) {
            Text("\(n)").font(.dm(13.5, .medium)).foregroundColor(playing ? T.pl : T.t3).frame(width: 24)
            AsyncCover(key: ns.cover) { RoundedRectangle(cornerRadius: 6).fill(T.card) }
                .frame(width: 46, height: 46).clipShape(RoundedRectangle(cornerRadius: 6))
            VStack(alignment: .leading, spacing: 3) {
                Text(ns.title).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                Text(ns.artist + " · " + st).font(.dm(12.5)).foregroundColor(T.t3).lineLimit(1)
            }
            Spacer()
            if !ns.notFound { Image(systemName: "play.circle").font(.system(size: 20)).foregroundColor(T.t2).padding(.trailing, 8) }
        }
        .padding(.horizontal, 16).padding(.vertical, 6)
        .opacity(playing ? 1 : 0.6)
        .contentShape(Rectangle())
        .onTapGesture { if !ns.notFound && !selecting { app.playMix(c, startId: sid, shuffle: false) } }
    }

    func saveMenu(_ ns: NewSong, _ t: Track) {
        let all = (app.snap.lists + app.snap.albums).filter { $0.key != "Descubiertas" }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        var items = [ActionItem(title: "Descubiertas") { app.saveNew(ns, t, to: "Descubiertas") }]
        items += all.map { c in ActionItem(title: (c.album ? "Álbum · " : "") + c.name) { app.saveNew(ns, t, to: c.key) } }
        ui.actions("Guardar «\(t.song)» en…", items)
    }

    func collMenu(_ c: Coll) {
        var items: [ActionItem] = [
            ActionItem(title: "Reproducir") { app.playColl(c, shuffle: false) },
            ActionItem(title: "Aleatorio") { app.playColl(c, shuffle: true) },
            ActionItem(title: "Añadir a la cola") { Player.shared.add(app.qitems(c.tracks)); app.toast("Añadida a la cola") },
        ]
        if !c.special { items.append(ActionItem(title: "Añadir canciones…") { picking = true }) }
        if !c.tracks.isEmpty { items.append(ActionItem(title: "Seleccionar canciones") { selecting = true; selected = [] }) }
        if !c.special {
            items.append(ActionItem(title: "Cambiar portada") { showPhoto = true })
            items.append(ActionItem(title: "Cambiar nombre") {
                ui.prompt("Cambiar nombre", initial: c.name) { n in
                    if let nn = Library.shared.renameList(c.key, to: n) {
                        app.reload()
                        ui.paths[ui.tab].removeLast()
                        ui.push(.coll(nn))
                    }
                }
            })
            items.append(ActionItem(title: c.album ? "Pasar a Listas" : "Pasar a Álbumes") { Library.shared.setAlbum(c.key, !c.album); app.reload() })
            if c.album { items.append(ActionItem(title: "Mover a una carpeta…") { folderChooser(c) }) }
            items.append(ActionItem(title: "Borrar lista", role: .destructive) {
                ui.actions("¿Borrar «\(c.name)»?", [
                    ActionItem(title: "Borrar la lista y sus canciones", role: .destructive) {
                        Library.shared.deleteList(c.key, keepFiles: false); app.reload(); ui.paths[ui.tab].removeLast()
                    },
                    ActionItem(title: "Borrar solo la lista (las canciones pasan a «Sin lista»)") {
                        Library.shared.deleteList(c.key, keepFiles: true); app.reload(); ui.paths[ui.tab].removeLast()
                    },
                ])
            })
        }
        ui.actions(c.name, items)
    }
}

/// Reordenar canciones de una lista
struct ReorderView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let c: Coll
    @State private var tracks: [Track] = []
    var body: some View {
        NavigationStack {
            List {
                ForEach(tracks) { t in
                    VStack(alignment: .leading) {
                        Text(t.song).font(.dm(15, .semibold))
                        Text(t.artist ?? "").font(.dm(12)).foregroundColor(T.t2)
                    }
                }
                .onMove { from, to in tracks.move(fromOffsets: from, toOffset: to) }
            }
            .environment(\.editMode, .constant(.active))
            .navigationTitle("Ordenar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        Library.shared.saveOrder(c.key, ids: tracks.map { $0.id })
                        app.reload(); dismiss()
                    }
                }
                ToolbarItem(placement: .bottomBar) {
                    Menu("Ordenar por…") {
                        Button("Título") { tracks.sort { $0.song.localizedCaseInsensitiveCompare($1.song) == .orderedAscending } }
                        Button("Artista") { tracks.sort { ($0.artist ?? "").localizedCaseInsensitiveCompare($1.artist ?? "") == .orderedAscending } }
                        Button("Más recientes primero") { tracks.sort { $0.added > $1.added } }
                        Button("Más antiguas primero") { tracks.sort { $0.added < $1.added } }
                        Button("Más escuchadas") { tracks.sort { $0.plays > $1.plays } }
                    }
                }
            }
        }
        .onAppear { tracks = c.tracks }
    }
}
