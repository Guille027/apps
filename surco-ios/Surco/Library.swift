import Foundation
import AVFoundation
import UIKit

/// Un archivo de música/vídeo de la biblioteca.
struct Item: Hashable {
    let id: String          // ruta relativa: "Listas/Gym/Artista - Canción.mp3"
    let url: URL
    let title: String       // nombre del archivo sin extensión
    let list: String?       // carpeta (lista) o nil si está suelta
    let added: Date
    let isAudio: Bool
    let size: Int64
    var cloud = false       // canción «en la nube»: no está en el móvil, suena desde YouTube
}

/// Canción guardada sin descargar.
struct CloudSong: Codable, Hashable {
    var id: String              // "nube:…"
    var title: String           // "Artista - Canción"
    var cover: String?
    var videoId: String?
    var list: String?           // su lista principal (como la carpeta de un archivo)
    var added: Double
    var secs: Double = 0

    static func makeId(videoId: String?, title: String) -> String {
        if let v = videoId { return "nube:" + v }
        return "nube:" + Engine.normKey(title).prefix(80)
    }
    var artist: String? { Engine.titleArtist(title) }
    var song: String { Engine.song(title) }
}

/// Guarda la música en Documentos (visible en la app Archivos → «En mi iPhone» → Surco)
/// con la misma estructura que la APK: Listas/<lista>/… y Musica/…
final class Library {
    static let shared = Library()

    static let ALL = "__todas__"
    static let LOOSE = "__sueltas__"

    let root: URL
    let lists: URL
    let loose: URL
    let covers: URL
    let data: URL

    private let fm = FileManager.default
    private let lock = NSLock()

    static let audioExt: Set<String> = ["mp3", "m4a", "aac", "wav", "flac", "aif", "aiff", "caf", "alac", "opus", "ogg"]
    static let videoExt: Set<String> = ["mp4", "m4v", "mov"]

    struct State: Codable {
        var albums: [String] = []
        var refs: [String: [String]] = [:]
        var order: [String: [String]] = [:]
        var created: [String: Double] = [:]
        var folders: [String: [String]] = [:]
        var folderOrder: [String] = []
        var meta: [String: [String]] = [:]   // id → [duración, artista]
        var cloud: [CloudSong] = []
        var cloudDone: [String: String] = [:]   // id en la nube → archivo cuando se descarga

