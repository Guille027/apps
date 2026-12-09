import Foundation
import AVFoundation
import YouTubeKit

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
        lock.lock(); let bad = badVideo; lock.unlock()
        if let v = id, bad.contains(v), query != nil { id = nil }   // esa versión falló: probar otra
        if id == nil, let q = query {
            lock.lock(); id = ids[q]; lock.unlock()
            if let v = id, bad.contains(v) { id = nil }
            if id == nil {
                let parts = q.components(separatedBy: "|")
                let artist = parts.count > 1 ? parts[0] : nil
                let title = parts.count > 1 ? parts[1] : q
                id = await YtFind.find(title: title, artist: artist?.isEmpty == true ? nil : artist)?.id
                if let v = id, bad.contains(v) { id = await alternative(q) }
                if let v = id { lock.lock(); ids[q] = v; lock.unlock() }
            }
        }
        guard let v = id else { return nil }
        if let l = await link(v) { return l }
        // sin enlace para ese vídeo: otras dos versiones de la misma canción
        guard let q = query else { return nil }
        markBad(v, query: q)
        for _ in 0..<2 {
            guard let alt = await alternative(q) else { break }
            if let l = await link(alt) { lock.lock(); ids[q] = alt; lock.unlock(); save(); return l }
            markBad(alt, query: q)
        }
        return nil
    }

    private static var badVideo: Set<String> = []

    /// Esa versión no se puede reproducir: no se vuelve a usar para esa canción.
    static func markBad(_ v: String, query: String?) {
        lock.lock(); badVideo.insert(v); if let q = query, ids[q] == v { ids[q] = nil }; lock.unlock(); save()
    }

    /// Otra versión de la canción en YouTube (audio oficial, letra…) que no haya fallado ya.
    static func alternative(_ q: String) async -> String? {
        let text = q.replacingOccurrences(of: "|", with: " ")
        lock.lock(); let bad = badVideo; lock.unlock()
        for extra in ["", " audio", " lyrics"] {
            for v in await YtFind.webSearch(text + extra).prefix(6) where !bad.contains(v.id) { return v.id }
        }
        return nil
    }

    private static func link(_ v: String) async -> (URL, String, String)? {
        lock.lock()
        if let c = cache[v], Date().timeIntervalSince(c.2) < 4 * 3600 { lock.unlock(); return (c.0, c.1, v) }
        lock.unlock()
        lock.lock(); let skipVR = badVR.contains(v); lock.unlock()
        let t0 = Date()
        // carrera: el primero que dé un enlace que funciona, gana
        let r: (URL, String, String)? = await withTaskGroup(of: (URL, String, String)?.self) { g in
            // varios «clientes» de YouTube a la vez (como yt-dlp); casi todos contestan en ~0,3 s
            for c in Streamer.clients where !(skipVR && c.name == "VR") {
                g.addTask {
                    let (res, why) = await clientStream(v, c)
                    guard let u = res else { note(c.name + " " + why, t0, false); return nil }
                    note(c.name, t0, true)
                    return (u.0, u.1, c.name)
                }
            }
            // YouTubeKit (lento pero seguro): sus dos modos a la vez en vez de uno detrás de otro
            for remote in [false, true] {
                g.addTask {
                    let name = remote ? "YouTubeKit remoto" : "YouTubeKit"
                    guard let s = await kit(v, remote: remote) else { note(name, t0, false); return nil }
                    note(name, t0, true)
                    return (s.0, s.1, name)
                }
            }
            for await x in g { if let x = x { g.cancelAll(); return x } }
            return nil
        }
        if r == nil { note("ninguno", t0, false) }
        guard let r = r else { return nil }
        let res = (r.0, r.1)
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

    // ---------- clientes de YouTube (los mismos que usa yt-dlp) ----------
    struct Client { let name: String; let id: Int; let version: String; let ua: String; let extra: [String: Any] }
    static let clients: [Client] = [
        Client(name: "visionOS", id: 101, version: "1.02",
               ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
               extra: ["clientName": "VISIONOS", "deviceMake": "Apple", "deviceModel": "RealityDevice17,1", "osName": "visionOS", "osVersion": "26.5.23O471"]),
        Client(name: "iOS", id: 5, version: "21.26.4",
               ua: "com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
               extra: ["clientName": "IOS", "deviceMake": "Apple", "deviceModel": "iPhone16,2", "osName": "iPhone", "osVersion": "18.3.2.22D82"]),
        Client(name: "iOS Producer", id: 92, version: "0.147.945",
               ua: "com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
               extra: ["clientName": "IOS_PRODUCER", "deviceMake": "Apple", "deviceModel": "iPhone16,2", "osName": "iPhone", "osVersion": "18.3.2.22D82"]),
        Client(name: "VR", id: 28, version: "1.65.10",
               ua: "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
               extra: ["clientName": "ANDROID_VR", "deviceMake": "Oculus", "deviceModel": "Quest 3", "androidSdkVersion": 32, "osName": "Android", "osVersion": "12L"]),
    ]
    private static var visitor: String?

    /// Pide el vídeo como ese cliente. Devuelve el audio directo (comprobado) o, si no hay, la lista HLS.
    static func clientStream(_ id: String, _ c: Client) async -> ((URL, String)?, String) {
        var client = c.extra
        client["clientVersion"] = c.version; client["hl"] = "es"; client["gl"] = "ES"
        lock.lock(); let vd = visitor; lock.unlock()
        if let vd = vd { client["visitorData"] = vd }
        let body: [String: Any] = ["context": ["client": client], "videoId": id, "contentCheckOk": true, "racyCheckOk": true]
        var req = URLRequest(url: URL(string: "https://www.youtube.com/youtubei/v1/player?prettyPrint=false")!, timeoutInterval: 8)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(c.ua, forHTTPHeaderField: "User-Agent")
        req.setValue(String(c.id), forHTTPHeaderField: "X-YouTube-Client-Name")
        req.setValue(c.version, forHTTPHeaderField: "X-YouTube-Client-Version")
        if let vd = vd { req.setValue(vd, forHTTPHeaderField: "X-Goog-Visitor-Id") }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        guard let res = try? await URLSession.shared.data(for: req) else { return (nil, "(sin red)") }
        guard let o = try? JSONSerialization.jsonObject(with: res.0) as? [String: Any] else {
            return (nil, "(HTTP \((res.1 as? HTTPURLResponse)?.statusCode ?? 0))")
        }
        if vd == nil, let nv = (o["responseContext"] as? [String: Any])?["visitorData"] as? String { lock.lock(); visitor = nv; lock.unlock() }
        let ps = o["playabilityStatus"] as? [String: Any]
        let status = ps?["status"] as? String ?? "?"
        guard status == "OK", let sd = o["streamingData"] as? [String: Any] else {
            return (nil, "(\(status): \(String((ps?["reason"] as? String ?? "").prefix(40))))")
        }
        let fmts = (sd["adaptiveFormats"] as? [[String: Any]] ?? [])
            .filter { ($0["mimeType"] as? String ?? "").hasPrefix("audio/mp4") && $0["url"] != nil }
            .sorted { (($0["bitrate"] as? NSNumber)?.intValue ?? 0) > (($1["bitrate"] as? NSNumber)?.intValue ?? 0) }
        if let f = fmts.first, let u = URL(string: f["url"] as? String ?? "") {
            if await ok(u, ua: c.ua) { return ((u, c.ua), "") }
        }
        if let h = sd["hlsManifestUrl"] as? String, let u = URL(string: h) { return ((u, c.ua), "") }
        return (nil, fmts.isEmpty ? "(sin enlaces)" : "(enlace 403)")
    }

    /// YouTubeKit en un solo modo (local o remoto).
    static func kit(_ id: String, remote: Bool) async -> (URL, String)? {
        let yt = YouTube(videoID: id, methods: [remote ? .remote : .local])
        guard let streams = try? await yt.streams, !streams.isEmpty else { return nil }
        let ua = Downloader.safariUA
        if let s = streams.filterAudioOnly().filter({ $0.fileExtension == .m4a }).highestAudioBitrateStream() { return (s.url, ua) }
        if let s = streams.filterAudioOnly().highestAudioBitrateStream(), s.isNativelyPlayable { return (s.url, ua) }
        if let s = streams.filterVideoAndAudio().filter({ $0.isNativelyPlayable }).highestResolutionStream() { return (s.url, ua) }
        return nil
    }

    // ---------- diagnóstico (Ajustes › Velocidad al escuchar) ----------
    private(set) static var diag: [String] = []
    static func note(_ what: String, _ t0: Date, _ good: Bool) {
        let line = String(format: "%@ %.1f s  %@", good ? "✓" : "✗", Date().timeIntervalSince(t0), what)
        lock.lock(); diag.append(line); if diag.count > 24 { diag.removeFirst(diag.count - 24) }; lock.unlock()
    }

    /// ¿El enlace deja leer? (YouTube a veces da enlaces que luego responden 403)
    private static func ok(_ u: URL, ua: String) async -> Bool {
        var req = URLRequest(url: u, timeoutInterval: 4)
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
