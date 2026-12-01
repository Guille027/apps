import Foundation

/// Consigue el enlace para escuchar una canción desde YouTube sin descargarla.
enum Streamer {
    private static var cache: [String: (URL, String, Date)] = [:]
    private static let lock = NSLock()

    /// Devuelve (url del audio, user-agent, id del vídeo)
    static func resolve(vid: String?, query: String?) async -> (URL, String, String)? {
        var id = vid
        if id == nil, let q = query {
            let parts = q.components(separatedBy: "|")
            let artist = parts.count > 1 ? parts[0] : nil
            let title = parts.count > 1 ? parts[1] : q
            id = await YtFind.find(title: title, artist: artist)?.id
        }
        guard let v = id else { return nil }
        lock.lock()
        if let c = cache[v], Date().timeIntervalSince(c.2) < 4 * 3600 { lock.unlock(); return (c.0, c.1, v) }
        lock.unlock()
        let s: (URL, String, String)?
        if let k = await Downloader.kitStream(v, audio: true) { s = k } else { s = await Downloader.vrStream(v, audio: true) }
        guard let r = s else { return nil }
        lock.lock(); cache[v] = (r.0, r.2, Date()); lock.unlock()
        return (r.0, r.2, v)
    }

    /// Prepara de antemano la siguiente (para que no haya espera entre canciones).
    static func warm(vid: String?, query: String?) {
        Task.detached(priority: .utility) { _ = await resolve(vid: vid, query: query) }
    }
}
