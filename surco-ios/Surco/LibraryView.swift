import SwiftUI

struct LibraryView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @AppStorage("lib_section") var section = 0
    @AppStorage("lib_sort") var sort = 0   // 0 recientes, 1 nombre, 2 más escuchadas

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Text("Biblioteca").font(.dm(30, .bold)).foregroundColor(T.t1)
                        Spacer()
                        RoundIcon(system: "magnifyingglass", size: 44) { ui.push(.search) }
                        Menu {
                            Button { newList() } label: { Label(section == 0 ? "Nueva lista" : "Nuevo álbum", systemImage: "plus") }
                            Button { ui.push(.spotify("")) } label: { Label("Importar de Spotify", systemImage: "square.and.arrow.down") }
                            Button { ui.showImport = true } label: { Label("Pasar mi música", systemImage: "arrow.down.doc") }
                        } label: {
                            Image(systemName: "plus").font(.system(size: 44 * 0.38, weight: .semibold)).foregroundColor(T.t1)
                                .frame(width: 44, height: 44).background(Circle().fill(T.card)).overlay(Circle().stroke(T.stroke, lineWidth: 1))
                        }
                    }
                    .padding(.horizontal, 20).padding(.top, 12)
                    HStack(spacing: 10) {
                        seg(0, "Listas", app.snap.lists.count)
                        seg(1, "Álbumes", app.snap.albums.count)
                        Spacer()
                        Menu {
                            Picker("Ordenar", selection: $sort) {
                                Text("Recientes").tag(0); Text("Nombre").tag(1); Text("Más escuchadas").tag(2)
                            }
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "arrow.up.arrow.down")
                                Text(["Recientes", "Nombre", "Más escuchadas"][sort])
                            }.font(.dm(13, .medium)).foregroundColor(T.t2)
                        }
                    }
                    .padding(.horizontal, 18).padding(.top, 16)
                    if section == 0 { lists } else { albums }
                    Button { ui.showImport = true } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "arrow.down.doc").foregroundColor(T.pl)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Pasar mi música").font(.dm(15, .semibold)).foregroundColor(T.t1)
                                Text("Desde el Android, el ordenador, iCloud o Drive").font(.dm(12.5)).foregroundColor(T.t2)
                            }
                            Spacer()
                            Image(systemName: "chevron.right").foregroundColor(T.t3)
                        }
                        .padding(16).cardBg(16)
                    }
                    .buttonStyle(.plain)
                    .padding(.horizontal, 18).padding(.top, 22)
                }
                .padding(.bottom, 170)
            }
            .refreshable { app.reload() }
        }
    }

    func seg(_ i: Int, _ t: String, _ n: Int) -> some View {
        Button { section = i } label: {
            Text("\(t) · \(n)").font(.dm(14.5, .semibold))
                .foregroundColor(section == i ? T.bg : T.t1)
                .padding(.horizontal, 16).frame(height: 38)
                .background(Capsule().fill(section == i ? T.mint : T.card))
                .overlay(Capsule().stroke(section == i ? .clear : T.stroke))
        }.buttonStyle(.plain)
    }

    func sorted(_ c: [Coll]) -> [Coll] {
        switch sort {
        case 1: return c.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        case 2: return c.sorted { $0.plays != $1.plays ? $0.plays > $1.plays : $0.last > $1.last }
        default: return c.sorted { max($0.last, $0.created * 1000) > max($1.last, $1.created * 1000) }
        }
    }

    var lists: some View {
        VStack(spacing: 0) {
            collRow(app.snap.everything)
            if !app.snap.loose.tracks.isEmpty { collRow(app.snap.loose) }
            ForEach(sorted(app.snap.lists)) { c in collRow(c) }
            if app.snap.lists.isEmpty {
                Text("Crea una lista con el botón +, o descarga canciones en una lista nueva.").font(.dm(14)).foregroundColor(T.t2).padding(20)
            }
        }.padding(.top, 10)
    }

    func collRow(_ c: Coll) -> some View {
        Button { ui.push(.coll(c.key)) } label: {
            HStack(spacing: 14) {
                CollCover(c: c, radius: 8).frame(width: 58, height: 58)
                VStack(alignment: .leading, spacing: 3) {
                    Text(c.name).font(.dm(16, .semibold)).foregroundColor(T.t1).lineLimit(1)
                    Text((c.special ? "Colección" : c.album ? "Álbum" : "Lista") + " · " + songs(c.tracks.count)).font(.dm(13)).foregroundColor(T.t2)
                }
                Spacer()
            }
            .padding(.horizontal, 18).padding(.vertical, 7)
            .contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    @ViewBuilder var albums: some View {
        let fs = Folders.load()
        let inFolder = Set(fs.map.values.flatMap { $0 })
        let loose = sorted(app.snap.albums.filter { !inFolder.contains($0.key) })
        let cols = [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)]
        LazyVGrid(columns: cols, alignment: .leading, spacing: 18) {
            ForEach(fs.order, id: \.self) { f in
                Button { ui.push(.folder(f)) } label: { FolderCell(name: f, keys: fs.map[f] ?? []) }.buttonStyle(.plain)
                    .contextMenu {
                        Button("Cambiar nombre") { renameFolder(f) }
                        Button("Borrar carpeta", role: .destructive) { var x = Folders.load(); x.remove(f); x.save(); app.version += 1 }
                    }
            }
            ForEach(loose) { c in
                Button { ui.push(.coll(c.key)) } label: { AlbumCell(c: c) }.buttonStyle(.plain)
                    .contextMenu { Button("Mover a una carpeta…") { folderChooser(c) } }
            }
        }
        .padding(.horizontal, 18).padding(.top, 16)
        .id(app.version)
        Button { newFolder(nil) } label: {
            Label("Nueva carpeta", systemImage: "folder.badge.plus").font(.dm(14, .semibold)).foregroundColor(T.pl)
        }.padding(.horizontal, 20).padding(.top, 14)
        if app.snap.albums.isEmpty {
            Text("Los álbumes que descargues desde Descubrir aparecen aquí. También puedes pasar una lista a Álbumes desde su menú.").font(.dm(14)).foregroundColor(T.t2).padding(20)
        }
    }

    func newList() {
        ui.prompt(section == 0 ? "Nueva lista" : "Nuevo álbum", placeholder: "Nombre") { n in
            guard !n.isEmpty else { return }
            let k = Library.shared.createList(n, album: section == 1)
            app.reload()
            ui.push(.coll(k))
        }
    }

    func renameFolder(_ f: String) {
        ui.prompt("Cambiar nombre", initial: f) { n in
            guard !n.isEmpty else { return }
            var x = Folders.load(); x.rename(f, to: n); x.save(); app.version += 1
        }
    }
}

