import Foundation
import UIKit
import YouTubeKit
import AVFoundation
import Combine

/// Mantiene la app despierta en segundo plano mientras hay descargas y no suena nada:
/// un sonido en silencio (mezclado con otras apps, así no corta tu Spotify ni nada).
/// En cuanto Surco vuelve a sonar o acaban las descargas, se quita.
@MainActor
enum KeepAlive {
    private static var player: AVAudioPlayer?

    static var on: Bool { player != nil }

    static func start() {
        guard player == nil else { return }
        let ses = AVAudioSession.sharedInstance()
        try? ses.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? ses.setActive(true)
        guard let p = try? AVAudioPlayer(data: silence()) else { return }
        p.numberOfLoops = -1
        p.volume = 0
        p.play()
        player = p
        NSLog("SURCO descargas: sigo despierta en segundo plano")
    }

    static func stop() {
        guard let p = player else { return }
        p.stop(); player = nil
        // vuelve el modo normal de reproductor (sale en la pantalla de bloqueo, etc.)
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
    }

    /// 1 s de silencio en WAV
    private static func silence() -> Data {
        let rate = 8000, n = rate
        var d = Data()
        func u32(_ v: Int) { var x = UInt32(v).littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: Int) { var x = UInt16(v).littleEndian; d.append(Data(bytes: &x, count: 2)) }
        d.append("RIFF".data(using: .ascii)!); u32(36 + n * 2); d.append("WAVE".data(using: .ascii)!)
        d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16)
        d.append("data".data(using: .ascii)!); u32(n * 2); d.append(Data(count: n * 2))
        return d
    }
}

/// Descargas de YouTube (audio m4a o vídeo mp4) a una lista.
@MainActor
final class Downloader: ObservableObject {
    static let shared = Downloader()

    final class Job: ObservableObject, Identifiable {
        let id = UUID()
        var videoId: String?
        var query: (String, String?)?      // (título, artista) a buscar en YouTube
        let list: String?
        let audio: Bool
        var cover: String?
        var cloudId: String?
        @Published var title: String
        @Published var status = "En cola"
        @Published var progress: Double = 0
        @Published var done = false
        @Published var failed = false
        var resultId: String?
        var onDone: ((Job) -> Void)?
        init(videoId: String?, query: (String, String?)?, title: String, list: String?, audio: Bool) {
            self.videoId = videoId; self.query = query; self.title = title; self.list = list; self.audio = audio
        }
    }

    @Published var jobs: [Job] = []
    private var running = 0
    private let maxParallel = 2
    var onFinished: ((Job) -> Void)?
    private var bgTask: UIBackgroundTaskIdentifier = .invalid
    private var subs: Set<AnyCancellable> = []
    private var inBackground = false

