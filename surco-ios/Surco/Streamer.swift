import Foundation
import AVFoundation

/// Consigue el enlace para escuchar una canción desde YouTube sin descargarla.
/// Prueba a la vez el cliente VR (muy rápido) y YouTubeKit, y se queda con el primero que responda.
enum Streamer {
    private static var cache: [String: (URL, String, Date)] = [:]
    private static var ids: [String: String] = [:]          // búsqueda → vídeo
    private static let lock = NSLock()

    /// Devuelve (url del audio, user-agent, id del vídeo)
    static func resolve(vid: String?, query: String?) async -> (URL, String, String)? {
        // si ya se está preparando (p. ej. al salir los resultados), se espera a esa misma petición
        let key = vid ?? query ?? ""
        lock.lock()
        if let t = inflight[key] { lock.unlock(); return await t.value }
        let t = Task<(URL, String, String)?, Never> { await resolveNow(vid: vid, query: query) }
        inflight[key] = t
        lock.unlock()
        let r = await t.value
        lock.lock(); inflight[key] = nil; lock.unlock()
        return r
    }
    private static var inflight: [String: Task<(URL, String, String)?, Never>] = [:]

    private static func resolveNow(vid: String?, query: String?) async -> (URL, String, String)? {
        lock.lock(); let first = !loaded; loaded = true; lock.unlock()
        if first { loadDisk() }
        var id = vid
        if id == nil, let q = query {
            lock.lock(); id = ids[q]; lock.unlock()
            if id == nil {
                let parts = q.components(separatedBy: "|")
                let artist = parts.count > 1 ? parts[0] : nil
                let title = parts.count > 1 ? parts[1] : q
                id = await YtFind.find(title: title, artist: artist?.isEmpty == true ? nil : artist)?.id
                if let v = id { lock.lock(); ids[q] = v; lock.unlock() }
            }
        }
        guard let v = id else { return nil }
        lock.lock()
        if let c = cache[v], Date().timeIntervalSince(c.2) < 4 * 3600 { lock.unlock(); return (c.0, c.1, v) }
        lock.unlock()
        lock.lock(); let skipVR = badVR.contains(v); lock.unlock()
        let r: (URL, String)? = await withTaskGroup(of: (URL, String)?.self) { g in
            if !skipVR {
                g.addTask {
                    // cliente VR: una sola petición, sin comprobaciones extra (si luego falla, se reintenta sin él)
                    guard let s = await Downloader.vrStream(v, audio: true) else { return nil }
                    return (s.0, s.2)
                }
            }
            g.addTask {
                guard let s = await Downloader.kitStream(v, audio: true) else { return nil }
                return (s.0, s.2)
            }
            for await x in g { if let x = x { g.cancelAll(); return x } }
            return nil
        }
        guard let res = r else { return nil }
        lock.lock(); cache[v] = (res.0, res.1, Date()); lock.unlock()
        save()
        return (res.0, res.1, v)
    }

    static func forget(_ v: String) {
        lock.lock(); cache[v] = nil; assets[v] = nil; badVR.insert(v); lock.unlock(); save()
    }
    private static var badVR: Set<String> = []

    // reproductor medio preparado: el audio ya conectado y comprobado antes de tocarlo
    private static var assets: [String: (AVURLAsset, URL, Date)] = [:]

    /// El AVURLAsset ya cargado para ese enlace (si se preparó antes), o uno nuevo.
    static func asset(_ v: String, url: URL, ua: String) -> AVURLAsset {
        lock.lock(); defer { lock.unlock() }
        if let a = assets[v], a.1 == url { return a.0 }
        return AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": ["User-Agent": ua]])
    }

    private static func preload(_ v: String, url: URL, ua: String) async {
        lock.lock()
        if let a = assets[v], a.1 == url { lock.unlock(); return }
        let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": ["User-Agent": ua]])
        assets[v] = (asset, url, Date())
        if assets.count > 8, let old = assets.min(by: { $0.value.2 < $1.value.2 })?.key { assets[old] = nil }
        lock.unlock()
        _ = try? await asset.load(.isPlayable, .duration)
    }

    // los enlaces valen unas horas: se guardan para que lo ya escuchado arranque al instante
    private static let store = "surco_enlaces"
    static func loadDisk() {
        guard let d = UserDefaults.standard.dictionary(forKey: store) as? [String: [String: Any]] else { return }
        lock.lock()
        for (k, v) in d {
            if let u = (v["u"] as? String).flatMap(URL.init(string:)), let ua = v["a"] as? String, let t = v["t"] as? Double,
               Date().timeIntervalSince1970 - t < 4 * 3600 { cache[k] = (u, ua, Date(timeIntervalSince1970: t)) }
        }
        if let i = UserDefaults.standard.dictionary(forKey: store + "_ids") as? [String: String] { ids = i }
        lock.unlock()
    }
    static func save() {
        lock.lock()
        var d: [String: [String: Any]] = [:]
        for (k, v) in cache where Date().timeIntervalSince(v.2) < 4 * 3600 { d[k] = ["u": v.0.absoluteString, "a": v.1, "t": v.2.timeIntervalSince1970] }
        let i = ids
        lock.unlock()
        UserDefaults.standard.set(d, forKey: store)
        UserDefaults.standard.set(i.count > 3000 ? [:] : i, forKey: store + "_ids")
    }
    private static var loaded = false

    /// ¿El enlace deja leer? (YouTube a veces da enlaces que luego responden 403)
    private static func ok(_ u: URL, ua: String) async -> Bool {
        var req = URLRequest(url: u, timeoutInterval: 5)
        req.setValue("bytes=0-1023", forHTTPHeaderField: "Range")
        req.setValue(ua, forHTTPHeaderField: "User-Agent")
        guard let r = try? await URLSession.shared.data(for: req), let h = r.1 as? HTTPURLResponse else { return false }
        return h.statusCode == 200 || h.statusCode == 206
    }

    /// Prepara de antemano (la siguiente de la cola, los primeros resultados de una búsqueda…)
    static func warm(vid: String?, query: String?, preload: Bool = true) {
        Task.detached(priority: .userInitiated) {
            guard let r = await resolve(vid: vid, query: query) else { return }
            if preload { await Self.preload(r.2, url: r.0, ua: r.1) }
        }
    }
}
