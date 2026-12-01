import SwiftUI

/// Hoja para elegir lista: añadir (o mover) una o varias canciones.
struct ListsSheet: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let tracks: [Track]
    var move = false
    var onDone: (() -> Void)? = nil
    @State private var newName = ""
    @State private var askNew = false

    var body: some View {
        let all = (app.snap.lists + app.snap.albums).sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        NavigationStack {
            List {
                Section {
                    Button { askNew = true } label: { Label("Nueva lista", systemImage: "plus").foregroundColor(T.pl) }
                    if !move {
                        row(name: AppModel.favs, icon: "heart.fill", tint: T.pink, key: AppModel.favs)
                    }
                }
                Section(move ? "Mover a" : "Añadir a") {
                    if move { row(name: "Sin lista", icon: "tray", tint: T.t2, key: nil) }
                    ForEach(all.filter { $0.key != AppModel.favs }) { c in
                        row(name: c.name, icon: c.album ? "opticaldisc" : "music.note.list", tint: T.p, key: c.key)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(T.bg)
            .navigationTitle(tracks.count == 1 ? tracks[0].song : songs(tracks.count))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } } }
            .alert("Nueva lista", isPresented: $askNew) {
                TextField("Nombre", text: $newName)
                Button("Cancelar", role: .cancel) {}
                Button("Crear") {
                    let n = newName.trimmingCharacters(in: .whitespaces)
                    guard !n.isEmpty else { return }
                    apply(Library.shared.createList(n))
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    func row(name: String, icon: String, tint: Color, key: String?) -> some View {
        let inside = key.map { k in tracks.allSatisfy { $0.lists.contains(k) || $0.item.list == k } } ?? false
        return Button { apply(key) } label: {
            HStack {
                Image(systemName: icon).foregroundColor(tint).frame(width: 26)
                Text(name).foregroundColor(T.t1)
                Spacer()
                if inside && !move { Image(systemName: "checkmark").foregroundColor(T.p) }
            }
        }
    }

    func apply(_ key: String?) {
        let L = Library.shared
        var n = 0
        if move {
            for t in tracks where t.item.list != key {
                if let nid = L.move(t.item, to: key) {
                    Player.shared.relocate(oldId: t.id, newId: nid, newPath: L.root.appendingPathComponent(nid).path)
                    n += 1
                }
            }
            app.toast(n == 1 ? "Movida a «\(L.label(key))»" : "\(n) movidas a «\(L.label(key))»")
        } else if let k = key {
            if k == AppModel.favs && !L.listNames().contains(k) { L.createList(k) }
            for t in tracks where L.addRef(t.item, to: k) { n += 1 }
            app.toast(n == 0 ? "Ya estaban en «\(k)»" : n == 1 ? "Añadida a «\(k)»" : "\(n) añadidas a «\(k)»")
        }
        app.reload()
        onDone?()
        dismiss()
    }
}

/// Elegir canciones de tu biblioteca para añadirlas a una lista (búsqueda + varias a la vez).
struct SongPicker: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let list: String
    @State private var q = ""
    @State private var chosen: Set<String> = []

    var body: some View {
        let inList = Set(app.snap.byKey[list]?.tracks.map { $0.id } ?? [])
        let n = Engine.norm(q.trimmingCharacters(in: .whitespaces))
        let all = app.snap.all
            .filter { !inList.contains($0.id) }
            .filter { n.isEmpty || Engine.norm($0.item.title).contains(n) || Engine.norm($0.artist).contains(n) || Engine.norm($0.item.list).contains(n) }
            .sorted { $0.added > $1.added }
        NavigationStack {
            VStack(spacing: 0) {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundColor(T.t2)
                    TextField("", text: $q, prompt: Text("Buscar en tu música").foregroundColor(T.t3))
                        .foregroundColor(T.t1).autocorrectionDisabled()
                    if !q.isEmpty { Button { q = "" } label: { Image(systemName: "xmark.circle.fill").foregroundColor(T.t3) } }
                }
                .padding(.horizontal, 14).frame(height: 44)
                .background(Capsule().fill(Color.white.opacity(0.09)))
                .padding(.horizontal, 16).padding(.vertical, 8)
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(all.prefix(400)) { t in
                            TrackRow(t: t, selected: chosen.contains(t.id), onTap: { toggle(t) }, onMore: { toggle(t) })
                        }
                        if all.isEmpty {
                            Text(n.isEmpty ? "Ya tienes aquí todas tus canciones." : "Nada con «\(q)».").font(.dm(14)).foregroundColor(T.t2).padding(24)
                        }
                    }.padding(.bottom, 40)
                }
            }
            .background(T.bg.ignoresSafeArea())
            .navigationTitle("Añadir a «\(list)»")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(chosen.isEmpty ? "Añadir" : "Añadir (\(chosen.count))") {
                        var k = 0
                        for id in chosen { if let t = app.snap.byId[id], Library.shared.addRef(t.item, to: list) { k += 1 } }
                        app.toast(k == 1 ? "1 canción añadida" : "\(k) canciones añadidas")
                        app.reload()
                        dismiss()
                    }.disabled(chosen.isEmpty).fontWeight(.bold)
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    func toggle(_ t: Track) { if chosen.contains(t.id) { chosen.remove(t.id) } else { chosen.insert(t.id) } }
}

/// Guardar algo que suena desde internet (búsqueda, Spotify, nuevas del Mix…) sin salir del reproductor.
struct SaveStreamSheet: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    let q: Player.QItem
    var onSaved: () -> Void
    @State private var cloud = AppModel.shared.nube
    @State private var newName = ""
    @State private var askNew = false

    var body: some View {
        let all = (app.snap.lists + app.snap.albums).filter { !MixStore.isTemp($0.key) }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        NavigationStack {
            List {
                Section {
                    Picker("", selection: $cloud) {
                        Text("Sin descargar").tag(true)
                        Text("Descargar").tag(false)
                    }.pickerStyle(.segmented)
                }
                Section {
                    Button { askNew = true } label: { Label("Nueva lista", systemImage: "plus").foregroundColor(T.pl) }
                    row("Descubiertas", icon: "sparkles", key: "Descubiertas")
                    row(AppModel.favs, icon: "heart.fill", key: AppModel.favs)
                }
                Section("Guardar en") {
                    ForEach(all.filter { $0.key != AppModel.favs && $0.key != "Descubiertas" }) { c in
                        row(c.name, icon: c.album ? "opticaldisc" : "music.note.list", key: c.key)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(T.bg)
            .navigationTitle(Engine.song(q.title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } } }
            .alert("Nueva lista", isPresented: $askNew) {
                TextField("Nombre", text: $newName)
                Button("Cancelar", role: .cancel) {}
                Button("Crear") {
                    let n = newName.trimmingCharacters(in: .whitespaces)
                    guard !n.isEmpty else { return }
                    save(Library.shared.createList(n))
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    func row(_ name: String, icon: String, key: String) -> some View {
        Button { save(key) } label: {
            HStack {
                Image(systemName: icon).foregroundColor(key == AppModel.favs ? T.pink : T.p).frame(width: 26)
                Text(name).foregroundColor(T.t1)
            }
        }
    }

    func save(_ list: String?) {
        var artist = "", title = q.title
        if let qq = q.query, let bar = qq.firstIndex(of: "|") {
            artist = String(qq[..<bar]); title = String(qq[qq.index(after: bar)...])
        }
        let full = q.vid != nil || artist.isEmpty ? q.title : "\(artist) - \(title)"
        if cloud {
            _ = Library.shared.addCloud(title: full, cover: q.cover, videoId: q.vid, list: list, secs: Player.shared.duration)
            app.reload()
            app.toast("Guardada en «\(list ?? "Tu música")» ☁")
        } else {
            if let v = q.vid { _ = Downloader.shared.add(videoId: v, title: full, list: list, cover: q.cover) }
            else { _ = Downloader.shared.add(query: (title, artist.isEmpty ? nil : artist), title: full, list: list, cover: q.cover) }
            app.toast("Descargando en «\(list ?? "Tu música")»")
        }
        onSaved()
        dismiss()
    }
}
