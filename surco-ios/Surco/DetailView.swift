import SwiftUI
import PhotosUI

/// Detalle de una lista, álbum, Mix, artista o colección.
struct DetailView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var player = Player.shared
    @ObservedObject var recs = ListRecs.shared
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
    @State private var query = ""
    @State private var showMenu = false
    @State private var showInfo = false
    @AppStorage("lista_aleatorio") private var shuffleOn = false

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
                        let rs = filtered(rows(c))
                        if rs.isEmpty {
                            Text(query.isEmpty ? "Aún no hay canciones aquí." : "Nada coincide con «\(query)».").font(.dm(14)).foregroundColor(T.t2).padding(20)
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
                        if editable && c.idx < 0 && query.isEmpty { recSection(c) }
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
        .sheet(isPresented: $showMenu) {
            if let c = coll {
                ListMenuSheet(c: c, actions: menuActions(c)).environmentObject(app)
                    .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
            }
        }
        .sheet(isPresented: $showInfo) {
            if let c = coll {
                ListInfoSheet(c: c, changePhoto: { showInfo = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { showPhoto = true } },
                              renamed: { nn in
                                  app.reload()
                                  if nn != c.key { ui.paths[ui.tab].removeLast(); ui.push(.coll(nn)) }
                              }).environmentObject(app)
            }
        }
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

    func filtered(_ rs: [Row]) -> [Row] {
        let q = query.trimmingCharacters(in: .whitespaces).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        guard !q.isEmpty else { return rs }
        func has(_ x: String?) -> Bool { (x ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).contains(q) }
        return rs.filter {
            switch $0 {
            case .track(let t, _): return has(t.song) || has(t.artist)
            case .pending(let n): return has(n.title) || has(n.artist)
            }
        }
    }

    var editable: Bool { coll.map { !$0.special } ?? false }

    /// Cabecera al estilo de las listas de Spotify, con la estética de Surco.
    func header(_ c: Coll) -> some View {
        let base: Color = c.idx >= 0 ? T.mix(c.idx).0 : c.artist ? T.pair(for: c.name).0 : c.key == Library.ALL ? T.p : T.pair(for: c.key).0
        let disc = c.album || c.idx >= 0
        let cloudCount = c.tracks.filter { $0.item.cloud }.count
        return ZStack(alignment: .top) {
            LinearGradient(colors: [base.opacity(0.8), base.opacity(0.33), T.bg], startPoint: .top, endPoint: .bottom).padding(.top, -120)
            VStack(alignment: .leading, spacing: 0) {
                // 1. volver + buscar en la lista
                HStack(spacing: 8) {
                    BackBar().frame(width: 50)
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .semibold)).foregroundColor(T.t2)
                        TextField("", text: $query, prompt: Text("Buscar en esta lista").foregroundColor(T.t2))
                            .font(.dm(15)).foregroundColor(T.t1).submitLabel(.search)
                            .autocorrectionDisabled()
                        if !query.isEmpty {
                            Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundColor(T.t3) }.buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 14).frame(height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.13)))
                }
                .padding(.trailing, 14)

                // 2. portada
                ZStack(alignment: .leading) {
                    if disc {
                        Vinyl(label: c.idx >= 0 ? T.mix(c.idx).1 : T.pair(for: c.key).1, spinning: player.isPlaying && player.sourceKey == c.key)
                            .frame(width: 196, height: 196).offset(x: 80)
                    }
                    Group {
                        if c.artist { LetterTile(key: c.name, name: c.name, radius: 105) } else { CollCover(c: c, radius: 10) }
                    }
                    .frame(width: 210, height: 210)
                    .shadow(color: .black.opacity(0.45), radius: 16, y: 8)
                    .onTapGesture { if editable { showInfo = true } }
                }
                .frame(width: disc ? 280 : 210, height: 222, alignment: .leading)
                .frame(maxWidth: .infinity)
                .offset(x: disc ? 30 : 0)
                .padding(.top, 8)

                // 3. nombre y datos
                Text(c.name).font(.dm(26, .bold)).foregroundColor(T.t1).lineLimit(2).padding(.horizontal, 20).padding(.top, 14)
                    .onTapGesture { if editable { showInfo = true } }
                HStack(spacing: 6) {
                    Image(systemName: c.idx >= 0 ? "sparkles" : c.album ? "opticaldisc" : c.artist ? "person.fill" : "music.note.list").font(.system(size: 12, weight: .semibold))
                    Text(kind(c) + " · " + meta(c))
                }
                .font(.dm(13)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 6)
                if let d = c.desc {
                    Text(d + " · cambia cada día").font(.dm(12.5)).foregroundColor(T.t3).lineLimit(1).padding(.horizontal, 20).padding(.top, 3)
                }
                if c.idx >= 0 { mixBanner(c).padding(.horizontal, 20).padding(.top, 6) }

                // 4. acciones: descargar · compartir · más ……… aleatorio · ▶
                HStack(spacing: 6) {
                    Button {
                        guard cloudCount > 0 else { app.toast("Todas descargadas"); return }
                        for t in c.tracks where t.item.cloud { app.downloadCloud(t.id) }
                        app.toast("Descargando \(songs(cloudCount))")
                    } label: {
                        Image(systemName: cloudCount > 0 ? "arrow.down.circle" : "checkmark.circle.fill")
                            .font(.system(size: 26)).foregroundColor(cloudCount > 0 ? T.t1 : T.pl).frame(width: 42, height: 42)
                    }.buttonStyle(.plain)
                    ShareLink(item: shareText(c)) {
                        Image(systemName: "square.and.arrow.up").font(.system(size: 22, weight: .medium)).foregroundColor(T.t1).frame(width: 42, height: 42)
                    }
                    Button { showMenu = true } label: {
                        Image(systemName: "ellipsis").font(.system(size: 20, weight: .bold)).foregroundColor(T.t1).frame(width: 42, height: 42)
                    }.buttonStyle(.plain)
                    Spacer()
                    Button { shuffleOn.toggle(); UIImpactFeedbackGenerator(style: .light).impactOccurred() } label: {
                        VStack(spacing: 2) {
                            Image(systemName: "shuffle").font(.system(size: 22, weight: .semibold))
                            Circle().frame(width: 4, height: 4).opacity(shuffleOn ? 1 : 0)
                        }
                        .foregroundColor(shuffleOn ? T.pl : T.t2).frame(width: 46, height: 46)
                    }.buttonStyle(.plain)
                    let playingHere = player.sourceKey == c.key && player.isPlaying
                    Button {
                        if player.sourceKey == c.key && player.current != nil { player.toggle() } else { app.playColl(c, shuffle: shuffleOn) }
                    } label: {
                        Image(systemName: playingHere ? "pause.fill" : "play.fill").font(.system(size: 24))
                            .foregroundColor(T.bg).frame(width: 58, height: 58)
                            .background(Circle().fill(T.mint)).shadow(color: T.p.opacity(0.35), radius: 10, y: 4)
                    }.buttonStyle(.plain)
                }
                .padding(.horizontal, 12).padding(.top, 12)

                // 5. accesos rápidos (solo listas tuyas)
                if editable {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            chip("plus", "Añadir") { picking = true }
                            chip("sparkles", "Recomendar") { recs.more(c.key, tracks: c.tracks) }
                            chip("line.3.horizontal", "Editar") { editing = true }
                            chip("pencil", "Nombre y portada") { showInfo = true }
                            if !c.tracks.isEmpty { chip("checkmark.circle", "Seleccionar") { selecting = true; selected = [] } }
                        }
                        .padding(.horizontal, 18)
                    }
                    .padding(.top, 12)
                } else if c.key == Library.ALL || c.key == Library.LOOSE {
                    HStack(spacing: 8) {
                        chip("line.3.horizontal", "Ordenar") { editing = true }
                        if !c.tracks.isEmpty { chip("checkmark.circle", "Seleccionar") { selecting = true; selected = [] } }
                    }
                    .padding(.horizontal, 18).padding(.top, 12)
                }
                Spacer().frame(height: 12)
            }
        }
    }

    /// Recomendadas para esta lista: temporales hasta que las dejas (✓) o las quitas (✕)
    @ViewBuilder func recSection(_ c: Coll) -> some View {
        let items = recs.items(c.key)
        let busy = recs.busy.contains(c.key)
        if !items.isEmpty || busy {
            HStack(spacing: 8) {
                Image(systemName: "sparkles").foregroundColor(T.warm)
                Text("Recomendadas para esta lista").font(.dm(17, .bold)).foregroundColor(T.t1)
                Spacer()
            }
            .padding(.horizontal, 18).padding(.top, 22).padding(.bottom, 2)
            Text("Según lo que hay en «\(c.name)». Déjalas con ✓ o quítalas con ✕.").font(.dm(12.5)).foregroundColor(T.t2)
                .padding(.horizontal, 18).padding(.bottom, 6)
            ForEach(Array(items.enumerated()), id: \.element.id) { i, it in
                HStack(spacing: 12) {
                    AsyncCover(key: it.cover) { LetterTile(key: it.title, name: it.title, radius: 6) }
                        .frame(width: 46, height: 46).clipShape(RoundedRectangle(cornerRadius: 6))
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(T.warm.opacity(0.7), style: StrokeStyle(lineWidth: 1.2, dash: [3, 3])))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(it.title).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                        Text("Recomendada · " + it.artist).font(.dm(12.5)).foregroundColor(T.warmText).lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    Button { withAnimation { recs.remove(c.key, it) } } label: {
                        Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).foregroundColor(T.t2)
                            .frame(width: 36, height: 36).background(Circle().fill(Color.white.opacity(0.08)))
                    }.buttonStyle(.plain)
                    Button { withAnimation { recs.keep(c.key, it) } } label: {
                        Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundColor(T.bg)
                            .frame(width: 36, height: 36).background(Circle().fill(T.mint))
                    }.buttonStyle(.plain)
                }
                .padding(.leading, 16).padding(.trailing, 12).padding(.vertical, 5)
                .contentShape(Rectangle())
                .onTapGesture {
                    let qs = items.map { app.streamItem(title: $0.title, artist: $0.artist, cover: $0.cover, list: nil) }
                    app.playStreams(qs, start: i, label: "Recomendadas · " + c.name)
                }
            }
            if busy { HStack { ProgressView().tint(T.pl); Text("Buscando canciones…").font(.dm(13.5)).foregroundColor(T.t2) }.padding(18) }
        }
        if editable && c.idx < 0 && !c.tracks.isEmpty {
            Button { recs.more(c.key, tracks: c.tracks) } label: {
                Label(items.isEmpty ? "Recomendar canciones" : "Recomendar 5 más", systemImage: "sparkles")
                    .font(.dm(14.5, .semibold)).foregroundColor(T.t1)
                    .padding(.horizontal, 18).frame(height: 42)
                    .background(Capsule().fill(Color.white.opacity(0.1)))
                    .overlay(Capsule().stroke(T.stroke, lineWidth: 1))
            }
            .buttonStyle(.plain).disabled(busy)
            .frame(maxWidth: .infinity).padding(.top, 14)
        }
    }

    func chip(_ icon: String, _ text: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            HStack(spacing: 7) {
                Image(systemName: icon).font(.system(size: 14, weight: .bold))
                Text(text).font(.dm(14, .semibold))
            }
            .foregroundColor(T.t1).padding(.horizontal, 15).frame(height: 38)
            .background(Capsule().fill(Color.white.opacity(0.1)))
            .overlay(Capsule().stroke(T.stroke, lineWidth: 1))
        }.buttonStyle(.plain)
    }

    func shareText(_ c: Coll) -> String {
        var s = "«\(c.name)» · \(songs(c.tracks.count))\n"
        for (i, t) in c.tracks.prefix(200).enumerated() { s += "\(i + 1). \(t.song)" + (t.artist.map { " — \($0)" } ?? "") + "\n" }
        return s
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

    func collMenu(_ c: Coll) { showMenu = true }

    /// Opciones de la lista, agrupadas como en Spotify.
    func menuActions(_ c: Coll) -> [[MenuAction]] {
        let cloudCount = c.tracks.filter { $0.item.cloud }.count
        func later(_ f: @escaping () -> Void) -> () -> Void { { showMenu = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.45, execute: f) } }
        var play: [MenuAction] = [
            MenuAction(icon: "play.fill", title: "Reproducir", run: later { app.playColl(c, shuffle: false) }),
            MenuAction(icon: "shuffle", title: "Aleatorio", run: later { app.playColl(c, shuffle: true) }),
            MenuAction(icon: "text.line.last.and.arrowtriangle.forward", title: "Añadir a la cola", run: later { Player.shared.add(app.qitems(c.tracks)); app.toast("Añadida a la cola") }),
        ]
        if cloudCount > 0 {
            play.append(MenuAction(icon: "arrow.down.circle", title: "Descargar", detail: "\(songs(cloudCount)) en la nube", run: later {
                for t in c.tracks where t.item.cloud { app.downloadCloud(t.id) }
                app.toast("Descargando \(songs(cloudCount))")
            }))
        }
        var edit: [MenuAction] = []
        if editable {
            edit.append(MenuAction(icon: "plus.circle", title: "Añadir a esta lista", run: later { picking = true }))
            edit.append(MenuAction(icon: "line.3.horizontal", title: "Editar lista", detail: "Ordenar y quitar canciones", run: later { editing = true }))
            edit.append(MenuAction(icon: "pencil", title: "Nombre e información", run: later { showInfo = true }))
            edit.append(MenuAction(icon: "photo", title: "Cambiar portada", run: later { showPhoto = true }))
        } else if c.key == Library.ALL || c.key == Library.LOOSE {
            edit.append(MenuAction(icon: "line.3.horizontal", title: "Ordenar", run: later { editing = true }))
        }
        if !c.tracks.isEmpty { edit.append(MenuAction(icon: "checkmark.circle", title: "Seleccionar canciones", run: later { selecting = true; selected = [] })) }
        var more: [MenuAction] = []
        if !c.tracks.isEmpty {
            more.append(MenuAction(icon: "plus.rectangle.on.rectangle", title: "Añadir a otra lista", run: later { listsFor = c.tracks; moveMode = false; showLists = true }))
        }
        if editable {
            more.append(MenuAction(icon: c.album ? "music.note.list" : "opticaldisc", title: c.album ? "Pasar a Listas" : "Pasar a Álbumes", run: later { Library.shared.setAlbum(c.key, !c.album); app.reload() }))
            if c.album { more.append(MenuAction(icon: "folder", title: "Mover a carpeta", run: later { folderChooser(c) })) }
            more.append(MenuAction(icon: "trash", title: "Eliminar lista", destructive: true, run: later {
                ui.actions("¿Eliminar «\(c.name)»?", [
                    ActionItem(title: "Eliminar la lista y sus canciones", role: .destructive) {
                        Library.shared.deleteList(c.key, keepFiles: false); app.reload(); ui.paths[ui.tab].removeLast()
                    },
                    ActionItem(title: "Eliminar solo la lista (las canciones pasan a «Sin lista»)") {
                        Library.shared.deleteList(c.key, keepFiles: true); app.reload(); ui.paths[ui.tab].removeLast()
                    },
                ])
            }))
        }
        return [play, edit, more].filter { !$0.isEmpty }
    }
}

