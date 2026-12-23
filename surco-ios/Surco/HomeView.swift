import SwiftUI

struct HomeView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var dl = Downloader.shared

    var greeting: String {
        let h = Calendar.current.component(.hour, from: Date())
        return h < 6 ? "BUENAS NOCHES" : h < 13 ? "BUENOS DÍAS" : h < 21 ? "BUENAS TARDES" : "BUENAS NOCHES"
    }

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    topBar
                    // cuando queda poco para que caduque la app, también se avisa en Inicio
                    if let l = Expiry.left(), l < 86400 * 1.5 { ExpiryCard().padding(.horizontal, 18).padding(.bottom, 10) }
                    if !app.loaded {
                        Text("Cargando tu música…").font(.dm(15)).foregroundColor(T.t2).padding(20)
                    } else if app.snap.all.isEmpty {
                        EmptyCard(title: "Aún no hay música",
                                  text: "Descarga canciones de YouTube con el botón de arriba, o pásate tu música desde el Android o el ordenador: aparecerá aquí sola.",
                                  button: "Pasar mi música") { ui.showImport = true }
                            .padding(18)
                    } else {
                        sections
                    }
                }
                .padding(.bottom, 170)
            }
            .refreshable { app.reload() }
        }
    }

    /// Arriba, como en Spotify: tu inicial, los filtros y las descargas
    var topBar: some View {
        HStack(spacing: 8) {
            Button { ui.tab = 3 } label: {
                Text("G").font(.dm(16, .bold)).foregroundColor(.white)
                    .frame(width: 38, height: 38)
                    .background(Circle().fill(LinearGradient(colors: [T.warm, T.p], startPoint: .topLeading, endPoint: .bottomTrailing)))
            }.buttonStyle(.plain)
            chip(0, "Todo")
            chip(1, "Música")
            chip(2, "Vídeos")
            Spacer(minLength: 0)
            ZStack(alignment: .topTrailing) {
                Button { ui.push(.downloads(nil)) } label: {
                    Image(systemName: "arrow.down.circle").font(.system(size: 22, weight: .medium)).foregroundColor(T.t1).frame(width: 38, height: 38)
                }.buttonStyle(.plain)
                if dl.activeCount > 0 {
                    Text("\(dl.activeCount)").font(.dm(10, .bold)).foregroundColor(T.bg)
                        .padding(4).background(Circle().fill(T.warm)).offset(x: 2, y: -2)
                }
            }
        }
        .padding(.horizontal, 16).padding(.top, 10)
    }

    func chip(_ i: Int, _ t: String) -> some View {
        Button { app.filter = i } label: {
            Text(t).font(.dm(14.5, .semibold))
                .foregroundColor(app.filter == i ? T.bg : T.t1)
                .padding(.horizontal, 16).frame(height: 34)
                .background(Capsule().fill(app.filter == i ? T.mint : Color.white.opacity(0.1)))
        }.buttonStyle(.plain)
    }

    func oldChip(_ i: Int, _ t: String, _ icon: String, _ a: Color, _ b: Color) -> some View {
        Button { app.filter = i } label: {
            HStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 15, weight: .bold))
                Text(t).font(.dm(16, .bold))
            }
            .foregroundColor(.white.opacity(app.filter == i ? 1 : 0.75))
            .frame(maxWidth: .infinity).frame(height: 48)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(LinearGradient(colors: [a, b], startPoint: .topLeading, endPoint: .bottomTrailing)).opacity(app.filter == i ? 1 : 0.7))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.white.opacity(app.filter == i ? 0.85 : 0), lineWidth: 2.5))
        }.buttonStyle(.plain)
    }

    @ViewBuilder var sections: some View {
        let s = app.snap, f = app.filter
        let quick = Array((Engine.quick(s, f) + (f == 2 ? [] : Array(s.mixes.prefix(2)))).prefix(8))
        if !quick.isEmpty {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(quick) { c in
                    Button { ui.push(.coll(c.key)) } label: {
                        HStack(spacing: 0) {
                            CollCover(c: c, radius: 0).frame(width: 64, height: 64)
                            Text(c.name).font(.dm(14.5, .bold)).foregroundColor(T.t1).lineLimit(2).multilineTextAlignment(.leading).padding(.horizontal, 12)
                            Spacer(minLength: 0)
                        }
                        .frame(height: 64)
                        .background(Color.white.opacity(0.07))
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }.buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 18).padding(.top, 18)
        }
        let mine = s.lists.filter { !$0.special && !MixStore.isTemp($0.key) && !$0.tracks.isEmpty }
            .sorted { $0.last != $1.last ? $0.last > $1.last : $0.created > $1.created }
        if !mine.isEmpty && f != 2 {
            SectionTitle(title: "Tus listas", action: "Biblioteca") { ui.tab = 2 }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(mine.prefix(12)) { c in
                        Button { ui.push(.coll(c.key)) } label: { CollCard(c: c, size: 150, sub: "Gille · " + songs(c.tracks.count)) }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 18)
            }
        }
        if f != 2 && !s.mixes.isEmpty {
            SectionTitle(title: "Hechos para ti")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(s.mixes) { m in
                        Button { ui.push(.coll(m.key)) } label: { CollCard(c: m, size: 150) }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 18)
            }
        }
        if f != 2 && !s.artists.isEmpty { ReleasesCard().onAppear { Releases.shared.refresh(s) } }
        if f != 2 { discoverRow }
        if let rec = Engine.recommend(s, f) {
            let hr = Calendar.current.component(.hour, from: Date())
            SectionTitle(title: hr < 6 ? "Para esta madrugada" : hr < 13 ? "Para esta mañana" : hr < 21 ? "Para esta tarde" : "Recomendado esta noche")
            feature(rec)
        }
        let recent = Engine.recent(s, f)
        if !recent.isEmpty {
            SectionTitle(title: "Vuelve a escuchar", action: "Biblioteca") { ui.tab = 2 }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(recent) { c in
                        Button { ui.push(.coll(c.key)) } label: { CollCard(c: c, size: 124, sub: (c.album ? "Álbum" : "Lista") + " · " + songs(c.tracks.count)) }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 18)
            }
        }
        trackSection("Lo que más pones", Engine.favourites(s, f))
        trackSection("Hace tiempo que no suenan", Engine.forgotten(s, f))
        let added = Engine.added(s, f)
        if !added.isEmpty {
            SectionTitle(title: "Añadidas hace poco", action: "Ver todo") { ui.push(.coll(Library.ALL)) }
            ForEach(Array(added.enumerated()), id: \.element.id) { i, t in
                TrackRow(t: t, onTap: { app.play(added, start: i, label: "Añadidas hace poco", source: nil) }, onMore: { trackMenu(t, from: nil) })
            }
        }
    }

    @ViewBuilder func trackSection(_ title: String, _ list: [Track]) -> some View {
        if !list.isEmpty {
            SectionTitle(title: title)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { i, t in
                        Button { app.play(list, start: i, label: title, source: nil) } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                TrackThumb(t: t, size: 124)
                                Text(t.song).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 4)
                                Text(t.artist ?? Library.shared.label(t.item.list)).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                            }.frame(width: 124, alignment: .leading)
                        }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 18)
            }
        }
    }

    func feature(_ rec: Engine.Rec) -> some View {
        Button { ui.push(.coll(rec.coll.key)) } label: {
            HStack(spacing: 14) {
                CollCover(c: rec.coll, radius: 12).frame(width: 92, height: 92)
                VStack(alignment: .leading, spacing: 5) {
                    Text(rec.kicker).font(.dm(11, .bold)).kerning(1.2).foregroundColor(.white.opacity(0.85))
                    Text(rec.title).font(.dm(17, .bold)).foregroundColor(.white).lineLimit(2).multilineTextAlignment(.leading)
                    Text(rec.sub).font(.dm(13)).foregroundColor(.white.opacity(0.8)).lineLimit(2).multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Button { app.playColl(rec.coll, shuffle: false) } label: {
                    Image(systemName: "play.fill").foregroundColor(T.bg).frame(width: 46, height: 46).background(Circle().fill(T.mint))
                }.buttonStyle(.plain)
            }
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(LinearGradient(colors: [Color(hex: 0x1F6F69), Color(hex: 0x3E8F86), T.warm], startPoint: .topLeading, endPoint: .bottomTrailing)))
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 18)
    }

    var discoverRow: some View {
        VStack(alignment: .leading, spacing: 0) {
            SectionTitle(title: "Descubre algo nuevo", action: "Ver todo") { ui.tab = 1 }
            Button { ui.push(.albumSearch("")) } label: {
                HStack(spacing: 12) {
                    Image(systemName: "magnifyingglass").foregroundColor(T.pl)
                    Text("Busca cualquier álbum o artista").font(.dm(16)).foregroundColor(T.t2)
                    Spacer()
                }
                .padding(.horizontal, 18).frame(height: 52)
                .overlay(Capsule().stroke(T.stroke, lineWidth: 1.2))
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 18)
            if let items = app.discover?.items, !items.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) {
                        ForEach(items.prefix(10), id: \.uid) { r in
                            Button { ui.push(.album(r)) } label: { RecCard(r: r, size: 132) }.buttonStyle(.plain)
                        }
                    }.padding(.horizontal, 18).padding(.top, 14)
                }
            }
        }
    }
}

