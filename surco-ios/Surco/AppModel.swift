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

    private var loading = false
    private var again = false
    private var pollTask: Task<Void, Never>?

    private init() {
        MixStore.startMonitor()
        Downloader.shared.onFinished = { [weak self] j in self?.downloaded(j) }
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
            Player.QItem(id: t.id, path: t.item.url.path, title: t.item.title, sub: t.artist ?? Library.shared.label(t.item.list), isAudio: t.audio)
        }
    }

    func play(_ ts: [Track], start: Int, label: String, source: String?, shuffle: Bool = false) {
        guard !ts.isEmpty else { return }
        Player.shared.play(qitems(ts), start: start, label: label, source: source, shuffle: shuffle)
    }

    func playColl(_ c: Coll, shuffle: Bool) {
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
        if !force && mixWifi && !MixStore.onWifi { return }
        mixAsked.insert(c.idx)
        let list = Library.shared.createList(MixStore.tempList(c.idx + 1))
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
        guard let rid = j.resultId else { reload(); return }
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