        init() {}
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: CodingKeys.self)
            albums = (try? c.decode([String].self, forKey: .albums)) ?? []
            refs = (try? c.decode([String: [String]].self, forKey: .refs)) ?? [:]
            order = (try? c.decode([String: [String]].self, forKey: .order)) ?? [:]
            created = (try? c.decode([String: Double].self, forKey: .created)) ?? [:]
            folders = (try? c.decode([String: [String]].self, forKey: .folders)) ?? [:]
            folderOrder = (try? c.decode([String].self, forKey: .folderOrder)) ?? []
            meta = (try? c.decode([String: [String]].self, forKey: .meta)) ?? [:]
            cloud = (try? c.decode([CloudSong].self, forKey: .cloud)) ?? []
            cloudDone = (try? c.decode([String: String].self, forKey: .cloudDone)) ?? [:]
        }
    }
    private(set) var state = State()

    private init() {
        root = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
        lists = root.appendingPathComponent("Listas", isDirectory: true)
        loose = root.appendingPathComponent("Musica", isDirectory: true)
        covers = lists.appendingPathComponent("portadas", isDirectory: true)
        data = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("surco", isDirectory: true)
        for d in [lists, loose, covers, data] { try? fm.createDirectory(at: d, withIntermediateDirectories: true) }
        if let d = try? Data(contentsOf: data.appendingPathComponent("biblioteca.json")),
           let s = try? JSONDecoder().decode(State.self, from: d) { state = s }
        fixIds()
    }

    /// Id de un archivo: su ruta dentro de Documentos («Musica/x.m4a», «Listas/Rap/y.m4a»).
    /// iOS a veces da la misma carpeta como /private/var/… y otras como /var/…: se mira desde «Documents/»
    /// para que el id sea siempre el mismo (si no, una canción recién bajada no se reconocía en su lista).
    func relId(_ u: URL) -> String { Library.rel(u.path, root: root.path) }

    static func rel(_ p: String, root: String) -> String {
        if p.hasPrefix(root + "/") { return String(p.dropFirst(root.count + 1)) }
        if let r = p.range(of: "/Documents/") { return String(p[r.upperBound...]) }
        return p
    }

    /// Id antiguo mal formado → bueno. Antes, si iOS daba la carpeta como /private/var/…, el id quedaba
    /// «/privateMusica/x.m4a» y no coincidía con el de las descargas («Musica/x.m4a»): por eso una
    /// canción recién bajada no aparecía en su lista sino en «Sin lista».
    static func fixId(_ s: String) -> String {
        if s.hasPrefix("/private"), !s.contains("/Documents/") { return String(s.dropFirst(8)) }
        if s.hasPrefix("/"), let r = s.range(of: "/Documents/") { return String(s[r.upperBound...]) }
        return s
    }

    /// Arregla ids guardados mal (de versiones anteriores).
    private func fixIds() {
        func f(_ s: String) -> String { Library.fixId(s) }
        var st = state
        var changed = false
        for (k, v) in st.refs { let n = v.map(f); if n != v { st.refs[k] = n; changed = true } }
        for (k, v) in st.order { let n = v.map(f); if n != v { st.order[k] = n; changed = true } }
        for (k, v) in st.cloudDone { let n = f(v); if n != v { st.cloudDone[k] = n; changed = true } }
        for k in st.meta.keys where k.hasPrefix("/") { st.meta[f(k)] = st.meta[k]; st.meta[k] = nil; changed = true }
        for (k, v) in st.folders { let n = v.map(f); if n != v { st.folders[k] = n; changed = true } }
        if changed { state = st; save() }
    }

    func save() {
        lock.lock(); let s = state; lock.unlock()
        if let d = try? JSONEncoder().encode(s) { try? d.write(to: data.appendingPathComponent("biblioteca.json"), options: .atomic) }
    }

    func mutate(_ f: (inout State) -> Void) {
        lock.lock(); f(&state); lock.unlock()
        save()
    }

    // MARK: - lectura

    func label(_ key: String?) -> String {
        guard let k = key else { return "Sin lista" }
        if k == Library.ALL { return "Todas las canciones" }
        if k == Library.LOOSE { return "Sin lista" }
        return k
    }

    func listNames() -> [String] {
        let names = (try? fm.contentsOfDirectory(at: lists, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles])) ?? []
        return names.filter { (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true && $0.lastPathComponent != "portadas" }
            .map { $0.lastPathComponent }
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    func cloudSong(_ id: String) -> CloudSong? { state.cloud.first { $0.id == id } }

    private func cloudItem(_ c: CloudSong) -> Item {
        Item(id: c.id, url: URL(string: "surco-nube://" + (c.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "x"))!,
             title: c.title, list: c.list, added: Date(timeIntervalSince1970: c.added), isAudio: true, size: 0, cloud: true)
    }

    func allItems() -> [Item] {
        var out: [Item] = state.cloud.map(cloudItem)
        func scan(_ dir: URL, list: String?) {
            guard let en = fm.enumerator(at: dir, includingPropertiesForKeys: [.isRegularFileKey, .creationDateKey, .fileSizeKey], options: [.skipsHiddenFiles]) else { return }
            for case let u as URL in en {
                let ext = u.pathExtension.lowercased()
                let audio = Library.audioExt.contains(ext)
                guard audio || Library.videoExt.contains(ext) else { continue }
                let rv = try? u.resourceValues(forKeys: [.creationDateKey, .fileSizeKey])
                let rel = relId(u)
                // la lista es la primera carpeta dentro de Listas/
                var l = list
                if list == "" {
                    let parts = rel.split(separator: "/")
                    l = parts.count >= 3 ? String(parts[1]) : nil
                    if l == "portadas" { continue }
                }
                out.append(Item(id: rel, url: u, title: u.deletingPathExtension().lastPathComponent, list: l,
                                added: rv?.creationDate ?? Date.distantPast, isAudio: audio, size: Int64(rv?.fileSize ?? 0)))
            }
        }
        scan(lists, list: "")
        scan(loose, list: nil)
        // archivos sueltos en la raíz (por si copias canciones directamente)
        if let top = try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: [.creationDateKey, .fileSizeKey], options: [.skipsHiddenFiles]) {
            for u in top {
                let ext = u.pathExtension.lowercased()
                let audio = Library.audioExt.contains(ext)
                guard audio || Library.videoExt.contains(ext) else { continue }
                let rv = try? u.resourceValues(forKeys: [.creationDateKey, .fileSizeKey])
                out.append(Item(id: u.lastPathComponent, url: u, title: u.deletingPathExtension().lastPathComponent, list: nil,
                                added: rv?.creationDate ?? Date.distantPast, isAudio: audio, size: Int64(rv?.fileSize ?? 0)))
            }
        }
        return out
    }

    /// Canciones de una lista: las de su carpeta + las añadidas por referencia, en su orden.
    func items(for key: String, all: [Item]) -> [Item] {
        var res: [Item]
        if key == Library.ALL {
            res = all.sorted { $0.added > $1.added }
            return res
        } else if key == Library.LOOSE {
            let referenced = Set(state.refs.values.flatMap { $0 })
            res = all.filter { $0.list == nil && !$0.cloud && !referenced.contains($0.id) }
        } else {
            let refs = Set(state.refs[key] ?? [])
            res = all.filter { $0.list == key || refs.contains($0.id) }
        }
        res.sort { $0.added < $1.added }
        if let order = state.order[key], !order.isEmpty {
            let pos = Dictionary(order.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
            res.sort { (pos[$0.id] ?? Int.max, $0.added) < (pos[$1.id] ?? Int.max, $1.added) }
        }
        return res
    }

    func isAlbum(_ name: String) -> Bool { state.albums.contains(name) }

    func createdAt(_ name: String) -> Double {
        if let c = state.created[name] { return c }
        let d = (try? lists.appendingPathComponent(name).resourceValues(forKeys: [.creationDateKey]).creationDate) ?? Date()
        return d.timeIntervalSince1970
    }

    func coverURL(_ key: String) -> URL? {
        for ext in ["jpg", "png", "jpeg"] {
            let u = covers.appendingPathComponent("\(key).\(ext)")
            if fm.fileExists(atPath: u.path) { return u }
        }
        // portada dentro de la propia carpeta (cover.jpg / folder.jpg)
        for n in ["cover.jpg", "folder.jpg", "cover.png", "portada.jpg"] {
            let u = lists.appendingPathComponent(key).appendingPathComponent(n)
            if fm.fileExists(atPath: u.path) { return u }
        }
        return nil
    }

    // MARK: - escritura

    static func clean(_ name: String) -> String {
        let bad = CharacterSet(charactersIn: "\\/:*?\"<>|\n\r\t")
        let s = name.components(separatedBy: bad).joined(separator: " ").trimmingCharacters(in: .whitespaces)
        return String(s.prefix(120))
    }

    @discardableResult
    func createList(_ name: String, album: Bool = false) -> String {
        let n = Library.clean(name)
        let u = lists.appendingPathComponent(n, isDirectory: true)
        if !fm.fileExists(atPath: u.path) {
            try? fm.createDirectory(at: u, withIntermediateDirectories: true)
            mutate { $0.created[n] = Date().timeIntervalSince1970 }
        }
        if album { setAlbum(n, true) }
        return n
    }

    func setAlbum(_ name: String, _ on: Bool) {
        mutate { s in
            s.albums.removeAll { $0 == name }
            if on { s.albums.append(name) }
        }
    }

    func folder(for list: String?) -> URL {
        guard let l = list, l != Library.ALL, l != Library.LOOSE else { return loose }
        let u = lists.appendingPathComponent(l, isDirectory: true)
        try? fm.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }

    /// Mueve el archivo a otra lista (carpeta).
    @discardableResult
    func move(_ item: Item, to list: String?) -> String? {
        if item.cloud {
            mutate { s in if let i = s.cloud.firstIndex(where: { $0.id == item.id }) { s.cloud[i].list = list } }
            return item.id
        }
        let dest = uniqueURL(folder(for: list).appendingPathComponent(item.url.lastPathComponent))
        do {
            try fm.moveItem(at: item.url, to: dest)
            let newId = relId(dest)
            renameId(item.id, to: newId)
            return newId
        } catch { return nil }
    }

    func addRef(_ item: Item, to list: String) -> Bool {
        if item.list == list || (state.refs[list] ?? []).contains(item.id) { return false }
        mutate { $0.refs[list, default: []].append(item.id) }
        return true
    }

    func removeFromList(_ item: Item, list: String) {
        if (state.refs[list] ?? []).contains(item.id) {
            mutate { $0.refs[list]?.removeAll { $0 == item.id } }
        } else if item.list == list {
            move(item, to: nil)
        }
    }

    func delete(_ item: Item) {
        if !item.cloud { try? fm.removeItem(at: item.url) }
        mutate { s in
            s.cloud.removeAll { $0.id == item.id }
            for k in s.refs.keys { s.refs[k]?.removeAll { $0 == item.id } }
            s.meta[item.id] = nil
        }
    }

    func deleteList(_ name: String, keepFiles: Bool) {
        let dir = lists.appendingPathComponent(name)
        if keepFiles, let files = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) {
            for f in files where Library.audioExt.contains(f.pathExtension.lowercased()) || Library.videoExt.contains(f.pathExtension.lowercased()) {
                let dest = uniqueURL(loose.appendingPathComponent(f.lastPathComponent))
                try? fm.moveItem(at: f, to: dest)
            }
        }
        try? fm.removeItem(at: dir)
        mutate { s in
            if keepFiles { for i in s.cloud.indices where s.cloud[i].list == name { s.cloud[i].list = nil } }
            else { s.cloud.removeAll { $0.list == name } }
            s.refs[name] = nil; s.order[name] = nil; s.albums.removeAll { $0 == name }; s.created[name] = nil
            for k in s.folders.keys { s.folders[k]?.removeAll { $0 == name } }
        }
        if let c = coverURL(name), c.path.hasPrefix(covers.path) { try? fm.removeItem(at: c) }
    }

    func renameList(_ old: String, to new: String) -> String? {
        let n = Library.clean(new)
        guard !n.isEmpty, n != old else { return nil }
        let src = lists.appendingPathComponent(old), dst = lists.appendingPathComponent(n)
        guard !fm.fileExists(atPath: dst.path), (try? fm.moveItem(at: src, to: dst)) != nil else { return nil }
        let prefix = "Listas/\(old)/"
        mutate { s in
            func fix(_ id: String) -> String { id.hasPrefix(prefix) ? "Listas/\(n)/" + id.dropFirst(prefix.count) : id }
            if let r = s.refs.removeValue(forKey: old) { s.refs[n] = r }
            if let o = s.order.removeValue(forKey: old) { s.order[n] = o.map(fix) }
            if let c = s.created.removeValue(forKey: old) { s.created[n] = c }
            if let i = s.albums.firstIndex(of: old) { s.albums[i] = n }
            for i in s.cloud.indices where s.cloud[i].list == old { s.cloud[i].list = n }
            for k in s.refs.keys { s.refs[k] = s.refs[k]?.map(fix) }
            for k in s.folders.keys { s.folders[k] = s.folders[k]?.map { $0 == old ? n : $0 } }
            var m: [String: [String]] = [:]
            for (k, v) in s.meta { m[fix(k)] = v }
            s.meta = m
        }
        if let c = coverURL(old), c.path.hasPrefix(covers.path) {
            try? fm.moveItem(at: c, to: covers.appendingPathComponent("\(n).\(c.pathExtension)"))
        }
        PlayLog.shared.renamePrefix(prefix, to: "Listas/\(n)/")
        return n
    }

    func saveOrder(_ list: String, ids: [String]) { mutate { $0.order[list] = ids } }

    func setCover(_ list: String, image: UIImage) {
        for ext in ["jpg", "png", "jpeg"] { try? fm.removeItem(at: covers.appendingPathComponent("\(list).\(ext)")) }
        let size = image.size
        let scale = min(1, 800 / max(size.width, size.height))
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        let img = UIGraphicsImageRenderer(size: target).image { _ in image.draw(in: CGRect(origin: .zero, size: target)) }
        try? img.jpegData(compressionQuality: 0.85)?.write(to: covers.appendingPathComponent("\(list).jpg"))
        ImageCache.shared.forget(prefix: covers.path)
    }

    func setCover(_ list: String, data: Data) {
        if let img = UIImage(data: data) { setCover(list, image: img) }
    }

    func uniqueURL(_ u: URL) -> URL {
        if !fm.fileExists(atPath: u.path) { return u }
        let base = u.deletingPathExtension().lastPathComponent, ext = u.pathExtension, dir = u.deletingLastPathComponent()
        var i = 2
        while true {
            let c = dir.appendingPathComponent("\(base) (\(i)).\(ext)")
            if !fm.fileExists(atPath: c.path) { return c }
            i += 1
        }
    }

    func renameId(_ old: String, to new: String) {
        mutate { s in
            s.meta[old] = nil
            for k in s.refs.keys { s.refs[k] = s.refs[k]?.map { $0 == old ? new : $0 } }
            for k in s.order.keys { s.order[k] = s.order[k]?.map { $0 == old ? new : $0 } }
        }
        PlayLog.shared.rename(old, to: new)
    }

    // MARK: - duración y artista (etiquetas del archivo), con caché

    // MARK: - en la nube

    /// Guarda una canción sin descargarla. Devuelve su id (o el del archivo si ya la tienes).
    @discardableResult
    func addCloud(title: String, cover: String?, videoId: String?, list: String?, secs: Double = 0) -> String {
        let id = CloudSong.makeId(videoId: videoId, title: title)
        if let done = state.cloudDone[id], fm.fileExists(atPath: root.appendingPathComponent(done).path) {
            if let l = list, !(state.refs[l] ?? []).contains(done), !done.hasPrefix("Listas/\(l)/") { mutate { $0.refs[l, default: []].append(done) } }
            return done
        }
        mutate { s in
            if let i = s.cloud.firstIndex(where: { $0.id == id }) {
                // ya estaba: si es para otra lista, se añade por referencia
                if let l = list, s.cloud[i].list != l, !(s.refs[l] ?? []).contains(id) { s.refs[l, default: []].append(id) }
                if s.cloud[i].cover == nil { s.cloud[i].cover = cover }
            } else {
                s.cloud.append(CloudSong(id: id, title: title, cover: cover, videoId: videoId, list: list, added: Date().timeIntervalSince1970, secs: secs))
            }
        }
        return id
    }

    /// Cuando una canción en la nube termina de bajarse: el archivo ocupa su lugar en todas sus listas.
    func cloudDownloaded(_ cloudId: String, fileId: String) {
        guard let c = cloudSong(cloudId) else { return }
        mutate { s in
            s.cloud.removeAll { $0.id == cloudId }
            s.cloudDone[cloudId] = fileId
            if let l = c.list, !fileId.hasPrefix("Listas/\(l)/") { s.refs[l, default: []].append(fileId) }
        }
        renameId(cloudId, to: fileId)
    }

    func setCloudVideo(_ cloudId: String, videoId: String) {
        mutate { s in if let i = s.cloud.firstIndex(where: { $0.id == cloudId }) { s.cloud[i].videoId = videoId } }
    }

    func meta(_ item: Item) -> (Double, String?) {
        if item.cloud, let c = cloudSong(item.id) { return (c.secs, c.artist) }
        if let m = state.meta[item.id], m.count >= 1 { return (Double(m[0]) ?? 0, m.count > 1 && !m[1].isEmpty ? m[1] : nil) }
        return (0, nil)
    }

    func hasMeta(_ item: Item) -> Bool { state.meta[item.id] != nil }

    /// Lee duración/artista de los archivos que aún no se conocen (en segundo plano).
    func fillMeta(_ items: [Item]) async -> Bool {
        let missing = items.filter { !$0.cloud && state.meta[$0.id] == nil }
        if missing.isEmpty { return false }
        var found: [String: [String]] = [:]
        for it in missing.prefix(400) {
            let asset = AVURLAsset(url: it.url)
            var dur = 0.0
            var artist = ""
            if let d = try? await asset.load(.duration) { dur = d.seconds.isFinite ? d.seconds : 0 }
            if let md = try? await asset.load(.commonMetadata) {
                for m in md where m.commonKey == .commonKeyArtist {
                    if let s = try? await m.load(.stringValue) { artist = s }
                }
            }
            found[it.id] = [String(format: "%.1f", dur), artist]
        }
        mutate { s in for (k, v) in found { s.meta[k] = v } }
        return true
    }

    // MARK: - carpetas para organizar álbumes

    func setFolders(_ f: [String: [String]], order: [String]) { mutate { $0.folders = f; $0.folderOrder = order } }
}

