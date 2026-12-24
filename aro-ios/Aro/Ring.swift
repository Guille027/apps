import Foundation
import CoreBluetooth

/// Identificadores Bluetooth del Colmi R12 (protocolo QRing / Yawell)
enum RingUUID {
    static let service1 = CBUUID(string: "6E40FFF0-B5A3-F393-E0A9-E50E24DCCA9E")
    static let write1 = CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
    static let notify1 = CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E")
    static let service2 = CBUUID(string: "DE5BF728-D711-4E47-AF26-65E3012A5DC7")
    static let command2 = CBUUID(string: "DE5BF72A-D711-4E47-AF26-65E3012A5DC7")
    static let notify2 = CBUUID(string: "DE5BF729-D711-4E47-AF26-65E3012A5DC7")
}

struct FoundRing: Identifiable {
    let id: UUID
    let name: String
    var rssi: Int
    let peripheral: CBPeripheral
}

extension Notification.Name {
    /// El anillo ha mandado un "toque" (gesto). Lo usaremos para controlar Surco.
    static let ringTap = Notification.Name("aro.ringTap")
}

final class Ring: NSObject, ObservableObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    static let shared = Ring()

    enum Phase: Equatable { case bluetoothOff, idle, scanning, connecting, connected, syncing }

    @Published var phase: Phase = .idle
    @Published var found: [FoundRing] = []
    @Published var ringName: String? = UserDefaults.standard.string(forKey: "aro.ringName")
    @Published var battery: Int?
    @Published var charging = false
    @Published var liveHR: Int?
    @Published var liveOn = false
    @Published var syncText = ""
    @Published var lastSync: Date? = UserDefaults.standard.object(forKey: "aro.lastSync") as? Date
    @Published var hrInterval: Int?
    @Published var taps = 0
    @Published var lastTap: Date?
    @Published var log: [String] = []

    var hasSavedRing: Bool { savedID != nil }

    private let store = Store.shared
    private var central: CBCentralManager!
    private var peripheral: CBPeripheral?
    private var write1: CBCharacteristic?
    private var command2: CBCharacteristic?
    private var readyScheduled = false

    private enum Step { case activity(Int), heartRate(Int), sleep }
    private var queue: [Step] = []
    private var current: Step?
    private var stepTimer: Timer?
    private var scanTimer: Timer?

    private var activityNewCalories = false
    private var hrDay = Date()
    private var hrTotal = 0
    private var hrValues = [Int](repeating: 0, count: 288)
    private var bigBuffer: [UInt8]?
    private var livePackets = 0

    private var savedID: UUID? {
        get { UserDefaults.standard.string(forKey: "aro.ringID").flatMap(UUID.init(uuidString:)) }
        set { UserDefaults.standard.set(newValue?.uuidString, forKey: "aro.ringID") }
    }

    override init() {
        super.init()
        if ProcessInfo.processInfo.arguments.contains("-aroDemo") { return }
        central = CBCentralManager(delegate: self, queue: .main)
    }

    // MARK: - Utilidades de paquetes

    /// Paquete de 16 bytes: comando + datos + suma de comprobación en el último byte
    static func packet(_ bytes: [UInt8]) -> Data {
        var p = [UInt8](repeating: 0, count: 16)
        for (i, b) in bytes.prefix(15).enumerated() { p[i] = b }
        p[15] = UInt8(p[0..<15].reduce(0) { $0 + Int($1) } & 0xFF)
        return Data(p)
    }

    static func bcd(_ v: Int) -> UInt8 { UInt8(((v / 10) << 4) | (v % 10)) }
    static func fromBCD(_ b: UInt8) -> Int { Int(b >> 4) * 10 + Int(b & 0x0F) }
    static func u16(_ b: [UInt8], _ i: Int) -> Int { Int(b[i]) | (Int(b[i + 1]) << 8) }
    static func hex(_ b: [UInt8]) -> String { b.map { String(format: "%02X", $0) }.joined(separator: " ") }

    func addLog(_ s: String) {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        log.append("\(f.string(from: Date()))  \(s)")
        if log.count > 600 { log.removeFirst(log.count - 600) }
    }

    // MARK: - Conexión

    func scan() {
        guard central?.state == .poweredOn else { phase = .bluetoothOff; return }
        found = []
        phase = .scanning
        // Si el anillo ya está conectado al iPhone (Ajustes > Bluetooth) no se anuncia: hay que pedírselo a iOS
        for p in central.retrieveConnectedPeripherals(withServices: [RingUUID.service1, RingUUID.service2]) {
            addLog("Anillo ya conectado al iPhone: \(p.name ?? "?")")
            found.append(FoundRing(id: p.identifier, name: p.name ?? "Anillo conectado", rssi: 0, peripheral: p))
        }
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        scanTimer?.invalidate()
        scanTimer = Timer.scheduledTimer(withTimeInterval: 20, repeats: false) { [weak self] _ in
            guard let self, self.phase == .scanning else { return }
            self.central.stopScan()
            self.phase = .idle
        }
    }

    func connect(_ f: FoundRing) {
        central.stopScan()
        scanTimer?.invalidate()
        ringName = f.name
        UserDefaults.standard.set(f.name, forKey: "aro.ringName")
        savedID = f.id
        open(f.peripheral)
    }

    private func open(_ p: CBPeripheral) {
        peripheral = p
        p.delegate = self
        phase = .connecting
        central.connect(p, options: nil)
    }

    func forget() {
        if let p = peripheral { central.cancelPeripheralConnection(p) }
        savedID = nil
        peripheral = nil
        ringName = nil
        UserDefaults.standard.removeObject(forKey: "aro.ringName")
        battery = nil
        phase = .idle
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        guard c.state == .poweredOn else { phase = .bluetoothOff; return }
        phase = .idle
        if let id = savedID, let p = c.retrievePeripherals(withIdentifiers: [id]).first {
            addLog("Reconectando con el anillo guardado")
            open(p)
        }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber) {
        let name = (ad[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        let up = name.uppercased()
        let services = (ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
        let looksLikeRing = services.contains(RingUUID.service1) || services.contains(RingUUID.service2)
            || up.range(of: #"^R\d{2}"#, options: .regularExpression) != nil
            || up.contains("COLMI") || up.contains("RING") || up.contains("YAWELL")
        guard looksLikeRing else { return }
        if let i = found.firstIndex(where: { $0.id == p.identifier }) {
            found[i].rssi = rssi.intValue
        } else {
            found.append(FoundRing(id: p.identifier, name: name, rssi: rssi.intValue, peripheral: p))
            found.sort { $0.rssi > $1.rssi }
        }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        addLog("Conectado a \(p.name ?? "anillo")")
        readyScheduled = false
        write1 = nil
        command2 = nil
        p.discoverServices([RingUUID.service1, RingUUID.service2])
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        addLog("No se pudo conectar: \(error?.localizedDescription ?? "?")")
        reconnectLater(p)
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        addLog("Desconectado")
        DispatchQueue.main.async { FindPhone.shared.stop() }
        stepTimer?.invalidate()
        queue = []
        current = nil
        liveOn = false
        reconnectLater(p)
    }

    /// iOS deja la conexión "pendiente" y la completa sola cuando el anillo vuelve a estar cerca
    private func reconnectLater(_ p: CBPeripheral) {
        guard savedID == p.identifier else { phase = .idle; return }
        phase = .connecting
        central.connect(p, options: nil)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        for s in p.services ?? [] { p.discoverCharacteristics(nil, for: s) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        for c in s.characteristics ?? [] {
            switch c.uuid {
            case RingUUID.write1: write1 = c
            case RingUUID.command2: command2 = c
            case RingUUID.notify1, RingUUID.notify2: p.setNotifyValue(true, for: c)
            default: break
            }
        }
        if write1 != nil && !readyScheduled {
            readyScheduled = true
            // El anillo necesita un par de segundos para asentarse tras conectar
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.onReady() }
        }
    }

    private func onReady() {
        guard peripheral?.state == .connected else { return }
        phase = .connected
        setTime()
        send([0x03])                  // batería
        sendRingText()                // texto propio en la pantalla de pasos
        if nightHR { send([0x1E, 0x01]) }   // si se cortó por la noche, seguir midiendo
        send([0x16, 0x01])            // leer intervalo de pulso
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.sync() }
    }

    // MARK: - Texto en la pantalla del anillo (firmware propio 1.11+)
    // Sustituye la pantalla de pasos por un texto fijo de 5 caracteres de 7 segmentos.

    @Published var ringText: String = UserDefaults.standard.string(forKey: "aro.ringText") ?? ""

    static let seg: [Character: UInt8] = [
        " ": 0, "-": 0x40, "_": 0x08, ".": 0x08, "'": 0x02, "?": 0x53, "!": 0x0A,
        "0": 0x3F, "1": 0x06, "2": 0x5B, "3": 0x4F, "4": 0x66, "5": 0x6D, "6": 0x7D, "7": 0x07, "8": 0x7F, "9": 0x6F,
        "A": 0x77, "B": 0x7C, "C": 0x39, "D": 0x5E, "E": 0x79, "F": 0x71, "G": 0x3D, "H": 0x76, "I": 0x06,
        "J": 0x1E, "K": 0x75, "L": 0x38, "M": 0x37, "N": 0x54, "O": 0x3F, "P": 0x73, "Q": 0x67, "R": 0x50,
        "S": 0x6D, "T": 0x78, "U": 0x3E, "V": 0x3E, "W": 0x2A, "X": 0x76, "Y": 0x6E, "Z": 0x5B]

    static func cleanText(_ s: String) -> String {
        String(s.uppercased().folding(options: .diacriticInsensitive, locale: Locale(identifier: "es_ES"))
            .map { seg[$0] != nil ? $0 : " " }.prefix(80))
    }

    func setRingText(_ t: String) {
        let c = Ring.cleanText(t)
        ringText = c
        UserDefaults.standard.set(c, forKey: "aro.ringText")
        sendRingText()
    }

    private var textTimer: Timer?
    private var textPos = 0

    private func sendRingText() {
        textTimer?.invalidate(); textTimer = nil
        let t = ringText.trimmingCharacters(in: .whitespaces)
        if t.isEmpty { send([0x3B, 0xEC]); return }
        if t.count <= 5 { sendText5(t.padding(toLength: 5, withPad: " ", startingAt: 0)); return }
        // más de 5 letras: carrusel (el anillo lo pinta al momento si está en esa pantalla)
        let a = Array("     " + t + "     ")
        textPos = 0
        let step = { [weak self] in
            guard let self else { return }
            self.sendText5(String(a[self.textPos..<self.textPos + 5]))
            self.textPos = (self.textPos + 1) % (a.count - 4)
        }
        step()
        textTimer = Timer.scheduledTimer(withTimeInterval: 0.6, repeats: true) { _ in step() }
    }

    private func sendText5(_ w: String) {
        guard write1 != nil else { return }
        let segs: [UInt8] = w.map { Ring.seg[$0] ?? 0 }
        let p: [UInt8] = [0x3B, 0xED, 0x01] + segs + [0x00, 0x00]
        guard let pk = peripheral, let c = write1 else { return }
        pk.writeValue(Ring.packet(p), for: c, type: c.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse)
    }

    // MARK: - Envío

    private func send(_ bytes: [UInt8]) {
        guard let p = peripheral, let c = write1 else { return }
        let data = Ring.packet(bytes)
        if bytes.first != 0x1E && bytes.first != 0x69 { addLog("→ " + Ring.hex([UInt8](data))) }
        let type: CBCharacteristicWriteType = c.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        p.writeValue(data, for: c, type: type)
    }

    private func sendBig(_ bytes: [UInt8]) -> Bool {
        guard let p = peripheral, let c = command2 else { return false }
        addLog("⇒ " + Ring.hex(bytes))
        let type: CBCharacteristicWriteType = c.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        p.writeValue(Data(bytes), for: c, type: type)
        return true
    }

    /// Pone la hora local en el anillo (la pantalla del R12 la muestra)
    func setTime() {
        let c = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date())
        send([0x01, Ring.bcd((c.year ?? 2026) % 100), Ring.bcd(c.month ?? 1), Ring.bcd(c.day ?? 1),
              Ring.bcd(c.hour ?? 0), Ring.bcd(c.minute ?? 0), Ring.bcd(c.second ?? 0), 0x01])
    }

    func setHRInterval(_ minutes: Int) {
        send([0x16, 0x02, minutes > 0 ? 0x01 : 0x02, UInt8(max(0, min(60, minutes)))])
        hrInterval = minutes
    }

    func findRing() { send([0x50, 0x55, 0xAA]) }

    // MARK: - Pulso en vivo

    @Published var liveStatus = ""
    private var liveSignal = false
    private var liveTimer: Timer?

    /// Medición manual (comando 0x69, tipo 1 = pulso). El R12 tarda ~20–30 s en dar la primera lectura.
    func startLive() {
        liveHR = nil
        livePackets = 0
        liveOn = true
        liveStatus = "Midiendo… quédate quieto"
        liveSignal = false
        send([0x69, 0x01])
        liveTimer?.invalidate()
        var elapsed = 0
        liveTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] t in
            guard let self else { t.invalidate(); return }
            elapsed += 5
            if !self.liveOn { t.invalidate(); return }
            // Antes se mandaba "seguir midiendo" cada 5 s y eso reiniciaba la medición: ahora no.
            // Si a los 35 s no hay número, probamos también el modo de pulso continuo (0x1E).
            if self.liveHR == nil && elapsed == 35 {
                self.addLog("Sin número a los 35 s: pruebo el pulso continuo")
                self.send([0x1E, 0x01])
            }
            if self.liveHR == nil && elapsed >= 75 {
                self.liveStatus = self.liveSignal ? "Hay señal pero no se estabiliza. Quédate quieto con la mano apoyada y prueba otra vez." : "El sensor no toca la piel. Ajusta el anillo y prueba otra vez."
                self.stopLive(keepStatus: true)
            } else if elapsed >= 150 {
                self.stopLive()
            }
        }
    }

    // MARK: - Pulso toda la noche (despertador inteligente)

    private(set) var nightHR = false
    func startNightHR() { nightHR = true; livePackets = 0; send([0x1E, 0x01]) }
    func stopNightHR() { guard nightHR else { return }; nightHR = false; send([0x1E, 0x02]) }

    // MARK: - Buscar el móvil: mantener pulsado en la pantalla de batería

    /// Última pantalla del anillo según sus toques (1 hora, 2 pasos, 3 pulso/Surco, 5 batería)
    private var ringPage = 1
    private func touchEvent(_ b: [UInt8]) {
        guard b.count > 4 else { return }
        switch b[2] {
        case 0x0F:
            ringPage = Int(b[4])
            if FindPhone.shared.ringing { DispatchQueue.main.async { FindPhone.shared.stop() } }   // un toque lo para
        case 0x12:   // llevas ~2 s pulsando. El firmware 1.16 manda la pantalla en [14] y avisa al soltar (0x14)
            let page = b.count > 14 ? Int(b[14]) : 0
            guard page == 5 || (page == 0 && ringPage == 5) else { return }
            DispatchQueue.main.async {
                let problem = FindPhone.shared.ring(limit: page == 5 ? 30 : 5)
                self.addLog(problem.map { "Buscar móvil: \($0)" } ?? "Buscar móvil: sonando")
            }
        case 0x14:   // has soltado
            DispatchQueue.main.async { FindPhone.shared.stop() }
        default: break
        }
    }

    func stopLive(keepStatus: Bool = false) {
        liveOn = false
        liveTimer?.invalidate()
        if !keepStatus { liveStatus = "" }
        send([0x6A, 0x01, 0x00, 0x00])
        send([0x1E, 0x02])
    }

    /// Hace vibrar el anillo (y enseña el texto en su pantalla) con el comando de mensaje
    func vibrate(_ text: String = "Aro") {
        guard phase == .connected || phase == .syncing else { return }
        let t = Array(text.utf8.prefix(11))
        send([0x72, 0x01, 0x01, 0x01] + t)
    }

    /// Modo gestos (experimental): el mismo que usa "Toma una foto" en QRing
    @Published var gesturesOn = false
    func setGestures(_ on: Bool) {
        gesturesOn = on
        send([0x02, on ? 0x04 : 0x06])
    }

    // MARK: - Sincronización

    func sync() {
        guard phase == .connected else { return }
        queue = (0..<7).map { Step.activity($0) } + [.heartRate(0), .heartRate(1), .heartRate(2), .sleep]
        phase = .syncing
        next()
    }

    @MainActor
    func syncAndWait() async {
        sync()
        var waited = 0
        while phase == .syncing && waited < 240 {
            try? await Task.sleep(nanoseconds: 250_000_000)
            waited += 1
        }
    }

    private func armTimer() {
        stepTimer?.invalidate()
        stepTimer = Timer.scheduledTimer(withTimeInterval: 10, repeats: false) { [weak self] _ in
            self?.addLog("Sin respuesta, paso al siguiente dato")
            self?.next()
        }
    }

    private func next() {
        stepTimer?.invalidate()
        guard !queue.isEmpty else { finishSync(); return }
        let step = queue.removeFirst()
        current = step
        switch step {
        case .activity(let d):
            syncText = "Leyendo pasos (\(d == 0 ? "hoy" : "hace \(d) d"))…"
            activityNewCalories = false
            send([0x43, UInt8(d), 0x0F, 0x00, 0x5F, 0x01])
        case .heartRate(let d):
            syncText = "Leyendo pulso…"
            let cal = Calendar.current
            let day = cal.startOfDay(for: cal.date(byAdding: .day, value: -d, to: Date()) ?? Date())
            hrDay = day
            hrTotal = 0
            hrValues = [Int](repeating: 0, count: 288)
            // El anillo trabaja en hora local: medianoche local expresada como si fuera UTC
            let ts = UInt32(Int(day.timeIntervalSince1970) + TimeZone.current.secondsFromGMT(for: day))
            send([0x15, UInt8(ts & 0xFF), UInt8((ts >> 8) & 0xFF), UInt8((ts >> 16) & 0xFF), UInt8((ts >> 24) & 0xFF)])
        case .sleep:
            syncText = "Leyendo sueño…"
            bigBuffer = nil
            if !sendBig([0xBC, 0x27, 0x01, 0x00, 0xFF, 0x00, 0xFF]) {
                addLog("Este anillo no tiene el canal de sueño")
                next()
                return
            }
        }
        armTimer()
    }

    private func finishSync() {
        current = nil
        store.save()
        lastSync = Date()
        UserDefaults.standard.set(lastSync, forKey: "aro.lastSync")
        syncText = ""
        if phase == .syncing { phase = .connected }
        addLog("Sincronización terminada")
    }

    // MARK: - Recepción

    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard let v = c.value, !v.isEmpty else { return }
        let b = [UInt8](v)
        if c.uuid == RingUUID.notify1 { handle1(b) } else if c.uuid == RingUUID.notify2 { handle2(b) }
    }

    private func handle1(_ b: [UInt8]) {
        guard b.count >= 4 else { return }
        if b[0] != 0x1E && b[0] != 0x69 { addLog("← " + Ring.hex(b)) }
        switch b[0] {
        case 0x02:
            if b[1] != 0x02 { break }                               // 02 02 = gesto; 02 00 = respuesta a nuestro comando
            taps += 1
            lastTap = Date()
            NotificationCenter.default.post(name: .ringTap, object: nil)
        case 0x03:
            battery = Int(b[1])
            charging = b[2] == 1
        case 0x16:
            if b[1] != 0x02 { hrInterval = b[2] == 0x01 ? Int(b[3]) : 0 }
        case 0x1E:
            if livePackets < 3 { addLog("← " + Ring.hex(b)) }
            if b[1] > 0 {
                liveHR = Int(b[1]); liveStatus = "Pulso continuo"
                if nightHR { let v = Int(b[1]); Task { @MainActor in SmartWake.shared.sample(v) } }
            }
            livePackets += 1
            if (liveOn || nightHR) && livePackets % 30 == 0 { send([0x1E, 0x03]) }   // seguir midiendo
        case 0x69:
            // 69 01 err bpm .. .. rawLo rawHi: el anillo manda la señal en bruto (bytes 6-7) hasta que calcula las pulsaciones
            if b[1] == 0x01 && b[2] == 0 && b[3] > 0 {
                liveHR = Int(b[3])
                liveStatus = "Medido"
                addLog("Pulso medido: \(b[3]) lpm")
            } else if b[1] == 0x01 && b[2] == 0 && b.count > 7 && (b[6] > 0 || b[7] > 0) {
                if !liveSignal { liveSignal = true; liveStatus = "Señal recibida, calculando…" }
            } else if b[2] == 0x01 && liveOn && !liveSignal {
                liveStatus = "Sin contacto: ajusta el anillo"
            }
        case 0x73:
            if b[1] == 0x0C { battery = Int(b[2]); charging = b[3] == 1 }
            if b[1] == 0x30 { touchEvent(b) }   // toques del anillo (firmware propio)
        case 0x43:
            if case .activity = current { if handleActivity(b) { next() } else { armTimer() } }
        case 0x15:
            if case .heartRate = current { if handleHeartRate(b) { next() } else { armTimer() } }
        default:
            break
        }
    }

    /// Devuelve true cuando ha terminado ese día
    private func handleActivity(_ b: [UInt8]) -> Bool {
        if b[1] == 0xFF { return true }                          // día sin datos
        if b[1] == 0xF0 { activityNewCalories = b[3] == 1; return false }
        let cal = Calendar.current
        var dc = DateComponents()
        dc.year = 2000 + Ring.fromBCD(b[1])
        dc.month = Ring.fromBCD(b[2])
        dc.day = Ring.fromBCD(b[3])
        guard let date = cal.date(from: dc) else { return true }
        let calories = Ring.u16(b, 7) * (activityNewCalories ? 10 : 1)
        store.setActivity(date: date, quarter: Int(b[4]), steps: Ring.u16(b, 9), cal: calories, dist: Ring.u16(b, 11))
        return Int(b[5]) >= Int(b[6]) - 1
    }

    private func handleHeartRate(_ b: [UInt8]) -> Bool {
        let n = Int(b[1])
        if n == 0xFF { return true }
        if n == 0 {
            hrTotal = Int(b[2])
            if hrTotal <= 1 { return true }
            return false
        }
        let start = n == 1 ? 6 : 2
        let base = n == 1 ? 0 : 9 + (n - 2) * 13
        for i in start..<15 {
            let slot = base + i - start
            if slot < 288 { hrValues[slot] = Int(b[i]) }
        }
        if n >= hrTotal - 1 {
            store.setHR(date: hrDay, values: hrValues)
            return true
        }
        return false
    }

    /// Canal "big data": los paquetes llegan troceados, se juntan hasta tener la longitud anunciada
    private func handle2(_ chunk: [UInt8]) {
        var b = chunk
        if let prev = bigBuffer { b = prev + chunk }
        guard b.count >= 6, b[0] == 0xBC else { bigBuffer = nil; addLog("⇐ " + Ring.hex(chunk)); return }
        let len = Ring.u16(b, 2)
        if b.count < len + 6 { bigBuffer = b; armTimer(); return }
        bigBuffer = nil
        addLog("⇐ " + Ring.hex(Array(b.prefix(64))) + (b.count > 64 ? " … (\(b.count) bytes)" : ""))
        if b[1] == 0x27 {
            parseSleep(b)
            if case .sleep = current { next() }
        }
    }

    private func parseSleep(_ v: [UInt8]) {
        let len = Ring.u16(v, 2)
        guard len >= 2, v.count > 7 else { addLog("Sin datos de sueño"); return }
        let days = Int(v[6])
        var i = 7
        let cal = Calendar.current
        for _ in 0..<days {
            guard i + 6 <= v.count else { break }
            let daysAgo = Int(v[i])
            let dayBytes = Int(v[i + 1])
            let startMin = Ring.u16(v, i + 2)
            let endMin = Ring.u16(v, i + 4)
            i += 6
            let day = cal.startOfDay(for: cal.date(byAdding: .day, value: -daysAgo, to: Date()) ?? Date())
            let start = day.addingTimeInterval(Double(startMin > endMin ? startMin - 1440 : startMin) * 60)
            let end = day.addingTimeInterval(Double(endMin) * 60)
            var stages: [Stage] = []
            var t = start
            var j = 4
            while j < dayBytes {
                guard i + 1 < v.count else { break }
                let type = Int(v[i]), mins = Int(v[i + 1])
                if mins > 0 {
                    stages.append(Stage(type: type, start: t, minutes: mins))
                    t = t.addingTimeInterval(Double(mins) * 60)
                }
                i += 2
                j += 2
            }
            if end > start {
                store.setSleep(SleepSession(start: start, end: end, stages: stages), dayKey: Store.key(day))
            }
        }
    }
}
