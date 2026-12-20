import Foundation
import SwiftUI

/// Estado global de la app: biblioteca, recomendaciones, Mix, etc.
@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    @Published var snap = Snap()
    @Published var loaded = false
    @Published var filter = 0                 // 0 todo, 1 música, 2 vídeos
    @Published var stats: Stats?
    @Published var discover: Discover.Result?
    @Published var discoverLoading = false
    @Published var mixAsked: Set<Int> = []
    @Published var toastText: String?
    @Published var version = 0                // cambia en cada recarga (para refrescar vistas)

    @AppStorage("mix_wifi") var mixWifi = true
    /// true: las canciones nuevas se guardan sin descargar (suenan desde internet)
    @AppStorage("modo_nube") var nube = false

    private var loading = false
    private var again = false
    private var pollTask: Task<Void, Never>?

    private init() {
        MixStore.startMonitor()
        Downloader.shared.onFinished = { [weak self] j in self?.downloaded(j) }
        // escuchas guardadas con el id antiguo mal formado («/privateMusica/…»)
        if !UserDefaults.standard.bool(forKey: "idsArreglados1") {
            PlayLog.shared.renamePrefix("/private", to: "")
            UserDefaults.standard.set(true, forKey: "idsArreglados1")
        }
    }

    func reload() {
        if loading { again = true; return }
        loading = true
        Task.detached(priority: .userInitiated) {
            let s = Engine.build()
            let st = Stats.build(s)
            await MainActor.run {
                self.snap = s
                self.stats = st
                self.loaded = true
                self.version += 1
                self.loading = false
                self.afterLoad()
                if self.again { self.again = false; self.reload() }
            }
            // duración/artista de los archivos nuevos (se recarga si encontró algo)
            if await Library.shared.fillMeta(s.items) {
                await MainActor.run { self.reload() }
            }
        }
    }

    private var resumed = false

    private func afterLoad() {
        // descargas del Mix que se cortaron al cerrar la app: se vuelven a pedir
        if !resumed {
            resumed = true
            var changed = false
            for m in snap.mixes { for ns in m.nuevas ?? [] where ns.requested && !ns.notFound && ns.track == nil && ns.savedId == nil { ns.requested = false; changed = true } }
            if changed { MixStore.shared.save() }
        }
        if discover == nil { discover = Discover.cached() }
        refreshDiscover(force: false)
        MixStore.shared.fetch(snap) { [weak self] in self?.reload() }
        if snap.mixes.contains(where: { downloadingNew($0) }) { poll() }
    }

    func toast(_ s: String) {
        toastText = s
        Task { try? await Task.sleep(nanoseconds: 2_200_000_000); if self.toastText == s { self.toastText = nil } }
    }

    // MARK: Descubrir

    private var lastDiscoverTry = Date.distantPast

    func refreshDiscover(force: Bool) {
        if discoverLoading { return }
        if !force && !Discover.stale(snap) { return }
        if !force && Date().timeIntervalSince(lastDiscoverTry) < 1800 { return }
        lastDiscoverTry = Date()
        discoverLoading = true
        let s = snap
        Task.detached {
            var r: Discover.Result
            do { r = try await Discover.compute(s); Discover.save(r) }
            catch { r = Discover.cached() ?? Discover.Result(); r.error = "Sin conexión: no se pudieron cargar recomendaciones nuevas." }
            await MainActor.run { self.discover = r; self.discoverLoading = false }
        }
    }

    var myArtistKeys: Set<String> { Set(snap.artists.map { Engine.normKey($0.name) }) }

    // MARK: reproducir

    func qitems(_ ts: [Track], label: String? = nil) -> [Player.QItem] {
        ts.map { t in
            if t.item.cloud, let c = Library.shared.cloudSong(t.id) {
                return Player.QItem(id: t.id, path: "", title: c.title, sub: c.artist ?? "En la nube", isAudio: true,
                                    vid: c.videoId, query: c.videoId == nil ? "\(c.artist ?? "")|\(c.song)" : nil, cover: c.cover)
            }
            return Player.QItem(id: t.id, path: t.item.url.path, title: t.item.title, sub: t.artist ?? Library.shared.label(t.item.list), isAudio: t.audio)
        }
    }

    /// Una canción que no tienes, para que suene ya desde internet.
    func streamItem(title: String, artist: String, cover: String?, videoId: String? = nil, list: String?) -> Player.QItem {
        let full = artist.isEmpty ? title : "\(artist) - \(title)"
        return Player.QItem(id: "tmp:" + (videoId ?? Engine.normKey(full)), path: "", title: full, sub: artist.isEmpty ? "YouTube" : artist, isAudio: true,
                            vid: videoId, query: videoId == nil ? "\(artist)|\(title)" : nil, cover: cover, dlList: list)
    }

    func playStreams(_ items: [Player.QItem], start: Int, label: String) {
        Player.shared.play(items, start: start, label: label, source: nil, shuffle: false)
    }

    /// Lo que buscas suena solo; al acabar sigue con canciones parecidas (radio)
    func playRadio(_ item: Player.QItem) {
        // historial del buscador: la búsqueda y la canción que pusiste
        SearchHist.query(SearchHist.lastQuery)
        SearchHist.song(item)
        // la radio se activa ANTES de empezar, para que ya se prepare la siguiente parecida
        Player.shared.play([item], start: 0, label: "Radio de «\(Engine.song(item.title))»", source: nil, shuffle: false, radio: true)
    }

    private var dlStarted: Set<String> = []

    /// Modo «descargar»: lo que suena desde internet se va bajando para tenerlo.
    func downloadWhilePlaying(_ q: Player.QItem, videoId: String) {
        if nube || dlStarted.contains(q.id) { return }
        dlStarted.insert(q.id)
        if q.id.hasPrefix("nube:") { downloadCloud(q.id); return }
        if Downloader.shared.jobs.contains(where: { ($0.videoId == videoId || $0.title == q.title) && !$0.failed }) { return }
        if let l = q.dlList, MixStore.isTemp(l) {
            // es una nueva de un Mix: se marca como pedida
            for m in snap.mixes { for ns in m.nuevas ?? [] where "\(ns.artist) - \(ns.title)" == q.title { ns.requested = true } }
            MixStore.shared.save()
        }
        if let l = q.dlList { Library.shared.createList(l) }
        _ = Downloader.shared.add(videoId: videoId, title: q.title, list: q.dlList, cover: q.cover)
    }

    /// Descargar una canción que estaba en la nube (ocupa su sitio en todas sus listas).
    func downloadCloud(_ id: String) {
        guard let c = Library.shared.cloudSong(id) else { return }
        if Downloader.shared.jobs.contains(where: { $0.cloudId == id && !$0.failed && !$0.done }) { return }
        let j = Downloader.shared.add(videoId: c.videoId, query: c.videoId == nil ? (c.song, c.artist) : nil, title: c.title, list: c.list, cover: c.cover) { j in
            guard let rid = j.resultId else { return }
            Library.shared.cloudDownloaded(id, fileId: rid)
            Player.shared.relocate(oldId: id, newId: rid, newPath: Library.shared.root.appendingPathComponent(rid).path)
            AppModel.shared.reload()
        }
        j.cloudId = id
    }

    /// Guarda canciones en una lista: descargándolas o sin descargar, según el ajuste.
    func saveSongs(_ songs: [(title: String, artist: String, cover: String?, secs: Double)], list: String) {
        let L = Library.shared
        for s in songs {
            let full = s.artist.isEmpty ? s.title : "\(s.artist) - \(s.title)"
            if nube { L.addCloud(title: full, cover: s.cover, videoId: nil, list: list, secs: s.secs) }
            else { _ = Downloader.shared.add(query: (s.title, s.artist.isEmpty ? nil : s.artist), title: full, list: list, cover: s.cover) }
        }
        reload()
    }

    func play(_ ts: [Track], start: Int, label: String, source: String?, shuffle: Bool = false) {
        guard !ts.isEmpty else { return }
        Player.shared.play(qitems(ts), start: start, label: label, source: source, shuffle: shuffle)
    }

    /// Cola de un Mix: tuya, nueva, tuya, nueva… (las nuevas que aún no tienes suenan desde internet)
    func mixItems(_ c: Coll) -> [Player.QItem] {
        guard let news = c.nuevas, !news.isEmpty, let own = c.own else { return qitems(c.tracks) }
        var out: [Player.QItem] = []
        var i = 0, j = 0
        while i < own.count || j < news.count {
            if i < own.count { out += qitems([own[i]]); i += 1 }
            if j < news.count {
                let ns = news[j]; j += 1
                if let t = ns.track { out += qitems([t]) }
                else if !ns.notFound { out.append(streamItem(title: ns.title, artist: ns.artist, cover: ns.cover, list: MixStore.tempList(c.idx + 1))) }
            }
        }
        return out
    }

    func playMix(_ c: Coll, startId: String?, shuffle: Bool) {
        let items = mixItems(c)
        guard !items.isEmpty else { toast("Está vacía"); return }
        let start = startId.flatMap { id in items.firstIndex { $0.id == id } } ?? (shuffle ? Int.random(in: 0..<items.count) : 0)
        Player.shared.play(items, start: start, label: c.name, source: c.key, shuffle: shuffle)
    }

    func playColl(_ c: Coll, shuffle: Bool) {
        if c.idx >= 0 { playMix(c, startId: nil, shuffle: shuffle); return }
        if c.tracks.isEmpty { toast("Está vacía"); return }
        let start = shuffle ? Int.random(in: 0..<c.tracks.count) : 0
        play(c.tracks, start: start, label: c.idx >= 0 ? c.name : Library.shared.label(c.key), source: c.key, shuffle: shuffle)
    }

    func enqueue(_ t: Track, next: Bool) {
        Player.shared.add(qitems([t]), next: next)
        toast(next ? "Sonará a continuación" : "Añadida a la cola")
    }

    /// Portada que corresponde a una canción (la de su álbum si está en uno).
    func artKey(forTrackId id: String) -> String? {
        guard let t = snap.byId[id] else { return nil }
        return trackArt(t, ctx: nil)
    }

    func trackArt(_ t: Track, ctx: String?) -> String? {
        if t.item.cloud, let c = Library.shared.cloudSong(t.id) {
            return c.cover ?? c.videoId.map { "https://i.ytimg.com/vi/\($0)/hqdefault.jpg" }
        }
        if let al = t.albumKey, let u = Library.shared.coverURL(al) { return u.path }
        if let ns = newSongOf(t), let c = ns.cover { return c }
        if let l = ctx ?? t.lists.first, let u = Library.shared.coverURL(l) { return u.path }
        return nil
    }

    func newSongOf(_ t: Track) -> NewSong? {
        for m in snap.mixes { if let n = m.nuevas?.first(where: { $0.track === t }) { return n } }
        return nil
    }

    func collCover(_ c: Coll) -> String? {
        if c.idx >= 0 { return nil }
        if !c.artist, let u = Library.shared.coverURL(c.key) { return u.path }
        // sin foto puesta: la carátula de su primera canción (como en Android)
        if c.key == Library.ALL || c.key == Library.LOOSE { return nil }
        if let t = c.tracks.first { return "embedded:" + t.item.url.path }
        return nil
    }

    // MARK: Favoritas

    static let favs = "Favoritas"

    func isFav(_ id: String) -> Bool { snap.byKey[AppModel.favs]?.tracks.contains { $0.id == id } ?? false }

    func toggleFav(_ id: String) {
        guard let t = snap.byId[id] else { return }
        let L = Library.shared
        if isFav(id) {
            L.removeFromList(t.item, list: AppModel.favs)
            toast("Quitada de Favoritas")
        } else {
            if !L.listNames().contains(AppModel.favs) { L.createList(AppModel.favs) }
            _ = L.addRef(t.item, to: AppModel.favs)
            toast("Añadida a Favoritas")
        }
        reload()
    }

    // MARK: Mix con canciones nuevas

    func pendingNew(_ c: Coll) -> Bool { c.nuevas?.contains { !$0.requested && $0.track == nil && $0.savedId == nil } ?? false }
    func downloadingNew(_ c: Coll) -> Bool { c.nuevas?.contains { $0.requested && !$0.notFound && $0.track == nil && $0.savedId == nil } ?? false }

    func mixDownload(_ c: Coll, force: Bool) {
        guard c.idx >= 0, pendingNew(c), !mixAsked.contains(c.idx) else { return }
        if !force && !nube && mixWifi && !MixStore.onWifi { return }
        mixAsked.insert(c.idx)
        let list = Library.shared.createList(MixStore.tempList(c.idx + 1))
        if nube {
            // sin descargar: quedan en la lista del Mix y suenan desde internet
            for ns in MixStore.shared.pending(c.idx) {
                ns.requested = true
                Library.shared.addCloud(title: "\(ns.artist) - \(ns.title)", cover: ns.cover, videoId: nil, list: list)
            }
            MixStore.shared.save()
            mixAsked.remove(c.idx)
            reload()
            return
        }
        for ns in MixStore.shared.pending(c.idx) {
            ns.requested = true
            let job = Downloader.shared.add(query: (ns.title, ns.artist), title: "\(ns.artist) - \(ns.title)", list: list, cover: ns.cover) { j in
                _ = j
            }
            _ = job
        }
        MixStore.shared.save()
        mixAsked.remove(c.idx)
        version += 1
        poll()
    }

    /// Marca como no encontradas las nuevas cuya descarga falló.
    private func syncFailures() {
        var changed = false
        for j in Downloader.shared.jobs where j.failed {
            guard let q = j.query else { continue }
            for m in snap.mixes { for ns in m.nuevas ?? [] where ns.title == q.0 && ns.artist == (q.1 ?? "") && !ns.notFound && ns.track == nil {
                ns.notFound = true; changed = true
            } }
        }
        if changed { MixStore.shared.save(); version += 1 }
    }

    private func poll() {
        if pollTask != nil { return }
        pollTask = Task {
            for _ in 0..<200 {
                try? await Task.sleep(nanoseconds: 6_000_000_000)
                syncFailures()
                if !snap.mixes.contains(where: { downloadingNew($0) }) { break }
            }
            pollTask = nil
        }
    }

    func saveNew(_ ns: NewSong, _ t: Track, to dest: String) {
        let L = Library.shared
        if dest == "Descubiertas" && !L.listNames().contains(dest) { L.createList(dest) }
        guard let newId = L.move(t.item, to: dest) else { toast("No se pudo guardar"); return }
        MixStore.shared.markSaved(ns, id: newId)
        Player.shared.relocate(oldId: t.id, newId: newId, newPath: L.root.appendingPathComponent(newId).path)
        toast("Guardada en «\(dest)»")
        reload()
    }

    // MARK: cola en vivo: lo que termina de bajarse entra en la cola si suena esa lista

    private func downloaded(_ j: Downloader.Job) {
        guard let rid = j.resultId, j.cloudId == nil else { reload(); return }
        if let v = j.videoId, Player.shared.queue.contains(where: { $0.vid == v }) { reload(); return }
        let p = Player.shared
        var matches = false
        if let src = p.sourceKey, !p.queue.isEmpty {
            if src == j.list { matches = true }
            if src.hasPrefix("mix:"), let n = Int(src.dropFirst(4)), j.list == MixStore.tempList(n) { matches = true }
            if src == Library.ALL { matches = true }
            if src == Library.LOOSE && j.list == nil { matches = true }
        }
        if matches {
            let u = Library.shared.root.appendingPathComponent(rid)
            let title = u.deletingPathExtension().lastPathComponent
            p.add([Player.QItem(id: rid, path: u.path, title: title, sub: Engine.titleArtist(title) ?? Library.shared.label(j.list), isAudio: j.audio)])
        }
        reload()
    }
}