/// Caché de imágenes (portadas locales y de internet)
final class ImageCache {
    static let shared = ImageCache()
    private let mem = NSCache<NSString, UIImage>()
    private let dir: URL
    init() {
        dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("imagenes")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        mem.countLimit = 300
    }
    func forget(prefix: String) { mem.removeAllObjects() }

    func cached(_ key: String) -> UIImage? { mem.object(forKey: key as NSString) }

    func load(_ key: String) async -> UIImage? {
        if let i = mem.object(forKey: key as NSString) { return i }
        var img: UIImage?
        if key.hasPrefix("http") {
            let f = dir.appendingPathComponent(String(key.hashValue & 0x7fffffff) + "_" + String(key.count))
            if let d = try? Data(contentsOf: f) { img = UIImage(data: d) }
            if img == nil, let u = URL(string: key), let res = try? await URLSession.shared.data(from: u) {
                let d = res.0
                img = UIImage(data: d)
                try? d.write(to: f)
            }
        } else if key.hasPrefix("embedded:") {
            img = await embeddedArtwork(URL(fileURLWithPath: String(key.dropFirst(9))))
        } else {
            img = UIImage(contentsOfFile: key)
        }
        if let i = img {
            let small = downscale(i, 600)
            mem.setObject(small, forKey: key as NSString)
            return small
        }
        return nil
    }

