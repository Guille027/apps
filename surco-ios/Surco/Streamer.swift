import Foundation

/// Consigue el enlace para escuchar una canción desde YouTube sin descargarla.
/// Prueba a la vez el cliente VR (muy rápido) y YouTubeKit, y se queda con el primero que responda.
enum Streamer {
    private static var cache: [String: (URL, String, Date)] = [:]
    private static var ids: [String: String] = [:]          // búsqueda → vídeo
    private static let lock = NSLock()

    /// Devuelve (url del audio, user-agent, id del vídeo)
    static func resolve(vid: String?, query: String?) async -> (URL, String, String)? {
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
        let r: (URL, String)? = await withTaskGroup(of: (URL, String)?.self) { g in
            g.addTask {
                // cliente VR: una sola petición; se comprueba que el enlace responde
                guard let s = await Downloader.vrStream(v, audio: true), await ok(s.0, ua: s.2) else { return nil }
                return (s.0, s.2)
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

    static func forget(_ v: String) { lock.lock(); cache[v] = nil; lock.unlock(); save() }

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
    static func warm(vid: String?, query: String?) {
        Task.detached(priority: .utility) { _ = await resolve(vid: vid, query: query) }
    }
}
