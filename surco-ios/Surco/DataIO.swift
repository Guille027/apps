import SwiftUI
import UniformTypeIdentifiers

/// «Exportar / importar tus datos»: listas (con sus canciones), favoritas e historial en un archivo
/// «Surco-datos-….json» que entienden Surco del iPhone, del Android y del PC.
/// Las canciones van por su nombre: al importar se juntan con las que ya tienes; las que falten
/// se guardan «sin descargar» en su lista.
enum DataIO {
    static func key(_ artist: String?, _ song: String) -> String { Explore.norm(artist ?? "") + "|" + Explore.norm(song) }

    /// Crea el archivo y devuelve dónde está (para compartirlo)
    static func export() -> (URL, Int, Int)? {
        let snap = Engine.build()
        let L = Library.shared
        var songs: [String: Any] = [:]
        var idToKey: [String: String] = [:]
        func keyOf(_ t: Track) -> String {
            if let k = idToKey[t.id] { return k }
            let k = "s\(idToKey.count + 1)"
            idToKey[t.id] = k
            var o: [String: Any] = ["song": t.song, "artist": t.artist ?? ""]
            if t.item.cloud, let c = L.cloudSong(t.id) {
                if let v = c.videoId { o["video"] = v }
                if let cv = c.cover { o["cover"] = cv }
            }
            if t.dur > 0 { o["secs"] = Int(t.dur) }
            songs[k] = o
            return k
        }
        var lists: [[String: Any]] = []
        for c in snap.lists + snap.albums where !c.special && !MixStore.isTemp(c.key) {
            lists.append(["name": c.name, "album": c.album, "songs": c.tracks.map(keyOf)])
        }
        let (stats, pairs, days) = PlayLog.shared.snapshot()
        for t in snap.all where stats[t.id] != nil { _ = keyOf(t) }
        var tt: [String: Any] = [:]
        for (id, s) in stats { if let k = idToKey[id] { tt[k] = [s.plays, s.last, s.skips, s.first, s.hours, s.ms] as [Any] } }
        var xx: [String: Int] = [:]
        for (k, v) in pairs {
            let ab = k.components(separatedBy: ">")
            if ab.count == 2, let a = idToKey[ab[0]], let b = idToKey[ab[1]] { xx["\(a)>\(b)"] = v }
        }
        var dd: [String: Any] = [:]
        for (k, v) in days { dd[k] = [v.plays, v.ms] as [Any] }
        let df = ISO8601DateFormatter()
        let out: [String: Any] = ["surco": 1, "from": "ios", "date": df.string(from: Date()), "songs": songs, "lists": lists,
                                  "history": ["t": tt, "x": xx, "d": dd]]
        guard let data = try? JSONSerialization.data(withJSONObject: out) else { return nil }
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Surco-datos-\(f.string(from: Date())).json")
        do { try data.write(to: url, options: .atomic) } catch { return nil }
        return (url, lists.count, songs.count)
    }

    /// Junta los datos del archivo con los tuyos. Devuelve (listas, ya estaban, nuevas sin descargar)
    static func importFile(_ url: URL) throws -> (Int, Int, Int) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let data = try Data(contentsOf: url)
        guard let o = try JSONSerialization.jsonObject(with: data) as? [String: Any], (o["surco"] as? Int ?? 0) >= 1 else {
            throw NSError(domain: "Surco", code: 1, userInfo: [NSLocalizedDescriptionKey: "No es un archivo de datos de Surco"])
        }
        let L = Library.shared
        let snap = Engine.build()
        var mine: [String: Track] = [:], bySong: [String: Track] = [:]
        for t in snap.all {
            let k = key(t.artist, t.song)
            if let p = mine[k], !(p.item.cloud && !t.item.cloud) { } else { mine[k] = t }
            let ks = Explore.norm(t.song)
            if bySong[ks] == nil { bySong[ks] = t }
        }
        let songs = o["songs"] as? [String: [String: Any]] ?? [:]
        var nLists = 0, placed = 0, added = 0
        for l in o["lists"] as? [[String: Any]] ?? [] {
            guard let raw = l["name"] as? String, !raw.trimmingCharacters(in: .whitespaces).isEmpty else { continue }
            let name = L.createList(raw, album: l["album"] as? Bool ?? false)
            nLists += 1
            for sk in l["songs"] as? [String] ?? [] {
                guard let so = songs[sk], let song = so["song"] as? String else { continue }
                let artist = so["artist"] as? String ?? ""
                var t = mine[key(artist, song)]
                if t == nil && artist.isEmpty { t = bySong[Explore.norm(song)] }
                if let t = t {
                    if t.item.list == name || t.lists.contains(name) { continue }
                    if L.addRef(t.item, to: name) { t.lists.append(name); placed += 1 }
                } else {
                    let title = artist.isEmpty ? song : "\(artist) - \(song)"
                    _ = L.addCloud(title: title, cover: so["cover"] as? String, videoId: so["video"] as? String, list: name, secs: Double(so["secs"] as? Int ?? 0))
                    added += 1
                }
            }
        }
        // historial: cada canción se busca ya con todo lo importado
        if let h = o["history"] as? [String: Any] {
            let now = Engine.build()
            var byKey: [String: String] = [:]
            for t in now.all { let k = key(t.artist, t.song); if byKey[k] == nil || !t.item.cloud { byKey[k] = t.id } }
            var map: [String: String] = [:]
            for (k, so) in songs { if let id = byKey[key(so["artist"] as? String, so["song"] as? String ?? "")] { map[k] = id } }
            // los días cuentan enteros aunque la canción no esté aquí
            PlayLog.shared.merge(h) { map[$0] }
        }
        return (nLists, placed, added)
    }
}