    private func downscale(_ i: UIImage, _ maxSide: CGFloat) -> UIImage {
        let s = i.size
        guard max(s.width, s.height) > maxSide else { return i }
        let k = maxSide / max(s.width, s.height)
        let t = CGSize(width: s.width * k, height: s.height * k)
        return UIGraphicsImageRenderer(size: t).image { _ in i.draw(in: CGRect(origin: .zero, size: t)) }
    }

    private func embeddedArtwork(_ url: URL) async -> UIImage? {
        let asset = AVURLAsset(url: url)
        var items: [AVMetadataItem] = []
        if let md = try? await asset.load(.commonMetadata) { items += md }
        if let md = try? await asset.load(.metadata) { items += md }
        if let fmts = try? await asset.load(.availableMetadataFormats) {
            for f in fmts { if let md = try? await asset.loadMetadata(for: f) { items += md } }
        }
        let ids: Set<AVMetadataIdentifier> = [.commonIdentifierArtwork, .id3MetadataAttachedPicture, .iTunesMetadataCoverArt, .quickTimeMetadataArtwork]
        for m in items where m.commonKey == .commonKeyArtwork || (m.identifier.map { ids.contains($0) } ?? false) {
            if let d = try? await m.load(.dataValue), let i = UIImage(data: d) { return i }
            if let v = try? await m.load(.value) {
                if let d = v as? Data, let i = UIImage(data: d) { return i }
                if let dict = v as? [String: Any], let d = dict["data"] as? Data, let i = UIImage(data: d) { return i }
            }
        }
        // vídeos: un fotograma
        if !Library.audioExt.contains(url.pathExtension.lowercased()) {
            let g = AVAssetImageGenerator(asset: asset)
            g.appliesPreferredTrackTransform = true
            g.maximumSize = CGSize(width: 480, height: 480)
            if let cg = try? g.copyCGImage(at: CMTime(seconds: 5, preferredTimescale: 600), actualTime: nil) { return UIImage(cgImage: cg) }
        }
        return nil
    }
}
