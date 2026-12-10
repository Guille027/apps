import Foundation
import AVFoundation
import Accelerate
import SwiftUI

/// Un acorde y cuándo suena
struct ChordSeg: Codable, Hashable {
    let start: Double
    let end: Double
    let root: Int      // 0 = C … 11 = B
    let minor: Bool
}

/// Acordes sacados escuchando la propia canción, en el móvil (sin internet, sin cuentas):
/// se mira qué notas suenan en cada momento y se elige el acorde que mejor encaja,
/// sin cambiarlo a cada instante y dando preferencia a los acordes de la tonalidad.
enum Chords {
    static let sharp = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

    static func name(_ root: Int, _ minor: Bool, transpose: Int = 0) -> String {
        sharp[((root + transpose) % 12 + 12) % 12] + (minor ? "m" : "")
    }

    private static var mem: [String: [ChordSeg]] = [:]

    static var dir: URL {
        let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("acordes", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    /// Acordes de la canción que suena (archivo propio o, si suena desde internet, bajando el audio un momento).
    @MainActor
    static func load(for q: Player.QItem, progress: @escaping (String) -> Void) async -> [ChordSeg]? {
        let key = String((q.vid ?? Engine.normKey(q.title)).prefix(100))
        if let m = mem[key] { return m }
        let file = dir.appendingPathComponent(key + ".json")
        if let d = try? Data(contentsOf: file), let c = try? JSONDecoder().decode([ChordSeg].self, from: d) { mem[key] = c; return c }
        guard let s = await localAudio(for: q, progress: progress) else { return nil }
        progress("Sacando los acordes…")
        let res = await Task.detached(priority: .userInitiated) { analyze(s) }.value
        NSLog("SURCO acordes %@: %d → %@", q.title, res?.count ?? -1, (res ?? []).prefix(12).map { name($0.root, $0.minor) + "@" + String(format: "%.1f", $0.start) }.joined(separator: " "))
        guard let r = res, !r.isEmpty else { return nil }
        mem[key] = r
        if let d = try? JSONEncoder().encode(r) { try? d.write(to: file, options: .atomic) }
        return r
    }

    // el audio de la canción que suena desde internet, bajado una vez y compartido (acordes y letra)
    private static var audioKey = ""
    private static var audioURL: URL?
    private static var audioTask: Task<URL?, Never>?

    /// Archivo local con el audio de la canción (el propio si está descargada; si suena desde internet, se baja aparte
    /// sin tocar la reproducción). Solo se guarda el de la última canción.
    @MainActor
    static func localAudio(for q: Player.QItem, progress: @escaping (String) -> Void) async -> URL? {
        var path = q.path
        if !FileManager.default.fileExists(atPath: path), let done = Library.shared.state.cloudDone[q.id] {
            path = Library.shared.root.appendingPathComponent(done).path
        }
        if !path.isEmpty, FileManager.default.fileExists(atPath: path) { return URL(fileURLWithPath: path) }
        guard q.isStream else { return nil }
        let key = q.vid ?? q.query ?? q.id
        if key == audioKey {
            if let u = audioURL, FileManager.default.fileExists(atPath: u.path) { return u }
            if let t = audioTask { progress("Escuchando la canción…"); return await t.value }
        }
        if let old = audioURL { try? FileManager.default.removeItem(at: old) }
        audioKey = key; audioURL = nil
        progress("Escuchando la canción…")
        let t = Task<URL?, Never> { @MainActor in
            guard let (u, ua, _) = await Streamer.resolve(vid: q.vid, query: q.query) else { return nil }
            let f = FileManager.default.temporaryDirectory.appendingPathComponent("surco-audio-" + UUID().uuidString + ".m4a")
            guard await fetch(u, ua: ua, to: f, progress: { p in Task { @MainActor in progress("Escuchando la canción… \(Int(p * 100))%") } }) else { return nil }
            return f
        }
        audioTask = t
        let r = await t.value
        if audioKey == key { audioURL = r; audioTask = nil }
        return r
    }

    private static func fetch(_ url: URL, ua: String, to file: URL, progress: @escaping (Double) -> Void) async -> Bool {
        FileManager.default.createFile(atPath: file.path, contents: nil)
        guard let h = try? FileHandle(forWritingTo: file) else { return false }
        defer { try? h.close() }
        let chunk: Int64 = 4_000_000
        var start: Int64 = 0, total: Int64 = -1, fails = 0
        while total < 0 || start < total {
            var req = URLRequest(url: url, timeoutInterval: 25)
            req.setValue("bytes=\(start)-\(start + chunk - 1)", forHTTPHeaderField: "Range")
            req.setValue(ua, forHTTPHeaderField: "User-Agent")
            do {
                let (d, resp) = try await URLSession.shared.data(for: req)
                guard let http = resp as? HTTPURLResponse, http.statusCode == 206 || http.statusCode == 200 else { throw URLError(.badServerResponse) }
                if let cr = http.value(forHTTPHeaderField: "Content-Range"), let sl = cr.lastIndex(of: "/"), let t = Int64(cr[cr.index(after: sl)...]) { total = t }
                else if http.statusCode == 200 { total = Int64(d.count) }
                if d.isEmpty { break }
                try h.write(contentsOf: d)
                start += Int64(d.count); fails = 0
                if total > 0 { progress(Double(start) / Double(total)) }
            } catch {
                fails += 1
                if fails > 3 { return false }
                try? await Task.sleep(nanoseconds: 1_000_000_000)
            }
        }
        return start > 1000
    }

    // MARK: - análisis

    static let rate = 11025.0
    static let frame = 4096
    static let hop = 2048

    /// Lee el audio en mono a 11 kHz
    static func pcm(_ url: URL) -> [Float]? {
        let asset = AVURLAsset(url: url)
        guard let track = asset.tracks(withMediaType: .audio).first, let reader = try? AVAssetReader(asset: asset) else { return nil }
        let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: rate,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ])
        guard reader.canAdd(out) else { return nil }
        reader.add(out)
        guard reader.startReading() else { return nil }
        var samples: [Float] = []
        samples.reserveCapacity(Int(rate) * 240)
        while let buf = out.copyNextSampleBuffer() {
            guard let block = CMSampleBufferGetDataBuffer(buf) else { continue }
            let len = CMBlockBufferGetDataLength(block)
            var chunk = [Float](repeating: 0, count: len / 4)
            chunk.withUnsafeMutableBytes { p in _ = CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: len, destination: p.baseAddress!) }
            samples.append(contentsOf: chunk)
        }
        return samples.count > Int(rate) * 5 ? samples : nil
    }

    static func analyze(_ url: URL) -> [ChordSeg]? {
        guard let x = pcm(url) else { return nil }
        let n = frame, half = n / 2
        let log2n = vDSP_Length(log2(Double(n)))
        guard let fft = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2)) else { return nil }
        defer { vDSP_destroy_fftsetup(fft) }
        var win = [Float](repeating: 0, count: n)
        vDSP_hann_window(&win, vDSP_Length(n), Int32(vDSP_HANN_NORM))

        // barras del espectro que caen en cada semitono (de C2 a B6)
        let m0 = 36, m1 = 96
        var semis: [[Int]] = Array(repeating: [], count: m1 - m0)
        for k in 1..<half {
            let f = Double(k) * rate / Double(n)
            let midi = 69 + 12 * log2(f / 440)
            let m = Int(midi.rounded())
            if m >= m0 && m < m1 && abs(midi - Double(m)) < 0.5 { semis[m - m0].append(k) }
        }

        var chroma: [[Float]] = []
        var bass: [[Float]] = []
        var energy: [Float] = []
        var re = [Float](repeating: 0, count: half), im = [Float](repeating: 0, count: half)
        var buf = [Float](repeating: 0, count: n)
        var mag = [Float](repeating: 0, count: half)
        var sp = [Float](repeating: 0, count: m1 - m0)
        var i = 0
        while i + n <= x.count {
            x.withUnsafeBufferPointer { p in vDSP_vmul(p.baseAddress! + i, 1, win, 1, &buf, 1, vDSP_Length(n)) }
            re.withUnsafeMutableBufferPointer { rp in
                im.withUnsafeMutableBufferPointer { ip in
                    var z = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                    buf.withUnsafeBufferPointer { b in
                        b.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: half) { c in vDSP_ctoz(c, 2, &z, 1, vDSP_Length(half)) }
                    }
                    vDSP_fft_zrip(fft, &z, 1, log2n, FFTDirection(FFT_FORWARD))
                    vDSP_zvabs(&z, 1, &mag, 1, vDSP_Length(half))
                }
            }
            // espectro por semitonos (el pico de cada uno), comprimido y sin el «ruido de fondo»
            var e: Float = 0, mx: Float = 0
            for j in 0..<(m1 - m0) {
                var v: Float = 0
                for k in semis[j] where mag[k] > v { v = mag[k] }
                sp[j] = v; e += v; mx = max(mx, v)
            }
            if mx > 0 { for j in sp.indices { sp[j] = log1p(20 * sp[j] / mx) } }
            var white = sp
            for j in sp.indices {
                let a = max(0, j - 6), z = min(sp.count - 1, j + 6)
                var s: Float = 0
                for u in a...z { s += sp[u] }
                white[j] = max(0, sp[j] - s / Float(z - a + 1))
            }
            var c = [Float](repeating: 0, count: 12), b = [Float](repeating: 0, count: 12)
            for j in white.indices {
                let m = j + m0
                if m < 56 { b[m % 12] += white[j] }
                if m >= 48 { c[m % 12] += white[j] }
            }
            chroma.append(c); bass.append(b); energy.append(e)
            i += hop
        }
        guard chroma.count > 20 else { return nil }

        // suavizado en el tiempo (~1 s) y normalizado
        func smooth(_ m: [[Float]], _ w: Int) -> [[Float]] {
            var out = m
            for t in 0..<m.count {
                var s = [Float](repeating: 0, count: 12)
                let a = max(0, t - w), z = min(m.count - 1, t + w)
                for u in a...z { for p in 0..<12 { s[p] += m[u][p] } }
                out[t] = s
            }
            return out
        }
        func norm(_ v: [Float]) -> [Float] {
            let l = sqrt(v.reduce(0) { $0 + $1 * $1 })
            return l > 0 ? v.map { $0 / l } : v
        }
        let C = smooth(chroma, 2).map(norm)
        let B = smooth(bass, 2).map { v -> [Float] in let m = v.max() ?? 0; return m > 0 ? v.map { $0 / m } : v }

        // tonalidad (perfiles de Krumhansl) → acordes «de la canción» con un pequeño extra
        let maj: [Float] = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
        var mean = [Float](repeating: 0, count: 12)
        for v in chroma { for p in 0..<12 { mean[p] += v[p] } }
        var bestKey = 0; var bestCorr: Float = -.infinity
        for k in 0..<12 {
            var s: Float = 0
            for p in 0..<12 { s += mean[(p + k) % 12] * maj[p] }
            if s > bestCorr { bestCorr = s; bestKey = k }
        }
        var diatonic = Set<Int>()   // índices de acorde: root*2 + (menor ? 1 : 0)
        for (iv, mi) in [(0, false), (2, true), (4, true), (5, false), (7, false), (9, true)] { diatonic.insert(((bestKey + iv) % 12) * 2 + (mi ? 1 : 0)) }

        // plantillas: fundamental, tercera, quinta (con algo de peso a la fundamental)
        var templ: [[Float]] = []
        for r in 0..<12 {
            for mi in [false, true] {
                var t = [Float](repeating: 0, count: 12)
                t[r] = 1.15; t[(r + (mi ? 3 : 4)) % 12] = 1; t[(r + 7) % 12] = 0.95
                templ.append(norm(t))
            }
        }
        let maxE = energy.max() ?? 1
        let T = C.count, S = 25   // 24 acordes + «nada» (silencio)
        var score = [[Float]](repeating: [Float](repeating: 0, count: S), count: T)
        for t in 0..<T {
            let quiet = energy[t] < maxE * 0.08
            for s in 0..<24 {
                var v: Float = 0
                for p in 0..<12 { v += C[t][p] * templ[s][p] }
                v += 0.18 * B[t][s / 2]
                if diatonic.contains(s) { v += 0.05 }
                score[t][s] = quiet ? v * 0.5 : v
            }
            score[t][24] = quiet ? 0.9 : 0.2
        }
        // Viterbi: cambiar de acorde cuesta (así no salta a cada momento)
        let penalty: Float = 0.6
        var dp = score[0], back = [[Int]](repeating: [Int](repeating: 0, count: S), count: T)
        for t in 1..<T {
            var nd = [Float](repeating: 0, count: S)
            let bestPrev = dp.indices.max { dp[$0] < dp[$1] }!
            for s in 0..<S {
                let stay = dp[s], jump = dp[bestPrev] - penalty
                if stay >= jump { nd[s] = stay + score[t][s]; back[t][s] = s } else { nd[s] = jump + score[t][s]; back[t][s] = bestPrev }
            }
            dp = nd
        }
        var path = [Int](repeating: 0, count: T)
        path[T - 1] = dp.indices.max { dp[$0] < dp[$1] }!
        if T >= 2 { for t in stride(from: T - 1, to: 0, by: -1) { path[t - 1] = back[t][path[t]] } }

        // a segmentos
        let dt = Double(hop) / rate
        let offset = Double(frame) / rate / 2
        var segs: [ChordSeg] = []
        var a = 0
        for t in 1...T {
            if t == T || path[t] != path[a] {
                let s = path[a]
                if s < 24 {
                    segs.append(ChordSeg(start: Double(a) * dt + offset + 0.1, end: Double(t) * dt + offset + 0.1, root: s / 2, minor: s % 2 == 1))
                }
                a = t
            }
        }
        // juntar los muy cortos con el anterior y los repetidos seguidos
        var out: [ChordSeg] = []
        for s in segs {
            if let l = out.last, (l.root == s.root && l.minor == s.minor) || s.end - s.start < 0.6 {
                out[out.count - 1] = ChordSeg(start: l.start, end: s.end, root: l.root, minor: l.minor)
                continue
            }
            out.append(s)
        }
        return out
    }

    // MARK: - posiciones en la guitarra (traste por cuerda, de la 6ª a la 1ª; -1 = no se toca)

    static let shapes: [String: [Int]] = [
        "C": [-1, 3, 2, 0, 1, 0], "C#": [-1, 4, 6, 6, 6, 4], "D": [-1, -1, 0, 2, 3, 2], "Eb": [-1, 6, 8, 8, 8, 6],
        "E": [0, 2, 2, 1, 0, 0], "F": [1, 3, 3, 2, 1, 1], "F#": [2, 4, 4, 3, 2, 2], "G": [3, 2, 0, 0, 0, 3],
        "Ab": [4, 6, 6, 5, 4, 4], "A": [-1, 0, 2, 2, 2, 0], "Bb": [-1, 1, 3, 3, 3, 1], "B": [-1, 2, 4, 4, 4, 2],
        "Cm": [-1, 3, 5, 5, 4, 3], "C#m": [-1, 4, 6, 6, 5, 4], "Dm": [-1, -1, 0, 2, 3, 1], "Ebm": [-1, 6, 8, 8, 7, 6],
        "Em": [0, 2, 2, 0, 0, 0], "Fm": [1, 3, 3, 1, 1, 1], "F#m": [2, 4, 4, 2, 2, 2], "Gm": [3, 5, 5, 3, 3, 3],
        "Abm": [4, 6, 6, 4, 4, 4], "Am": [-1, 0, 2, 2, 1, 0], "Bbm": [-1, 1, 3, 3, 2, 1], "Bm": [-1, 2, 4, 4, 3, 2],
    ]
}

