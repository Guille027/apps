import Foundation
import AVFoundation
import MediaPlayer
import UIKit

/// Reproductor con cola, aleatorio, repetir, controles de la pantalla de bloqueo y
/// registro de escuchas. La cola puede crecer mientras suena (descargas en curso).
@MainActor
final class Player: ObservableObject {
    static let shared = Player()

    struct QItem: Codable, Equatable {
        let id: String       // id de la canción (ruta relativa)
        let path: String     // ruta absoluta del archivo
        let title: String
        let sub: String
        let isAudio: Bool
        var vid: String? = nil      // en la nube: vídeo de YouTube
        var query: String? = nil    // o «artista|título» para buscarlo
        var cover: String? = nil
        var dlList: String? = nil   // si se descarga mientras suena, a qué lista va
        var url: URL { URL(fileURLWithPath: path) }
        var isStream: Bool { vid != nil || query != nil }
    }

    @Published private(set) var buffering = false
    /// Duración real en streaming (YouTube la manda en el enlace; el archivo «troceado» la calcula mal)
    private var durOverride: Double?
    private var endFired = false
    private var failObs: NSKeyValueObservation?
    private var tries = 0
    private var stallCheck: Date?
    private var lastT: Double = 0
    private var streamToken = UUID()

    @Published private(set) var queue: [QItem] = []
    @Published private(set) var order: [Int] = []
    @Published private(set) var pos = 0
    @Published private(set) var isPlaying = false
    @Published var time: Double = 0
    @Published var duration: Double = 0
    @Published private(set) var shuffle = false
    @Published var repeatMode = 0       // 0 no, 1 toda la cola, 2 una
    @Published private(set) var fromLabel = ""
    @Published private(set) var sourceKey: String?

    let av = AVPlayer()
    private var timeObs: Any?
    private var endObs: NSObjectProtocol?

    // registro de escuchas
    private var curId: String?
    private var accum: Double = 0
    private var startedAt: Date?
    private var counted = false
    private var flushed: Double = 0
    private var lastCounted: String?
    private var lastCountedAt: Date?

    var current: QItem? { order.indices.contains(pos) && queue.indices.contains(order[pos]) ? queue[order[pos]] : nil }
    var currentIndex: Int? { order.indices.contains(pos) ? order[pos] : nil }

