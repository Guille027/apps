import Foundation
import AVFoundation
import UserNotifications
import MediaPlayer
import UIKit

// MARK: - Buscar el móvil: suena mientras mantienes pulsado en la pantalla de batería

/// Hace sonar el iPhone aunque esté en silencio (categoría .playback ignora el interruptor).
final class FindPhone {
    static let shared = FindPhone()
    private var player: AVAudioPlayer?
    private var ramp: Timer?
    private var stopWork: DispatchWorkItem?
    private var savedVolume: Float?
    private(set) var ringing = false
    private lazy var volumeView = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))

    private init() {
        // Se para al desbloquear el móvil o al abrir Aro
        for name in [UIApplication.protectedDataDidBecomeAvailableNotification, UIApplication.didBecomeActiveNotification] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.stop() }
        }
    }

    /// Suena aunque el iPhone esté en silencio, de menos a más, hasta que se llama a stop().
    /// `limit` es solo un seguro por si se pierde el aviso de que has soltado.
    /// Devuelve el error si iOS no ha dejado sonar.
    @discardableResult
    func ring(limit: Double = 30) -> String? {
        if ringing { return nil }
        ringing = true
        let s = AVAudioSession.sharedInstance()
        var problem: String?
        do {
            // .playback ignora el modo silencio. Mezclable (.duckOthers) porque iOS no permite
            // que una app en segundo plano active una sesión que corte el audio de las demás.
            try s.setCategory(.playback, mode: .default, options: [.duckOthers])
            try s.setActive(true)
            let p = try AVAudioPlayer(data: FindPhone.beep(), fileTypeHint: AVFileType.wav.rawValue)
            p.numberOfLoops = -1
            p.volume = 0.25
            p.prepareToPlay()
            player = p
            if !p.play() { problem = "iOS no ha dejado empezar el sonido" }
        } catch { problem = error.localizedDescription }

        if problem != nil {   // último recurso: una notificación
            let n = UNMutableNotificationContent()
            n.title = "📱 Aquí estoy"; n.body = "Lo has pedido desde el anillo."; n.sound = .default
            n.interruptionLevel = .timeSensitive
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "aro.find", content: n, trigger: nil))
        }

        savedVolume = s.outputVolume
        setSystemVolume(max(s.outputVolume, 0.4))
        let t0 = Date()
        ramp?.invalidate()
        ramp = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            guard let self, self.ringing else { return }
            let f = Float(min(1, Date().timeIntervalSince(t0) / 5))   // al máximo a los 5 s
            self.player?.volume = 0.25 + 0.75 * f
            self.setSystemVolume(0.4 + 0.6 * f)
        }
        stopWork?.cancel()
        let w = DispatchWorkItem { [weak self] in self?.stop() }
        stopWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + limit, execute: w)
        return problem
    }

    func stop() {
        guard ringing else { return }
        ramp?.invalidate(); ramp = nil
        stopWork?.cancel()
        player?.stop(); player = nil; ringing = false
        if let v = savedVolume { setSystemVolume(v) }   // deja el volumen como estaba
        savedVolume = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// Cambia el volumen del sistema mediante el control de volumen oculto de iOS
    private func setSystemVolume(_ v: Float) {
        if volumeView.superview == nil,
           let w = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.windows.first }).first {
            w.addSubview(volumeView)
        }
        guard let slider = volumeView.subviews.compactMap({ $0 as? UISlider }).first else { return }
        slider.value = v
    }

    /// Pitido agudo intermitente generado en el momento (WAV 16 bits mono)
    static func beep() -> Data {
        let rate = 22050, dur = 1.0
        let n = Int(Double(rate) * dur)
        var pcm = [Int16](repeating: 0, count: n)
        for i in 0..<n {
            let t = Double(i) / Double(rate)
            let on = (t.truncatingRemainder(dividingBy: 0.25)) < 0.15
            let f = t < 0.5 ? 2600.0 : 3200.0
            pcm[i] = on ? Int16(sin(2 * .pi * f * t) * 30000) : 0
        }
        var d = Data()
        func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
        d.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + n * 2)); d.append("WAVE".data(using: .ascii)!)
        d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
        d.append("data".data(using: .ascii)!); u32(UInt32(n * 2))
        pcm.withUnsafeBufferPointer { d.append(Data(buffer: $0)) }
        return d
    }
}

// MARK: - Despertador inteligente