struct RecCard: View {
    let r: Discover.Rec
    var size: CGFloat = 140
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            AsyncCover(key: r.cover ?? r.pic) { LetterTile(key: r.name, name: r.name, radius: 12) }
                .frame(width: size, height: size).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            Text(r.album ?? r.name).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 5)
            Text(r.album != nil ? r.name : (r.info ?? "")).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
            if let b = r.because { Text("Como \(b)").font(.dm(11.5)).foregroundColor(T.t3).lineLimit(1) }
        }
        .frame(width: size, alignment: .leading)
    }
}

/// Menú de una canción (compartido)
@MainActor
func trackMenu(_ t: Track, from: Coll?) {
    let app = AppModel.shared, ui = UiState.shared
    var items: [ActionItem] = [
        ActionItem(title: "Reproducir a continuación") { app.enqueue(t, next: true) },
        ActionItem(title: "Añadir a la cola") { app.enqueue(t, next: false) },
    ]
    for l in t.lists where l != from?.key {
        if app.snap.byKey[l] != nil { items.append(ActionItem(title: "Ir a «\(l)»") { ui.push(.coll(l)) }) }
    }
    if let k = t.artistKey, app.snap.byKey["artist:" + k] != nil {
        items.append(ActionItem(title: "Ir al artista") { ui.push(.coll("artist:" + k)) })
    }
    items.append(ActionItem(title: "Añadir a una lista…") { addToListMenu(t) })
    items.append(ActionItem(title: "Mover a otra lista…") { moveMenu(t) })
    if let f = from, !f.special, t.lists.contains(f.key) {
        items.append(ActionItem(title: "Quitar de «\(f.name)»") {
            Library.shared.removeFromList(t.item, list: f.key); app.reload()
        })
    }
    items.append(ActionItem(title: t.item.cloud ? "Quitar de Surco" : "Borrar del iPhone", role: .destructive) {
        ui.actions("¿Borrar «\(t.song)»?", [ActionItem(title: "Borrar", role: .destructive) {
            Library.shared.delete(t.item); app.reload(); app.toast("Borrada")
        }])
    })
    ui.actions(t.song, items)
}

