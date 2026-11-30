import Foundation
import AVFoundation

/// Calidad de audio: re-codifica a AAC con el bitrate elegido (y de paso deja el archivo
/// como un m4a normal, con la duración bien puesta; los de YouTube vienen «troceados»).
enum Quality: Int, CaseIterable {
    case alta = 0, normal = 1, ahorro = 2
    var kbps: Int { [160, 96, 64][rawValue] }
    var name: String { ["Alta", "Normal", "Ahorro"][rawValue] }
    var detail: String { ["La original de YouTube · ~1 MB por minuto", "~0,7 MB por minuto", "~0,5 MB por minuto"][rawValue] }
    /// nil = sin re-codificar (solo se arregla el archivo)
    var encode: Int? { self == .alta ? nil : kbps }
    static var current: Quality { Quality(rawValue: UserDefaults.standard.integer(forKey: "calidad")) ?? .alta }
}

enum Transcode {
    /// Convierte `src` a AAC .m4a en `dst`. Si kbps es nil, solo reempaqueta (sin perder calidad).
    static func convert(_ src: URL, to dst: URL, kbps: Int?, art: Data? = nil, title: String? = nil) async throws {
        var extra: [AVMetadataItem] = []
        if let a = art {
            let m = AVMutableMetadataItem()
            m.identifier = .commonIdentifierArtwork; m.value = a as NSData; m.dataType = kCMMetadataBaseDataType_JPEG as String
            extra.append(m)
        }
        if let t = title {
            let m = AVMutableMetadataItem(); m.identifier = .commonIdentifierTitle; m.value = Engine.song(t) as NSString; extra.append(m)
            if let a = Engine.titleArtist(t) { let n = AVMutableMetadataItem(); n.identifier = .commonIdentifierArtist; n.value = a as NSString; extra.append(n) }
        }
        try? FileManager.default.removeItem(at: dst)
        let asset = AVURLAsset(url: src)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw URLError(.cannotDecodeContentData) }
        if kbps == nil {
            guard let ex = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough) else { throw URLError(.cannotCreateFile) }
            ex.outputURL = dst
            ex.outputFileType = .m4a
            if !extra.isEmpty { ex.metadata = extra }
            await ex.export()
            if ex.status != .completed { throw ex.error ?? URLError(.cannotWriteToFile) }
            return
        }
        let reader = try AVAssetReader(asset: asset)
        let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 2,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ])
        out.alwaysCopiesSampleData = false
        guard reader.canAdd(out) else { throw URLError(.cannotDecodeContentData) }
        reader.add(out)
        let writer = try AVAssetWriter(outputURL: dst, fileType: .m4a)
        let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 2,
            AVEncoderBitRateKey: kbps! * 1000,
        ])
        input.expectsMediaDataInRealTime = false
        guard writer.canAdd(input) else { throw URLError(.cannotCreateFile) }
        writer.add(input)
        // etiquetas (artista, carátula…) se conservan
        if let md = try? await asset.load(.commonMetadata) { writer.metadata = md }
        if !extra.isEmpty { writer.metadata = extra }
        guard reader.startReading(), writer.startWriting() else { throw reader.error ?? writer.error ?? URLError(.cannotWriteToFile) }
        writer.startSession(atSourceTime: .zero)
        let queue = DispatchQueue(label: "transcode")
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            var finished = false
            var resumed = false
            input.requestMediaDataWhenReady(on: queue) {
                if resumed { return }
                while input.isReadyForMoreMediaData && !finished {
                    if let buf = out.copyNextSampleBuffer() {
                        if !input.append(buf) { reader.cancelReading(); finished = true }
                    } else {
                        finished = true
                    }
                }
                if finished && !resumed {
                    resumed = true
                    input.markAsFinished()
                    c.resume()
                }
            }
        }
        await writer.finishWriting()
        if writer.status != .completed || reader.status == .failed { throw writer.error ?? reader.error ?? URLError(.cannotWriteToFile) }
    }

    /// ¿Archivo DASH de YouTube (duración mal calculada)?
    static func isDash(_ url: URL) -> Bool {
        guard let h = try? FileHandle(forReadingFrom: url) else { return false }
        defer { try? h.close() }
        guard let d = try? h.read(upToCount: 12), d.count == 12 else { return false }
        return String(decoding: d[8..<12], as: UTF8.self) == "dash"
    }

    /// kbps aproximados de un archivo (tamaño / duración)
    static func kbps(of url: URL) async -> Int? {
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        guard size > 0, let d = try? await AVURLAsset(url: url).load(.duration), d.seconds.isFinite, d.seconds > 5 else { return nil }
        return Int(Double(size) * 8 / d.seconds / 1000)
    }
}

/// Comprimir la biblioteca que ya tienes a la calidad elegida.
@MainActor
final class Compressor: ObservableObject {
    static let shared = Compressor()
    @Published var running = false
    @Published var done = 0
    @Published var total = 0
    @Published var saved: Int64 = 0
    @Published var status = ""
    private var task: Task<Void, Never>?

    func start() {
        guard !running else { return }
        let q = Quality.current
        let target = q.kbps
        running = true; done = 0; saved = 0; status = "Mirando tus canciones…"
        task = Task {
            let items = Library.shared.allItems().filter { $0.isAudio }
            var todo: [(Item, Int?)] = []
            for it in items {
                let big = (await Transcode.kbps(of: it.url) ?? 0) > target + 24
                if big && q != .alta { todo.append((it, target)) }
                else if Transcode.isDash(it.url) { todo.append((it, q.encode)) }
            }
            total = todo.count
            if todo.isEmpty { status = "Ya está todo en calidad \(Quality.current.name) o menos."; running = false; return }
            for (it, k) in todo {
                if Task.isCancelled { break }
                status = "Comprimiendo \(done + 1) de \(total): \(it.title)"
                let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
                do {
                    try await Transcode.convert(it.url, to: tmp, kbps: k)
                    let newSize = Int64((try? tmp.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
                    if newSize > 1000 && (newSize < it.size || k == nil) {
                        let created = (try? it.url.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? it.added
                        let dest = it.url.deletingPathExtension().appendingPathExtension("m4a")
                        try FileManager.default.removeItem(at: it.url)
                        if dest != it.url { try? FileManager.default.removeItem(at: dest) }
                        try FileManager.default.moveItem(at: tmp, to: dest)
                        try? FileManager.default.setAttributes([.creationDate: created], ofItemAtPath: dest.path)
                        let newId = dest.path.replacingOccurrences(of: Library.shared.root.path + "/", with: "")
                        if newId != it.id {
                            Library.shared.renameId(it.id, to: newId)
                            Player.shared.relocate(oldId: it.id, newId: newId, newPath: dest.path)
                        }
                        else { Library.shared.mutate { $0.meta[it.id] = nil } }
                        saved += max(0, it.size - newSize)
                    } else { try? FileManager.default.removeItem(at: tmp) }
                } catch { try? FileManager.default.removeItem(at: tmp) }
                done += 1
            }
            status = "¡Listo! Has ganado \(ByteCountFormatter.string(fromByteCount: saved, countStyle: .file))."
            running = false
            AppModel.shared.reload()
        }
    }

    func stop() { task?.cancel(); running = false; status = "Parado." }
}