/// Mide el pulso en continuo al acostarte, detecta cuándo te has dormido
/// y pone la alarma al final del último ciclo completo antes de tu hora máxima.
@MainActor
final class SmartWake: ObservableObject {
    static let shared = SmartWake()

    enum State: Equatable { case off, waitingSleep, scheduled }

    @Published private(set) var state: State = .off
    @Published private(set) var status = ""
    @Published private(set) var startedAt: Date?
    @Published private(set) var onset: Date?
    @Published private(set) var deadline: Date?
    @Published private(set) var lastHR: Int?
    @Published private(set) var reference: Int?

    private var samples: [(Date, Int)] = []
    private var cycle = 90

    /// Empieza esta noche: alarma de seguridad a la hora máxima y pulso en continuo.
    func start(deadline d: Date, cycle c: Int) async {
        deadline = d; cycle = c
        startedAt = Date(); onset = nil; samples = []; reference = nil
        state = .waitingSleep
        status = "Midiendo tu pulso para saber cuándo te duermes…"
        await AlarmCenter.shared.set(d)            // por si algo falla, nunca más tarde de tu hora máxima
        Ring.shared.startNightHR()
    }

    func cancel() async {
        Ring.shared.stopNightHR()
        state = .off; status = ""; onset = nil
        await AlarmCenter.shared.cancel()
    }

    /// Cada lectura de pulso continuo que manda el anillo
    func sample(_ bpm: Int) {
        guard state == .waitingSleep, let t0 = startedAt, bpm >= 35, bpm <= 160 else { return }
        let now = Date()
        lastHR = bpm
        samples.append((now, bpm))
        samples.removeAll { now.timeIntervalSince($0.0) > 3 * 3600 }

        // Referencia: tu pulso tumbado y despierto, mediana de los minutos 2–10
        if reference == nil, now.timeIntervalSince(t0) >= 600 {
            let early = samples.filter { $0.0.timeIntervalSince(t0) >= 120 }.map { $0.1 }
            if early.count >= 10 { reference = median(early) }
        }

        if let ref = reference {
            // Dormido: la mediana de los últimos 10 min baja ≥ 8 % y se mantiene otros 10 min
            let limit = Double(ref) * 0.92
            if let since = firstStableBelow(limit, window: 600, hold: 600) {
                fellAsleep(at: since)
                return
            }
            status = "Pulso \(bpm) lpm · despierto ≈ \(ref) lpm. Esperando a que baje…"
        } else {
            status = "Pulso \(bpm) lpm · tomando tu referencia despierto…"
        }

        // Si a las 2 h no lo ha visto claro, asume que te dormiste 20 min después de acostarte
        if now.timeIntervalSince(t0) > 7200 { fellAsleep(at: t0.addingTimeInterval(1200)) }
    }

    private func fellAsleep(at t: Date) {
        guard let d = deadline else { return }
        onset = t
        Ring.shared.stopNightHR()                  // ya no hace falta: ahorra batería del anillo
        let cycleSec = Double(cycle) * 60
        let k = Int(d.timeIntervalSince(t) / cycleSec)
        let wake = k >= 1 ? t.addingTimeInterval(Double(k) * cycleSec) : d
        state = .scheduled
        status = k >= 1 ? "Dormido a las \(Fmt.hm(t)). Te despierto al acabar el ciclo \(k): \(Fmt.hm(wake))."
                        : "Dormido a las \(Fmt.hm(t)). No cabe un ciclo entero: suena a tu hora máxima."
        Task { await AlarmCenter.shared.set(wake) }
    }

    /// Primer instante desde el que la mediana móvil (ventana `window`) queda por debajo de `limit` durante `hold` segundos
    private func firstStableBelow(_ limit: Double, window: Double, hold: Double) -> Date? {
        guard let last = samples.last?.0, let first = samples.first?.0, last.timeIntervalSince(first) >= window + hold else { return nil }
        var t = last.addingTimeInterval(-hold)
        var start: Date?
        // recorre minuto a minuto el último tramo `hold`
        while t <= last {
            let w = samples.filter { $0.0 > t.addingTimeInterval(-window) && $0.0 <= t }.map { $0.1 }
            guard w.count >= 5, Double(median(w)) <= limit else { return nil }
            if start == nil { start = t.addingTimeInterval(-window / 2) }
            t = t.addingTimeInterval(60)
        }
        return start
    }

    private func median(_ a: [Int]) -> Int { let s = a.sorted(); return s[s.count / 2] }
}