    private init() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
        av.automaticallyWaitsToMinimizeStalling = false
        timeObs = av.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] t in
            Task { @MainActor in
                guard let s = self else { return }
                s.time = t.seconds.isFinite ? t.seconds : 0
                if let o = s.durOverride {
                    if abs(o - s.duration) > 0.5 { s.duration = o; s.updateNowPlaying() }
                    // en streaming el aviso de «fin» a veces no llega: se pasa a la siguiente al llegar al final
                    if s.isPlaying && s.time >= o - 0.35 && !s.endFired { s.endFired = true; s.ended() }
                    // atascada cerca del final (YouTube a veces corta unos segundos antes)
                    if s.isPlaying && abs(s.time - s.lastT) < 0.05 && s.time > o - 10 {
                        if s.stallCheck == nil { s.stallCheck = Date() }
                        else if Date().timeIntervalSince(s.stallCheck!) > 3, !s.endFired { s.endFired = true; s.ended() }
                    } else { s.stallCheck = nil }
                    s.lastT = s.time
                }
                else if let d = s.av.currentItem?.duration.seconds, d.isFinite, d > 0, abs(d - s.duration) > 0.5 { s.duration = d; s.updateNowPlaying() }
                s.evaluate(leaving: false)
            }
        }
        endObs = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            Task { @MainActor in
                guard let s = self, (n.object as? AVPlayerItem) === s.av.currentItem, !s.endFired else { return }
                s.endFired = true
                s.ended()
            }
        }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            Task { @MainActor in
                guard let s = self, let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                if type == .began { s.markPaused() }
                else if let o = n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt, AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume) { s.resume() }
            }
        }
        setupRemote()
        restore()
    }

    // MARK: control

    /// Lo que sonaba antes de la cola actual (para «anterior» desde la primera canción)
    private var history: [QItem] = []

    /// Radio: al acabar la canción buscada, sigue con una parecida (y así sucesivamente)
    var radio = false
    private var radioSeen: Set<String> = []
    private var radioWaiting = false   // acabó la canción y la parecida aún se está buscando
    private var radioBusy = false

    func play(_ items: [QItem], start: Int, label: String, source: String?, shuffle sh: Bool, radio r: Bool = false) {
        guard !items.isEmpty else { return }
        radio = r; radioSeen = []; radioWaiting = false; Radio.reset()
        if let c = current { history.append(c); if history.count > 50 { history.removeFirst() } }
        leaveCurrent()
        queue = items
        fromLabel = label
        sourceKey = source
        shuffle = sh
        let s = max(0, min(start, items.count - 1))
        if sh {
            var rest = Array(0..<items.count).filter { $0 != s }
            rest.shuffle()
            order = [s] + rest
        } else { order = Array(0..<items.count) }
        pos = sh ? 0 : s
        load(autoplay: true)
    }

    func toggle() { isPlaying ? pause() : resume() }

    func resume() {
        guard current != nil else { return }
        KeepAlive.stop()
        try? AVAudioSession.sharedInstance().setActive(true)
        if av.currentItem == nil { if !buffering { load(autoplay: true) }; return }
        if duration > 0 && time >= duration - 0.3 { av.seek(to: .zero) }
        av.play()
        isPlaying = true
        if startedAt == nil { startedAt = Date() }
        updateNowPlaying()
    }

    func pause() {
        av.pause()
        markPaused()
    }

    private func markPaused() {
        isPlaying = false
        if let st = startedAt { accum += Date().timeIntervalSince(st) * 1000; startedAt = nil }
        evaluate(leaving: false); flush()
        updateNowPlaying()
        persist()
    }

    func next() {
        guard !order.isEmpty else { return }
        tries = 0
        leaveCurrent()
        if pos + 1 < order.count { pos += 1 }
        else if radio { radioWaiting = true; radioTopUp(); return }
        else if repeatMode == 1 { pos = 0 }
        else { av.pause(); av.seek(to: .zero); isPlaying = false; updateNowPlaying(); return }
        load(autoplay: true)
    }

    /// Atrás: si lleva más de 3 s, vuelve al principio; si no, a la canción anterior
    /// (aunque fuera de otra lista).
    func prev() {
        if time > 3 { seek(0); return }
        if pos > 0 {
            leaveCurrent()
            pos -= 1
            load(autoplay: true)
            return
        }
        if let h = history.popLast() {
            leaveCurrent()
            queue.append(h)
            order.insert(queue.count - 1, at: 0)
            pos = 0
            load(autoplay: true)
            return
        }
        if repeatMode == 1 && order.count > 1 {
            leaveCurrent(); pos = order.count - 1; load(autoplay: true); return
        }
        seek(0)
    }

    func jump(toOrder p: Int) {
        guard order.indices.contains(p) else { return }
        leaveCurrent()
        pos = p
        load(autoplay: true)
    }

    func seek(_ t: Double) {
        av.seek(to: CMTime(seconds: t, preferredTimescale: 600))
        time = t
        updateNowPlaying()
    }

    func setShuffle(_ on: Bool) {
        guard on != shuffle, let cur = currentIndex else { shuffle = on; return }
        shuffle = on
        if on {
            var rest = Array(0..<queue.count).filter { $0 != cur }
            rest.shuffle()
            order = [cur] + rest
            pos = 0
        } else {
            order = Array(0..<queue.count)
            pos = cur
        }
        persist()
    }

    func cycleRepeat() { repeatMode = (repeatMode + 1) % 3; persist() }

    /// Añade canciones al final (o justo después de la actual). En aleatorio van siempre por delante.
    func add(_ items: [QItem], next: Bool = false) {
        let fresh = items.filter { it in !queue.contains { $0.id == it.id } }
        guard !fresh.isEmpty else { return }
        if queue.isEmpty {
            play(fresh, start: 0, label: "Tu cola", source: nil, shuffle: false)
            return
        }
        let base = queue.count
        queue.append(contentsOf: fresh)
        let newIdx = Array(base..<queue.count)
        if next {
            order.insert(contentsOf: newIdx, at: pos + 1)
        } else if shuffle {
            for i in newIdx {
                let at = Int.random(in: (pos + 1)...order.count)
                order.insert(i, at: at)
            }
        } else {
            order.append(contentsOf: newIdx)
        }
        persist()
    }

    func remove(atOrder p: Int) {
        guard order.indices.contains(p), p != pos else { return }
        order.remove(at: p)
        if p < pos { pos -= 1 }
        persist()
    }

    func move(fromOrder a: Int, to b: Int) {
        guard order.indices.contains(a), a != pos else { return }
        let v = order.remove(at: a)
        var t = b
        if a < pos { pos -= 1 }
        t = max(pos + 1, min(t, order.count))
        order.insert(v, at: t)
        persist()
    }

    /// Cuando un archivo cambia de sitio (Guardar una nueva del Mix), actualiza la cola.
    func relocate(oldId: String, newId: String, newPath: String) {
        for i in queue.indices where queue[i].id == oldId {
            let q = queue[i]
            queue[i] = QItem(id: newId, path: newPath, title: q.title, sub: q.sub, isAudio: q.isAudio)
        }
        if curId == oldId { curId = newId }
    }

    func stop() {
        leaveCurrent()
        av.replaceCurrentItem(with: nil)
        queue = []; order = []; pos = 0; isPlaying = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        persist()
    }

    private func ended() {
        evaluate(leaving: true); flush()
        if repeatMode == 2 { av.seek(to: .zero); av.play(); resetTracking(); endFired = false; return }
        if radio && pos + 1 >= order.count {
            // radio: nunca se para ni vuelve a empezar; espera a la parecida y pasa a ella
            radioWaiting = true
            radioTopUp()
            return
        }
        if pos + 1 < order.count || repeatMode == 1 {
            pos = pos + 1 < order.count ? pos + 1 : 0
            load(autoplay: true)
        } else {
            isPlaying = false
            av.seek(to: .zero)
            if let st = startedAt { accum += Date().timeIntervalSince(st) * 1000; startedAt = nil }
            updateNowPlaying()
        }
    }

    /// Con la radio puesta, siempre hay una parecida preparada detrás de la que suena.
    private func radioTopUp() {
        guard radio, !radioBusy, pos >= order.count - 1, let q = current else { return }
        radioBusy = true
        radioSeen.insert(Explore.norm(Engine.song(q.title)))
        let c = Explore.credits(q.query.map { qq in qq.replacingOccurrences(of: "|", with: " - ") } ?? q.title)
        let seen = radioSeen
        Task {
            var s = await Radio.similar(artist: c.artists.first ?? q.sub, title: c.song, seen: seen, vid: q.vid)
            if s == nil { Radio.ytMode = true; s = await Radio.similar(artist: c.artists.first ?? q.sub, title: c.song, seen: seen, vid: q.vid) }
            radioBusy = false
            guard radio else { return }
            guard let s = s else {
                // no salió ninguna (sin red, etc.): reintenta en un rato si ya hace falta
                if radioWaiting { try? await Task.sleep(nanoseconds: 3_000_000_000); radioTopUp() }
                return
            }
            radioSeen.insert(Explore.norm(s.title))
            add(Explore.items([s]))
            if radioWaiting, pos + 1 < order.count {
                radioWaiting = false
                leaveCurrent(); pos += 1; load(autoplay: true)
            }
        }
    }

    /// Al llegar a la última de una lista (sin «repetir»), lo siguiente serán canciones
    /// parecidas a las de esa lista, en vez de pararse o volver a empezar.
    private func autoArm() {
        guard !radio, repeatMode == 0, !order.isEmpty, pos >= order.count - 1 else { return }
        var seeds: [(String, String)] = []
        var seen = Set<String>()
        for q in queue {
            let c = Explore.credits(q.query.map { $0.replacingOccurrences(of: "|", with: " - ") } ?? q.title)
            seen.insert(Explore.norm(c.song))
            if let a = c.artists.first ?? (q.sub.isEmpty ? nil : q.sub) { seeds.append((a, c.song)) }
        }
        radio = true
        radioSeen = seen
        Radio.reset()
        radioBusy = true
        Task {
            await Radio.seed(seeds)
            radioBusy = false
            radioTopUp()
        }
    }

    private func load(autoplay: Bool) {
        guard let q = current else { return }
        autoArm()
        radioTopUp()
        var path = q.path
        if !FileManager.default.fileExists(atPath: path), let done = Library.shared.state.cloudDone[q.id] {
            path = Library.shared.root.appendingPathComponent(done).path   // ya se descargó
        }
        let local = !path.isEmpty && FileManager.default.fileExists(atPath: path)
        if !local && !q.isStream {
            // archivo borrado o movido: saltar
            if pos + 1 < order.count { pos += 1; load(autoplay: autoplay) } else { isPlaying = false }
            return
        }
        KeepAlive.stop()
        try? AVAudioSession.sharedInstance().setActive(true)
        streamToken = UUID()
        durOverride = nil
        endFired = false
        time = 0
        duration = 0
        curId = q.id
        if local {
            buffering = false
            av.replaceCurrentItem(with: AVPlayerItem(url: URL(fileURLWithPath: path)))
            resetTracking()
            if autoplay { av.play(); isPlaying = true; startedAt = Date() } else { isPlaying = false }
        } else {
            // desde internet: suena en cuanto YouTube responde
            av.replaceCurrentItem(with: nil)
            buffering = true
            isPlaying = autoplay
            resetTracking(); startedAt = nil
            let token = streamToken
            Task {
                let r = await Streamer.resolve(vid: q.vid, query: q.query)
                guard token == self.streamToken, self.current?.id == q.id else { return }
                self.buffering = false
                guard let r = r else {
                    AppModel.shared.toast("No se pudo poner «\(Engine.song(q.title))»")
                    if self.pos + 1 < self.order.count { self.next() } else { self.isPlaying = false }
                    return
                }
                if q.id.hasPrefix("nube:") { Library.shared.setCloudVideo(q.id, videoId: r.2) }
                if let dur = URLComponents(url: r.0, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "dur" })?.value,
                   let d = Double(dur), d > 0 { self.durOverride = d; self.duration = d }
                let asset = Streamer.asset(r.2, url: r.0, ua: r.1)
                let item = AVPlayerItem(asset: asset)
                item.preferredForwardBufferDuration = 3
                if r.0.absoluteString.contains("m3u8") || r.0.absoluteString.contains("hls_") {
                    // lista HLS (cliente de iPhone): la variante más ligera, solo hace falta el audio
                    item.preferredPeakBitRate = 200_000
                    item.preferredMaximumResolution = CGSize(width: 256, height: 144)
                }
                self.av.replaceCurrentItem(with: item)
                // si falla: 1.º enlace nuevo; 2.º y 3.º otra versión de la canción; luego, la siguiente
                self.failObs = item.observe(\.status) { it, _ in
                    guard it.status == .failed else { return }
                    Task { @MainActor in
                        guard self.current?.id == q.id else { return }
                        self.tries += 1
                        if self.tries >= 4 {
                            if self.pos + 1 < self.order.count { self.next() } else { self.isPlaying = false }
                            return
                        }
                        Streamer.forget(r.2)
                        if self.tries >= 2 { Streamer.markBad(r.2, query: q.query) }
                        self.load(autoplay: true)
                    }
                }
                if autoplay { self.av.play(); self.isPlaying = true; self.startedAt = Date() }
                self.updateNowPlaying()
                // modo «descargar»: mientras suena, se baja para tenerla
                if !self.radio || self.pos == 0 { AppModel.shared.downloadWhilePlaying(q, videoId: r.2) }   // de la radio, solo la que buscaste
            }
        }
        updateNowPlaying()
        loadArtwork(q)
        persist()
        // la siguiente, preparada para que no haya espera
        if order.indices.contains(pos + 1), queue.indices.contains(order[pos + 1]) {
            let n = queue[order[pos + 1]]
            if n.isStream && Library.shared.state.cloudDone[n.id] == nil { Streamer.warm(vid: n.vid, query: n.query) }
        }
    }

    // MARK: registro de escuchas

    private func resetTracking() { accum = 0; counted = false; flushed = 0; startedAt = isPlaying ? Date() : nil }

    private func played() -> Double { accum + (startedAt.map { Date().timeIntervalSince($0) * 1000 } ?? 0) }

    private func evaluate(leaving: Bool) {
        guard let id = curId else { return }
        let ms = played()
        let dur = duration * 1000
        let enough = ms >= 30000 || (dur > 0 && ms >= dur / 2 && ms >= 8000)
        if !counted && enough {
            counted = true
            PlayLog.shared.count(id, prev: lastCounted, prevAt: lastCountedAt)
            lastCounted = id; lastCountedAt = Date()
        } else if leaving && !counted && ms > 1500 && ms < 20000 {
            PlayLog.shared.skip(id)
        }
        if ms - flushed > 15000 { flush() }
    }

    private func flush() {
        guard let id = curId else { return }
        let p = played()
        if p > flushed { PlayLog.shared.listened(id, ms: p - flushed); flushed = p }
    }

    private func leaveCurrent() {
        if let st = startedAt { accum += Date().timeIntervalSince(st) * 1000; startedAt = nil }
        evaluate(leaving: true); flush()
    }

    // MARK: pantalla de bloqueo

    private var artwork: MPMediaItemArtwork?

    private func setupRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in Task { @MainActor in self?.resume() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.pause() }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.toggle() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.next() }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.prev() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            if let e = e as? MPChangePlaybackPositionCommandEvent { let t = e.positionTime; Task { @MainActor in self?.seek(t) } }
            return .success
        }
    }

    private func updateNowPlaying() {
        guard let q = current else { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil; return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: Engine.song(q.title),
            MPMediaItemPropertyArtist: Engine.titleArtist(q.title) ?? q.sub,
            MPMediaItemPropertyAlbumTitle: fromLabel,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: time,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
        if duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = duration }
        if let a = artwork { info[MPMediaItemPropertyArtwork] = a }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func loadArtwork(_ q: QItem) {
        artwork = nil
        let key = AppModel.shared.artKey(forTrackId: q.id)
        Task {
            var img: UIImage?
            if let k = key ?? q.cover { img = await ImageCache.shared.load(k) }
            if img == nil, let v = q.vid { img = await ImageCache.shared.load("https://i.ytimg.com/vi/\(v)/hqdefault.jpg") }
            if img == nil { img = await ImageCache.shared.load("embedded:" + q.path) }
            if img == nil { img = Player.vinylImage() }
            guard let i = img, self.current?.id == q.id else { return }
            self.artwork = MPMediaItemArtwork(boundsSize: i.size) { _ in i }
            self.updateNowPlaying()
        }
    }

    static func vinylImage() -> UIImage {
        let s = CGSize(width: 600, height: 600)
        return UIGraphicsImageRenderer(size: s).image { ctx in
            UIColor(red: 0.04, green: 0.12, blue: 0.13, alpha: 1).setFill(); ctx.fill(CGRect(origin: .zero, size: s))
            UIColor(red: 0.08, green: 0.09, blue: 0.10, alpha: 1).setFill()
            ctx.cgContext.fillEllipse(in: CGRect(x: 60, y: 60, width: 480, height: 480))
            UIColor(red: 0.30, green: 0.71, blue: 0.66, alpha: 1).setFill()
            ctx.cgContext.fillEllipse(in: CGRect(x: 200, y: 200, width: 200, height: 200))
        }
    }

    // MARK: guardar la cola para la próxima vez

    private struct Saved: Codable { var queue: [QItem]; var order: [Int]; var pos: Int; var time: Double; var shuffle: Bool; var repeatMode: Int; var from: String; var source: String? }

    func persist() {
        let s = Saved(queue: queue, order: order, pos: pos, time: time, shuffle: shuffle, repeatMode: repeatMode, from: fromLabel, source: sourceKey)
        if let d = try? JSONEncoder().encode(s) { UserDefaults.standard.set(d, forKey: "cola") }
    }

    private func restore() {
        guard let d = UserDefaults.standard.data(forKey: "cola"), let s = try? JSONDecoder().decode(Saved.self, from: d), !s.queue.isEmpty else { return }
        queue = s.queue; order = s.order; pos = s.pos; shuffle = s.shuffle; repeatMode = s.repeatMode; fromLabel = s.from; sourceKey = s.source
        for q in queue where !q.isStream && Library.fixId(q.id) != q.id { relocate(oldId: q.id, newId: Library.fixId(q.id), newPath: q.path) }
        guard let q = current, q.isStream || FileManager.default.fileExists(atPath: q.path) else { queue = []; order = []; return }
        if q.isStream { curId = q.id; updateNowPlaying(); loadArtwork(q); return }
        av.replaceCurrentItem(with: AVPlayerItem(url: q.url))
        curId = q.id
        if s.time > 1 { av.seek(to: CMTime(seconds: s.time, preferredTimescale: 600)); time = s.time }
        updateNowPlaying()
        loadArtwork(q)
    }
}