/// Tarjeta de Ajustes: exportar / importar
struct DataCard: View {
    @EnvironmentObject var app: AppModel
    @State private var share: URL?
    @State private var picking = false
    @State private var confirmImport = false
    @State private var busy = false
    @State private var result: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Tus datos").font(.dm(15, .semibold)).foregroundColor(T.t1)
            Text("Listas, favoritas e historial en un archivo para pasarlos a otro móvil, al Android o al PC. Las canciones que falten allí se guardan sin descargar.")
                .font(.dm(12.5)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 10) {
                Button {
                    busy = true
                    Task.detached {
                        let r = DataIO.export()
                        await MainActor.run {
                            busy = false
                            if let r = r { result = "\(r.1) listas y \(r.2) canciones, con tu historial."; share = r.0 }
                            else { app.toast("No se pudo exportar") }
                        }
                    }
                } label: {
                    Text(busy ? "Preparando…" : "Exportar").font(.dm(14, .bold)).foregroundColor(T.bg)
                        .frame(maxWidth: .infinity).padding(.vertical, 10).background(Capsule().fill(T.mint))
                }.buttonStyle(.plain).disabled(busy)
                Button { confirmImport = true } label: {
                    Text("Importar").font(.dm(14, .bold)).foregroundColor(T.t1)
                        .frame(maxWidth: .infinity).padding(.vertical, 10).background(Capsule().fill(Color.white.opacity(0.12)))
                }.buttonStyle(.plain).disabled(busy)
            }
        }
        .padding(16).cardBg(16)
        .sheet(item: Binding(get: { share.map { ShareURL(url: $0) } }, set: { if $0 == nil { share = nil } })) { s in
            ActivitySheet(items: [s.url]).ignoresSafeArea()
        }
        .alert("Importar datos", isPresented: $confirmImport) {
            Button("Elegir archivo") { picking = true }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Elige un archivo «Surco-datos-….json». Se añaden sus listas y su historial a lo que ya tienes (no se borra nada). Impórtalo una sola vez para no duplicar escuchas.")
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.json, .plainText, .data]) { r in
            guard case .success(let url) = r else { return }
            busy = true
            Task.detached {
                do {
                    let (nl, placed, added) = try DataIO.importFile(url)
                    await MainActor.run {
                        busy = false
                        app.reload()
                        result = "\(nl) listas · \(placed) canciones que ya tenías colocadas · \(added) guardadas sin descargar. El historial se ha sumado al tuyo."
                        app.toast("Datos importados")
                    }
                } catch {
                    await MainActor.run { busy = false; app.toast("No se pudo importar: \(error.localizedDescription)") }
                }
            }
        }
        .overlay(alignment: .bottomLeading) {
            if let r = result {
                Text(r).font(.dm(11.5)).foregroundColor(T.pl).padding(.horizontal, 16).padding(.bottom, 4).offset(y: 22)
                    .onTapGesture { result = nil }
            }
        }
        .padding(.bottom, result == nil ? 0 : 22)
    }
}

struct ShareURL: Identifiable { let url: URL; var id: String { url.path } }

struct ActivitySheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: items, applicationActivities: nil) }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}