struct AlbumCell: View {
    let c: Coll
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Vinyl(label: T.pair(for: c.key).1).frame(width: g.size.width * 0.92, height: g.size.width * 0.92).offset(x: g.size.width * 0.12)
                    CollCover(c: c, radius: 8).frame(width: g.size.width * 0.88, height: g.size.width * 0.88)
                        .shadow(color: .black.opacity(0.35), radius: 8, y: 4)
                }
            }
            .aspectRatio(1.04, contentMode: .fit)
            Text(c.name).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1)
            Text(songs(c.tracks.count)).font(.dm(12.5)).foregroundColor(T.t2)
        }
    }
}

struct FolderCell: View {
    @EnvironmentObject var app: AppModel
    let name: String
    let keys: [String]
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            GeometryReader { g in
                let s = g.size.width
                ZStack {
                    RoundedRectangle(cornerRadius: 14, style: .continuous).fill(T.card)
                    let cs = keys.prefix(4).compactMap { app.snap.byKey[$0] }
                    LazyVGrid(columns: [GridItem(.fixed(s * 0.4)), GridItem(.fixed(s * 0.4))], spacing: s * 0.04) {
                        ForEach(cs) { c in CollCover(c: c, radius: 6).frame(width: s * 0.4, height: s * 0.4) }
                    }
                    if cs.isEmpty { Image(systemName: "folder.fill").font(.system(size: s * 0.3)).foregroundColor(T.p) }
                }
            }
            .aspectRatio(1.04, contentMode: .fit)
            HStack(spacing: 5) {
                Image(systemName: "folder.fill").font(.system(size: 12)).foregroundColor(T.pl)
                Text(name).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1)
            }
            Text(keys.count == 1 ? "1 álbum" : "\(keys.count) álbumes").font(.dm(12.5)).foregroundColor(T.t2)
        }
    }
}