@MainActor
func addToListMenu(_ t: Track) {
    let app = AppModel.shared, ui = UiState.shared
    let all = (app.snap.lists + app.snap.albums).sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    var items = all.map { c in
        ActionItem(title: (c.album ? "Álbum · " : "") + c.name) {
            let ok = Library.shared.addRef(t.item, to: c.key)
            app.toast(ok ? "Añadida a «\(c.name)»" : "Ya estaba en «\(c.name)»"); app.reload()
        }
    }
    items.insert(ActionItem(title: "Nueva lista…") {
        ui.prompt("Nueva lista", placeholder: "Nombre") { n in
            guard !n.isEmpty else { return }
            let k = Library.shared.createList(n); _ = Library.shared.addRef(t.item, to: k); app.reload(); app.toast("Añadida a «\(k)»")
        }
    }, at: 0)
    ui.actions("Añadir a…", items)
}

@MainActor
func moveMenu(_ t: Track) {
    let app = AppModel.shared, ui = UiState.shared
    let all = (app.snap.lists + app.snap.albums).filter { $0.key != t.item.list }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    var items = all.map { c in
        ActionItem(title: (c.album ? "Álbum · " : "") + c.name) {
            if let nid = Library.shared.move(t.item, to: c.key) {
                Player.shared.relocate(oldId: t.id, newId: nid, newPath: Library.shared.root.appendingPathComponent(nid).path)
            }
            app.reload(); app.toast("Movida a «\(c.name)»")
        }
    }
    if t.item.list != nil {
        items.append(ActionItem(title: "Sin lista") { _ = Library.shared.move(t.item, to: nil); app.reload() })
    }
    ui.actions("Mover a…", items)
}