    init() {
        NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)
            .sink { [weak self] _ in Task { @MainActor in self?.inBackground = true; self?.checkAwake() } }.store(in: &subs)
        NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)
            .sink { [weak self] _ in Task { @MainActor in self?.inBackground = false; self?.checkAwake() } }.store(in: &subs)
        // más tarde: aquí aún se está creando AppModel/Player (pedirlos ahora colgaría la app al abrir)
        DispatchQueue.main.async { [weak self] in
            guard let s = self else { return }
            Player.shared.$isPlaying
                .sink { [weak s] _ in Task { @MainActor in s?.checkAwake() } }.store(in: &s.subs)
        }
    }

    /// Con la app fuera y descargas pendientes, que no se duerma (si ya suena música, ya está despierta).
    func checkAwake() {
        let need = inBackground && running > 0 && !Player.shared.isPlaying
        if need { KeepAlive.start() } else if KeepAlive.on && (!inBackground || running == 0) && !Player.shared.isPlaying { KeepAlive.stop() }
        else if KeepAlive.on && Player.shared.isPlaying { KeepAlive.stop() }
    }

    var activeCount: Int { jobs.filter { !$0.done && !$0.failed }.count }

    func add(videoId: String? = nil, query: (String, String?)? = nil, title: String, list: String?, audio: Bool = true, cover: String? = nil, onDone: ((Job) -> Void)? = nil) -> Job {
        let j = Job(videoId: videoId, query: query, title: title, list: list, audio: audio)
        j.cover = cover
        j.onDone = onDone
        jobs.insert(j, at: 0)
        pump()
        return j
    }

    func clearFinished() { jobs.removeAll { $0.done || $0.failed } }

    func retry(_ j: Job) {
        j.failed = false; j.status = "En cola"; j.progress = 0
        objectWillChange.send()
        pump()
    }

    private func pump() {
        let waiting = jobs.reversed().filter { !$0.done && !$0.failed && $0.status == "En cola" }
        for j in waiting {
            if running >= maxParallel { break }
            running += 1
            j.status = "Buscando…"
            beginBackground()
            checkAwake()
            Task { await self.run(j) }
        }
    }

    private func beginBackground() {
        if bgTask == .invalid {
            bgTask = UIApplication.shared.beginBackgroundTask(withName: "descargas") { [weak self] in
                guard let s = self else { return }
                UIApplication.shared.endBackgroundTask(s.bgTask); s.bgTask = .invalid
            }
        }
    }

    private func finishOne() {
        running -= 1
        pump()
        if running == 0 && bgTask != .invalid { UIApplication.shared.endBackgroundTask(bgTask); bgTask = .invalid }
        checkAwake()
    }

    private func run(_ j: Job) async {
        defer { finishOne() }
        do {
            // 1) vídeo
            var vid = j.videoId
            if vid == nil, let q = j.query {
                guard let hit = await YtFind.find(title: q.0, artist: q.1) else { throw DLError.msg("No se encontró en YouTube") }
                vid = hit.id
            }
            guard let videoId = vid else { throw DLError.msg("Enlace no válido") }
            j.videoId = videoId
            // 2) nombre del archivo
            var name = j.title
            if j.query != nil, let q = j.query { name = (q.1.map { "\($0) - " } ?? "") + q.0 }
            else if name.isEmpty || name == videoId || name.hasPrefix("http") { name = await YtFind.title(of: videoId) ?? videoId }
            j.title = name
            j.status = "Preparando…"
            // 3) se prueban fuentes (cliente VR y YouTubeKit) y, si ninguna va, otros resultados
            var candidates = [videoId]
            var tried = 0
            var got: (URL, String)?    // (archivo temporal, extensión)
            var lastErr: Error = DLError.msg("YouTube no deja bajarla ahora")
            while got == nil && tried < candidates.count {
                let cid = candidates[tried]; tried += 1
                for method in 0..<2 where got == nil {
                    let src = method == 0 ? await Downloader.vrStream(cid, audio: j.audio) : await Downloader.kitStream(cid, audio: j.audio)
                    guard let sv = src else { continue }
                    let u = sv.0, ext = sv.1, ua = sv.2
                    j.status = "Descargando"
                    let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + ext)
                    do {
                        try await chunked(u, ua: ua, to: tmp) { p in Task { @MainActor in j.progress = p } }
                        got = (tmp, ext)
                    } catch {
                        NSLog("SURCO fuente %d de %@ falló: %@", method, cid, String(describing: error))
                        lastErr = error
                        try? FileManager.default.removeItem(at: tmp)
                        j.progress = 0
                    }
                }
                if got == nil && tried == candidates.count && candidates.count == 1 {
                    j.status = "Buscando otra versión…"
                    let q = j.query.map { (($0.1 ?? "") + " " + $0.0) } ?? name
                    let more = await YtFind.webSearch(q).map { $0.id }.filter { $0 != videoId }.prefix(3)
                    candidates.append(contentsOf: more)
                }
            }
            guard let g = got else { throw lastErr }
            var tmp = g.0, ext = g.1
            // calidad elegida (y archivo «normal» con la duración bien)
            if j.audio {
                j.status = "Ajustando calidad…"
                let conv = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
                do {
                    let art = await Downloader.artwork(cover: j.cover, videoId: videoId)
                    try await Transcode.convert(tmp, to: conv, kbps: Quality.current.encode, art: art, title: name)
                    try? FileManager.default.removeItem(at: tmp)
                    tmp = conv; ext = "m4a"
                } catch {
                    NSLog("SURCO conversión falló: %@", String(describing: error))
                    try? FileManager.default.removeItem(at: conv)
                }
            }
            let folder = Library.shared.folder(for: j.list)
            let dest = Library.shared.uniqueURL(folder.appendingPathComponent(Library.clean(name) + "." + ext))
            try FileManager.default.moveItem(at: tmp, to: dest)
            j.resultId = Library.shared.relId(dest)
            j.progress = 1
            NSLog("SURCO descarga hecha %@", j.title)
            j.status = "Hecho"
            j.done = true
            objectWillChange.send()
            j.onDone?(j)
            onFinished?(j)
        } catch {
            NSLog("SURCO descarga fallida %@: %@", j.title, String(describing: error))
            j.failed = true
            if case DLError.msg(let m) = error { j.status = m } else { j.status = "YouTube no la deja bajar ahora · reintenta" }
            objectWillChange.send()
        }
    }

    enum DLError: Error { case msg(String) }

    /// Carátula para meter en el archivo: la del álbum/Mix (Deezer) o la imagen de YouTube recortada en cuadrado.
    nonisolated static func artwork(cover: String?, videoId: String) async -> Data? {
        var urls: [String] = []
        if let c = cover { urls.append(c.replacingOccurrences(of: "250x250", with: "500x500")); urls.append(c) }
        urls += ["https://i.ytimg.com/vi/\(videoId)/maxresdefault.jpg", "https://i.ytimg.com/vi/\(videoId)/hqdefault.jpg"]
        for u in urls {
            guard let url = URL(string: u), let r = try? await URLSession.shared.data(from: url),
                  (r.1 as? HTTPURLResponse)?.statusCode == 200, let img = UIImage(data: r.0), img.size.width > 130 else { continue }
            let side = min(img.size.width, img.size.height)
            // las miniaturas de YouTube llevan bandas: se recorta el centro
            let crop = CGRect(x: (img.size.width - side) / 2, y: (img.size.height - side) / 2, width: side, height: side)
            let out = UIGraphicsImageRenderer(size: CGSize(width: 500, height: 500)).image { _ in
                if let cg = img.cgImage?.cropping(to: CGRect(x: crop.minX * img.scale, y: crop.minY * img.scale, width: crop.width * img.scale, height: crop.height * img.scale)) {
                    UIImage(cgImage: cg).draw(in: CGRect(x: 0, y: 0, width: 500, height: 500))
                } else { img.draw(in: CGRect(x: 0, y: 0, width: 500, height: 500)) }
            }
            return out.jpegData(compressionQuality: 0.85)
        }
        return nil
    }

    static let safariUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
    static let vrUA = "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"

    /// Mejor stream de un vídeo: primero como yt-dlp (cliente de YouTube VR, enlaces directos),
    /// y si no, YouTubeKit. Devuelve (url, extensión, user-agent para bajarlo).
    nonisolated static func kitStream(_ id: String, audio: Bool) async -> (URL, String, String)? {
        for attempt in 0..<2 {
            let yt = attempt == 0 ? YouTube(videoID: id, methods: [.local]) : YouTube(videoID: id, methods: [.remote])
            let streams: [YouTubeKit.Stream]
            do { streams = try await yt.streams } catch {
                NSLog("SURCO streams %@ intento %d error: %@", id, attempt, String(describing: error)); continue
            }
            NSLog("SURCO streams %@ intento %d: %d total, %d audio, %d progresivos", id, attempt, streams.count, streams.filterAudioOnly().count, streams.filterVideoAndAudio().count)
            if streams.isEmpty { continue }
            if audio {
                if let s = streams.filterAudioOnly().filter({ $0.fileExtension == .m4a }).highestAudioBitrateStream() { return (s.url, "m4a", safariUA) }
                if let s = streams.filterAudioOnly().highestAudioBitrateStream(), s.isNativelyPlayable { return (s.url, s.fileExtension.rawValue, safariUA) }
                if let s = streams.filterVideoAndAudio().filter({ $0.isNativelyPlayable }).highestResolutionStream() { return (s.url, "m4a", safariUA) }
            } else {
                if let s = streams.filterVideoAndAudio().filter({ $0.isNativelyPlayable }).highestResolutionStream() { return (s.url, "mp4", safariUA) }
            }
        }
        return nil
    }

    nonisolated static func vrStream(_ id: String, audio: Bool) async -> (URL, String, String)? {
        let client: [String: Any] = ["clientName": "ANDROID_VR", "clientVersion": "1.65.10", "deviceMake": "Oculus", "deviceModel": "Quest 3",
                                     "androidSdkVersion": 32, "osName": "Android", "osVersion": "12L", "hl": "es", "gl": "ES"]
        let body: [String: Any] = ["context": ["client": client], "videoId": id, "contentCheckOk": true, "racyCheckOk": true]
        var req = URLRequest(url: URL(string: "https://www.youtube.com/youtubei/v1/player?prettyPrint=false")!, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(vrUA, forHTTPHeaderField: "User-Agent")
        req.setValue("28", forHTTPHeaderField: "X-YouTube-Client-Name")
        req.setValue("1.65.10", forHTTPHeaderField: "X-YouTube-Client-Version")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        guard let res = try? await URLSession.shared.data(for: req),
              let o = try? JSONSerialization.jsonObject(with: res.0) as? [String: Any] else { return nil }
        let ps = o["playabilityStatus"] as? [String: Any]
        let sd = o["streamingData"] as? [String: Any]
        NSLog("SURCO vr %@: %@ %@", id, (ps?["status"] as? String) ?? "-", (ps?["reason"] as? String) ?? "")
        guard (ps?["status"] as? String) == "OK", let sd = sd else { return nil }
        if audio {
            let fmts = (sd["adaptiveFormats"] as? [[String: Any]] ?? [])
                .filter { ($0["mimeType"] as? String ?? "").hasPrefix("audio/mp4") && $0["url"] != nil }
                .sorted { (($0["bitrate"] as? NSNumber)?.intValue ?? 0) > (($1["bitrate"] as? NSNumber)?.intValue ?? 0) }
            if let f = fmts.first, let u = URL(string: f["url"] as? String ?? "") { return (u, "m4a", vrUA) }
        }
        let prog = (sd["formats"] as? [[String: Any]] ?? []).filter { ($0["mimeType"] as? String ?? "").hasPrefix("video/mp4") && $0["url"] != nil }
        if let f = prog.last, let u = URL(string: f["url"] as? String ?? "") { return (u, audio ? "m4a" : "mp4", vrUA) }
        return nil
    }

    nonisolated private func chunked(_ url: URL, ua: String, to file: URL, progress: @escaping (Double) -> Void) async throws {
        FileManager.default.createFile(atPath: file.path, contents: nil)
        let h = try FileHandle(forWritingTo: file)
        defer { try? h.close() }
        let chunk: Int64 = 9_500_000
        var start: Int64 = 0
        var total: Int64 = -1
        var fails = 0
        while total < 0 || start < total {
            var req = URLRequest(url: url, timeoutInterval: 30)
            req.setValue("bytes=\(start)-\(start + chunk - 1)", forHTTPHeaderField: "Range")
            req.setValue(ua, forHTTPHeaderField: "User-Agent")
            do {
                let (d, resp) = try await URLSession.shared.data(for: req)
                guard let http = resp as? HTTPURLResponse, http.statusCode == 206 || http.statusCode == 200 else { throw URLError(.badServerResponse) }
                if let cr = http.value(forHTTPHeaderField: "Content-Range"), let slash = cr.lastIndex(of: "/"), let t = Int64(cr[cr.index(after: slash)...]) {
                    total = t
                } else if http.statusCode == 200 {
                    total = Int64(d.count)
                }
                if d.isEmpty { break }
                try h.write(contentsOf: d)
                start += Int64(d.count)
                fails = 0
                if total > 0 { progress(Double(start) / Double(total)) }
            } catch {
                fails += 1
                if fails > 4 { throw error }
                try await Task.sleep(nanoseconds: 1_500_000_000)
            }
        }
        if start < 1000 { throw DLError.msg("Descarga vacía") }
    }
}