struct MenuAction: Identifiable {
    let id = UUID()
    let icon: String
    let title: String
    var detail: String? = nil
    var destructive = false
    let run: () -> Void
}

/// Hoja de opciones de una lista (como el menú «…» de Spotify)
struct ListMenuSheet: View {
    @EnvironmentObject var app: AppModel
    let c: Coll
    let actions: [[MenuAction]]
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 14) {
                    CollCover(c: c, radius: 8).frame(width: 58, height: 58)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(c.name).font(.dm(17, .bold)).foregroundColor(T.t1).lineLimit(1)
                        Text(songs(c.tracks.count) + (c.dur > 0 ? " · " + fmtLong(c.dur) : "")).font(.dm(13)).foregroundColor(T.t2)
                    }
                    Spacer()
                }
                .padding(.horizontal, 20).padding(.top, 26).padding(.bottom, 14)
                ForEach(Array(actions.enumerated()), id: \.offset) { gi, group in
                    Rectangle().fill(T.stroke).frame(height: 1).padding(.horizontal, 20).padding(.vertical, 4)
                    ForEach(group) { a in
                        Button(action: a.run) {
                            HStack(spacing: 16) {
                                Image(systemName: a.icon).font(.system(size: 19, weight: .medium))
                                    .foregroundColor(a.destructive ? T.pink : T.t1).frame(width: 28)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(a.title).font(.dm(16, .medium)).foregroundColor(a.destructive ? T.pink : T.t1)
                                    if let d = a.detail { Text(d).font(.dm(12.5)).foregroundColor(T.t2) }
                                }
                                Spacer()
                            }
                            .padding(.horizontal, 22).frame(minHeight: 52).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }
            .padding(.bottom, 20)
        }
        .background(Color(hex: 0x132A2C).ignoresSafeArea())
        .preferredColorScheme(.dark)
    }
}

