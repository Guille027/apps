import Foundation
import UIKit
import YouTubeKit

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

    var activeCount: Int { jobs.filter { !$0.done && !$0.failed }.count }

    func add(videoId: String? = nil, query: (String, String?)? = nil, title: String, list: String?, audio: Bool = true, onDone: ((Job) -> Void)? = nil) -> Job {
        let j = Job(videoId: videoId, query: query, title: title, list: list, audio: audio)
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
            // 3) stream: si el vídeo elegido no da audio, se prueban otros resultados
            var candidates = [videoId]
            var picked: (YouTubeKit.Stream, String)?
            var tried = 0
            while picked == nil && tried < candidates.count {
                let cid = candidates[tried]; tried += 1
                picked = await Downloader.stream(for: cid, audio: j.audio)
                if picked == nil && tried == candidates.count && candidates.count == 1 {
                    let q = j.query.map { (($0.1 ?? "") + " " + $0.0) } ?? name
                    let more = await YtFind.webSearch(q).map { $0.id }.filter { $0 != videoId }.prefix(3)
                    candidates.append(contentsOf: more)
                }
            }
            guard let pk = picked else { throw DLError.msg("Sin audio disponible") }
            let st = pk.0, ext = pk.1
            // 4) descarga por trozos (YouTube limita la velocidad sin «Range»)
            j.status = "Descargando"
            let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + ext)
            try await chunked(st.url, to: tmp) { p in Task { @MainActor in j.progress = p } }
            let folder = Library.shared.folder(for: j.list)
            let dest = Library.shared.uniqueURL(folder.appendingPathComponent(Library.clean(name) + "." + ext))
            try FileManager.default.moveItem(at: tmp, to: dest)
            j.resultId = dest.path.replacingOccurrences(of: Library.shared.root.path + "/", with: "")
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
            if case DLError.msg(let m) = error { j.status = m } else { j.status = "Error: " + error.localizedDescription }
            objectWillChange.send()
        }
    }

    enum DLError: Error { case msg(String) }

    /// Mejor stream de un vídeo: audio m4a, otro audio o, si no hay, el vídeo con sonido.
    nonisolated static func stream(for id: String, audio: Bool) async -> (YouTubeKit.Stream, String)? {
        for attempt in 0..<2 {
            let yt = attempt == 0 ? YouTube(videoID: id, methods: [.local]) : YouTube(videoID: id, methods: [.remote])
            let streams: [YouTubeKit.Stream]
            do { streams = try await yt.streams } catch {
                NSLog("SURCO streams %@ intento %d error: %@", id, attempt, String(describing: error)); continue
            }
            NSLog("SURCO streams %@ intento %d: %d total, %d audio, %d progresivos", id, attempt, streams.count, streams.filterAudioOnly().count, streams.filterVideoAndAudio().count)
            if streams.isEmpty { continue }
            if audio {
                if let s = streams.filterAudioOnly().filter({ $0.fileExtension == .m4a }).highestAudioBitrateStream() { return (s, "m4a") }
                if let s = streams.filterAudioOnly().highestAudioBitrateStream(), s.isNativelyPlayable { return (s, s.fileExtension.rawValue) }
                if let s = streams.filterVideoAndAudio().filter({ $0.isNativelyPlayable }).highestResolutionStream() { return (s, "m4a") }
            } else {
                if let s = streams.filterVideoAndAudio().filter({ $0.isNativelyPlayable }).highestResolutionStream() { return (s, "mp4") }
            }
        }
        return nil
    }

    nonisolated private func chunked(_ url: URL, to file: URL, progress: @escaping (Double) -> Void) async throws {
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
            req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", forHTTPHeaderField: "User-Agent")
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