/// Dibujo del acorde en el mástil (como en las apps de tabs)
struct ChordDiagram: View {
    let name: String
    var color: Color = .white
    var body: some View {
        let f = Chords.shapes[name] ?? [-1, -1, -1, -1, -1, -1]
        let played = f.filter { $0 > 0 }
        let base = (played.max() ?? 0) > 4 ? (played.min() ?? 1) : 1
        Canvas { ctx, size in
            let top: CGFloat = 12, left: CGFloat = 10, w = size.width - 20, h = size.height - top - 4
            let sx = w / 5, sy = h / 4
            // trastes y cuerdas
            for r in 0...4 {
                var p = Path(); p.move(to: CGPoint(x: left, y: top + CGFloat(r) * sy)); p.addLine(to: CGPoint(x: left + w, y: top + CGFloat(r) * sy))
                ctx.stroke(p, with: .color(color.opacity(r == 0 && base == 1 ? 0.9 : 0.35)), lineWidth: r == 0 && base == 1 ? 3 : 1)
            }
            for s in 0...5 {
                var p = Path(); p.move(to: CGPoint(x: left + CGFloat(s) * sx, y: top)); p.addLine(to: CGPoint(x: left + CGFloat(s) * sx, y: top + h))
                ctx.stroke(p, with: .color(color.opacity(0.35)), lineWidth: 1)
            }
            for (s, fr) in f.enumerated() {
                let x = left + CGFloat(s) * sx
                if fr < 0 {
                    ctx.draw(Text("×").font(.system(size: 9, weight: .bold)).foregroundColor(color.opacity(0.7)), at: CGPoint(x: x, y: 4))
                } else if fr == 0 {
                    ctx.stroke(Path(ellipseIn: CGRect(x: x - 3, y: 1, width: 6, height: 6)), with: .color(color.opacity(0.7)), lineWidth: 1.2)
                } else {
                    let row = CGFloat(fr - base) + 0.5
                    ctx.fill(Path(ellipseIn: CGRect(x: x - 5, y: top + row * sy - 5, width: 10, height: 10)), with: .color(color))
                }
            }
            if base > 1 {
                ctx.draw(Text("\(base)").font(.system(size: 9, weight: .semibold)).foregroundColor(color.opacity(0.8)), at: CGPoint(x: 3, y: top + sy * 0.5))
            }
        }
    }
}