/// «Nombre e información»: nombre, portada y tipo
struct ListInfoSheet: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let c: Coll
    var changePhoto: () -> Void
    var renamed: (String) -> Void
    @State private var name = ""
    @State private var album = false
    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                Button(action: changePhoto) {
                    ZStack(alignment: .bottom) {
                        CollCover(c: c, radius: 12).frame(width: 170, height: 170)
                        Text("Cambiar foto").font(.dm(13, .bold)).foregroundColor(T.t1)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Capsule().fill(.black.opacity(0.55))).padding(.bottom, 10)
                    }
                    .shadow(color: .black.opacity(0.4), radius: 12, y: 6)
                }.buttonStyle(.plain)
                .padding(.top, 20)
                VStack(alignment: .leading, spacing: 6) {
                    Text("Nombre").font(.dm(13, .semibold)).foregroundColor(T.t2)
                    TextField("Nombre de la lista", text: $name).font(.dm(18, .bold)).foregroundColor(T.t1)
                        .padding(.horizontal, 14).frame(height: 48)
                        .background(RoundedRectangle(cornerRadius: 12).fill(T.card))
                }
                Toggle(isOn: $album) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Es un álbum").font(.dm(15, .semibold)).foregroundColor(T.t1)
                        Text("Se guarda en Álbumes, con su disco").font(.dm(12.5)).foregroundColor(T.t2)
                    }
                }
                .tint(T.p)
                .padding(14).background(RoundedRectangle(cornerRadius: 12).fill(T.card))
                Text("\(songs(c.tracks.count))" + (c.dur > 0 ? " · " + fmtLong(c.dur) : "") + (c.plays > 0 ? " · \(c.plays) escuchas" : ""))
                    .font(.dm(13)).foregroundColor(T.t3)
                Spacer()
            }
            .padding(.horizontal, 20)
            .background(T.bg.ignoresSafeArea())
            .navigationTitle("Nombre e información")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        if album != c.album { Library.shared.setAlbum(c.key, album) }
                        let n = name.trimmingCharacters(in: .whitespaces)
                        var key = c.key
                        if !n.isEmpty && n != c.name, let nn = Library.shared.renameList(c.key, to: n) { key = nn }
                        dismiss()
                        renamed(key)
                    }.bold()
                }
            }
        }
        .onAppear { name = c.name; album = c.album }
        .preferredColorScheme(.dark)
    }
}

/// Reordenar canciones de una lista
struct ReorderView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let c: Coll
    @State private var tracks: [Track] = []
    @State private var removed: [Track] = []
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
                .onDelete { idx in
                    if !c.special { removed.append(contentsOf: idx.map { tracks[$0] }) }
                    tracks.remove(atOffsets: idx)
                }
            }
            .environment(\.editMode, .constant(.active))
            .navigationTitle(c.special ? "Ordenar" : "Editar lista")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        for t in removed { Library.shared.removeFromList(t.item, list: c.key) }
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
