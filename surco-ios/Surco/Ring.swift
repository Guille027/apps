import Foundation
import CoreBluetooth
import Combine

/// Anillo Colmi R12 con firmware propio (1.09.x):
///  - Toques del botón llegan como notificación UART `73 30 0F …` (1 por toque); mantener pulsado = `73 30 12`.
///  - Pantalla de Surco (hueco de la del pulso): orden UART `3B EE 02 d0 d1 d2 d3 d4 00 00` (5 dígitos de 7 segmentos).
///  - `3B EF` quita el texto y la pantalla vuelve a ser la del pulso.
/// 1 toque = play/pausa · 2 toques rápidos = siguiente.
final class Ring: NSObject, ObservableObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    static let shared = Ring()

    @Published private(set) var status = "Buscando anillo…"
    @Published private(set) var connected = false
    @Published private(set) var seen: [String] = []

    private let svc = CBUUID(string: "6E40FFF0-B5A3-F393-E0A9-E50E24DCCA9E")
    private let rxU = CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
    private let txU = CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E")
    private let savedKey = "ring.peripheral"

    private var central: CBCentralManager!
    private var ring: CBPeripheral?
    private var rx: CBCharacteristic?
    private var subs = Set<AnyCancellable>()

    // toques
    private var taps = 0
    private var tapWork: DispatchWorkItem?
    private let tapGap = 0.6

    // pantalla
    private var scrollTimer: Timer?
    private var scrollText = ""
    private var scrollPos = 0
    private var lastFrame: [UInt8] = []

    private override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: .main,
                                   options: [CBCentralManagerOptionRestoreIdentifierKey: "surco.ring"])
    }

    /// Se llama desde la app (hilo principal) al arrancar.
    @MainActor func start() {
        guard subs.isEmpty else { return }
        let p = Player.shared
        p.$isPlaying.combineLatest(p.$pos, p.$queue)
            .debounce(for: .milliseconds(150), scheduler: RunLoop.main)
            .sink { [weak self] _ in Task { @MainActor in self?.refreshDisplay() } }
            .store(in: &subs)
    }

    // MARK: Bluetooth

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        guard c.state == .poweredOn else { status = "Bluetooth apagado"; return }
        if let s = UserDefaults.standard.string(forKey: savedKey), let id = UUID(uuidString: s),
           let p = c.retrievePeripherals(withIdentifiers: [id]).first {
            connect(p); return
        }
        if let p = c.retrieveConnectedPeripherals(withServices: [svc]).first { connect(p); return }
        status = "Buscando anillo…"
        c.scanForPeripherals(withServices: nil)
    }

    func centralManager(_ c: CBCentralManager, willRestoreState dict: [String: Any]) {
        if let p = (dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral])?.first {
            ring = p; p.delegate = self
        }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        if !name.isEmpty, !seen.contains(name) { seen.append(name) }
        guard name.uppercased().contains("COLMI") || name.uppercased().hasPrefix("R12") else { return }
        c.stopScan()
        connect(p)
    }

    private var connectTimer: Timer?
    private func connect(_ p: CBPeripheral) {
        ring = p; p.delegate = self
        status = "Conectando a \(p.name ?? p.identifier.uuidString.prefix(8).description)…"
        central.connect(p)
        connectTimer?.invalidate()
        connectTimer = Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { [weak self] _ in
            guard let self, !self.connected else { return }
            self.status = "No contesta; buscando otra vez…"
            self.rescan()
        }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        connectTimer?.invalidate()
        UserDefaults.standard.set(p.identifier.uuidString, forKey: savedKey)
        status = "Conectado, preparando…"
        p.discoverServices([svc])
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        connected = false; rx = nil; stopScroll()
        guard ring?.identifier == p.identifier else { return }
        status = "Desconectado, reconectando…"
        Task { @MainActor in AppModel.shared.toast("💍 Anillo desconectado") }
        c.connect(p)   // iOS reintenta solo cuando el anillo vuelva a estar cerca
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        status = "Error al conectar: \(error?.localizedDescription ?? "?")"
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard let s = p.services?.first(where: { $0.uuid == svc }) else {
            status = "Ese dispositivo no es el anillo (\(p.services?.count ?? 0) servicios)"; return }
        p.discoverCharacteristics([rxU, txU], for: s)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        for ch in s.characteristics ?? [] {
            if ch.uuid == rxU { rx = ch }
            if ch.uuid == txU { p.setNotifyValue(true, for: ch) }
        }
        if rx != nil {
            connected = true
            status = "Anillo listo"
            Task { @MainActor in AppModel.shared.toast("💍 Anillo conectado") }
            lastFrame = []
            Task { @MainActor in self.refreshDisplay() }
        }
    }

    private var lastTouch = Date.distantPast

    func peripheral(_ p: CBPeripheral, didUpdateValueFor ch: CBCharacteristic, error: Error?) {
        guard let v = ch.value, v.count >= 15, v[0] == 0x73, v[1] == 0x30 else { return }
        let type = v[2]
        guard type == 0x0F || type == 0x12 else { return }   // 0x0D = movimiento, se ignora
        let onSurco = v[14] == 1          // el anillo ya estaba en la pantalla de Surco
        let wake = Date().timeIntervalSince(lastTouch) > 6   // pantalla apagada: el toque solo la enciende
        lastTouch = Date()
        guard type == 0x0F, onSurco, !wake else { return }   // 0x12 = mantener (sale de Surco), 0x0D = movimiento
        tap()
    }

    /// Olvida el anillo guardado y vuelve a buscar.
    func rescan() {
        if let r = ring { central.cancelPeripheralConnection(r) }
        ring = nil; rx = nil; connected = false; seen = []
        UserDefaults.standard.removeObject(forKey: savedKey)
        guard central.state == .poweredOn else { status = "Bluetooth apagado"; return }
        status = "Buscando anillo…"
        central.stopScan()
        central.scanForPeripherals(withServices: nil)
    }

    // MARK: Toques

    private func tap() {
        taps += 1
        tapWork?.cancel()
        if taps >= 2 {
            taps = 0
            Task { @MainActor in Player.shared.next() }
            return
        }
        let w = DispatchWorkItem { [weak self] in
            self?.taps = 0
            Task { @MainActor in Player.shared.toggle() }
        }
        tapWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + tapGap, execute: w)
    }

    // MARK: Pantalla

    @MainActor private func refreshDisplay() {
        guard connected else { return }
        let p = Player.shared
        guard let q = p.current else { stopScroll(); send([0x3B, 0xEF]); return }
        if !p.isPlaying {
            stopScroll()
            show5("PAUSA")
            return
        }
        let t = Ring.clean(Engine.song(q.title))
        if t.count <= 5 {
            stopScroll()
            show5(String(t.padding(toLength: 5, withPad: " ", startingAt: 0)))
            return
        }
        let s = "     " + t + "     "
        if s == scrollText, scrollTimer != nil { return }
        stopScroll()
        scrollText = s; scrollPos = 0
        stepScroll()
        scrollTimer = Timer.scheduledTimer(withTimeInterval: 0.6, repeats: true) { [weak self] _ in self?.stepScroll() }
    }

    private func stepScroll() {
        let a = Array(scrollText)
        guard a.count >= 5 else { return }
        show5(String(a[scrollPos..<scrollPos + 5]))
        scrollPos = (scrollPos + 1) % (a.count - 4)
    }

    private func stopScroll() { scrollTimer?.invalidate(); scrollTimer = nil; scrollText = "" }

    private func show5(_ w: String) {
        let segs = Array(w.unicodeScalars.prefix(5)).map { Ring.seg[Character($0)] ?? 0 }
        var f: [UInt8] = [0x3B, 0xEE, 0x02] + segs
        while f.count < 8 { f.append(0) }
        f += [0x00, 0x00]
        if f == lastFrame { return }
        lastFrame = f
        send(f)
    }

    private func send(_ bytes: [UInt8]) {
        guard let r = ring, let rx else { return }
        var p = [UInt8](repeating: 0, count: 16)
        for (i, b) in bytes.prefix(15).enumerated() { p[i] = b }
        p[15] = UInt8(p[0..<15].reduce(0) { $0 + Int($1) } & 0xFF)
        r.writeValue(Data(p), for: rx, type: .withResponse)
    }

    // 7 segmentos (bits a b c d e f g = 0..6), letras estilo despertador
    static let seg: [Character: UInt8] = [
        " ": 0, "-": 0x40, "_": 0x08, ".": 0x08, "'": 0x02, "?": 0x53, "!": 0x0A,
        "0": 0x3F, "1": 0x06, "2": 0x5B, "3": 0x4F, "4": 0x66, "5": 0x6D, "6": 0x7D, "7": 0x07, "8": 0x7F, "9": 0x6F,
        "A": 0x77, "B": 0x7C, "C": 0x39, "D": 0x5E, "E": 0x79, "F": 0x71, "G": 0x3D, "H": 0x76, "I": 0x06,
        "J": 0x1E, "K": 0x75, "L": 0x38, "M": 0x37, "N": 0x54, "O": 0x3F, "P": 0x73, "Q": 0x67, "R": 0x50,
        "S": 0x6D, "T": 0x78, "U": 0x3E, "V": 0x3E, "W": 0x2A, "X": 0x76, "Y": 0x6E, "Z": 0x5B]

    static func clean(_ s: String) -> String {
        s.uppercased().folding(options: .diacriticInsensitive, locale: Locale(identifier: "es_ES"))
            .map { seg[$0] != nil ? String($0) : " " }.joined()
    }
}