struct FolderView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let name: String
    var body: some View {
        let keys = Folders.load().map[name] ?? []
        let cs = keys.compactMap { app.snap.byKey[$0] }
        ZStack {
            GlowBg()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    BackBar(title: name)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], alignment: .leading, spacing: 18) {
                        ForEach(cs) { c in
                            Button { ui.push(.coll(c.key)) } label: { AlbumCell(c: c) }.buttonStyle(.plain)
                                .contextMenu {
                                    Button("Sacar de la carpeta") { var x = Folders.load(); x.take(c.key); x.save(); app.version += 1 }
                                }
                        }
                    }
                    .padding(18)
                    if cs.isEmpty { Text("Carpeta vacía. Mantén pulsado un álbum para moverlo aquí.").font(.dm(14)).foregroundColor(T.t2).padding(20) }
                }
                .padding(.bottom, 170)
                .id(app.version)
            }
        }
    }
}

/// Carpetas para organizar álbumes
struct Folders {
    var map: [String: [String]]
    var order: [String]
    static func load() -> Folders {
        let s = Library.shared.state
        var o = s.folderOrder.filter { s.folders[$0] != nil }
        for k in s.folders.keys.sorted() where !o.contains(k) { o.append(k) }
        return Folders(map: s.folders, order: o)
    }
    func save() { Library.shared.setFolders(map, order: order) }
    mutating func remove(_ f: String) { map[f] = nil; order.removeAll { $0 == f } }
    mutating func take(_ key: String) { for k in map.keys { map[k]?.removeAll { $0 == key } } }
    mutating func put(_ key: String, in f: String) {
        take(key)
        if map[f] == nil { map[f] = []; order.append(f) }
        map[f]!.append(key)
    }
    mutating func rename(_ f: String, to n: String) {
        guard let v = map.removeValue(forKey: f) else { return }
        map[n] = v
        order = order.map { $0 == f ? n : $0 }
    }
}

@MainActor
func folderChooser(_ c: Coll) {
    let ui = UiState.shared, app = AppModel.shared
    let fs = Folders.load()
    var items = fs.order.map { f in ActionItem(title: f) { var x = Folders.load(); x.put(c.key, in: f); x.save(); app.version += 1; app.toast("Movido a «\(f)»") } }
    items.insert(ActionItem(title: "Nueva carpeta…") { newFolder(c) }, at: 0)
    if fs.map.values.contains(where: { $0.contains(c.key) }) {
        items.append(ActionItem(title: "Sacar de la carpeta") { var x = Folders.load(); x.take(c.key); x.save(); app.version += 1 })
    }
    ui.actions("Mover «\(c.name)» a…", items)
}

@MainActor
func newFolder(_ c: Coll?) {
    UiState.shared.prompt("Nueva carpeta", placeholder: "Nombre") { n in
        guard !n.isEmpty else { return }
        var x = Folders.load()
        if x.map[n] == nil { x.map[n] = []; x.order.append(n) }
        if let c = c { x.put(c.key, in: n) }
        x.save()
        AppModel.shared.version += 1
    }
}
