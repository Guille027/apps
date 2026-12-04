import Foundation
import SwiftUI
import UserNotifications
#if canImport(AlarmKit)
import AlarmKit
#endif

// MARK: - Cálculo de ciclos

struct CycleOption: Identifiable, Hashable {
    let cycles: Int
    let bed: Date        // cuándo te acuestas
    let wake: Date       // cuándo suena
    var id: Int { cycles }
    var sleepMin: Int { Int(wake.timeIntervalSince(bed) / 60) }
}

enum SleepPlanner {
    /// Despertar al final de un ciclo: acostarse + lo que tardas en dormirte + n ciclos
    static func wakeOptions(bed: Date, latency: Int, cycle: Int, deadline: Date) -> [CycleOption] {
        (3...7).map { n in
            CycleOption(cycles: n, bed: bed, wake: bed.addingTimeInterval(Double(latency + n * cycle) * 60))
        }
        .filter { $0.wake <= deadline }
    }

    /// Al revés: quiero levantarme a tal hora, ¿a qué hora me acuesto?
    static func bedOptions(wake: Date, latency: Int, cycle: Int) -> [CycleOption] {
        [6, 5, 4].map { n in
            CycleOption(cycles: n, bed: wake.addingTimeInterval(-Double(latency + n * cycle) * 60), wake: wake)
        }
    }

    /// La próxima vez que el reloj marque esa hora (hoy o mañana)
    static func next(_ time: Date, after ref: Date = Date()) -> Date {
        let cal = Calendar.current
        let c = cal.dateComponents([.hour, .minute], from: time)
        var d = cal.date(bySettingHour: c.hour ?? 7, minute: c.minute ?? 0, second: 0, of: ref) ?? ref
        if d <= ref { d = cal.date(byAdding: .day, value: 1, to: d) ?? d }
        return d
    }

    /// Duración de TU ciclo, a partir de la separación entre fases REM de tus noches
    static func personalCycle(_ store: Store) -> Int? {
        var gaps: [Double] = []
        for s in store.sleeps.values.sorted(by: { $0.start > $1.start }).prefix(14) {
            let remStarts = s.stages.filter { $0.kind == .rem }.map { $0.start }
            for i in 1..<max(1, remStarts.count) {
                let g = remStarts[i].timeIntervalSince(remStarts[i - 1]) / 60
                if g >= 65 && g <= 130 { gaps.append(g) }
            }
        }
        guard gaps.count >= 4 else { return nil }
        let sorted = gaps.sorted()
        return Int(sorted[sorted.count / 2].rounded())
    }
}

// MARK: - Alarma

final class AlarmCenter: ObservableObject {
    static let shared = AlarmCenter()

    @Published var alarmDate: Date? = UserDefaults.standard.object(forKey: "aro.alarmDate") as? Date
    @Published var lastError: String?
    @AppStorage("aro.alarmID") private var alarmID = ""
    private var ringTimer: Timer?

    var usesSystemAlarm: Bool {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }

    init() {
        if let d = alarmDate, d < Date().addingTimeInterval(-3600) { clearState() }
        armRingVibration()
    }

    @MainActor
    func set(_ date: Date) async {
        await cancel()
        lastError = nil
        var ok = false
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            do {
                let id = try await KitAlarm.schedule(date)
                alarmID = id.uuidString
                ok = true
            } catch {
                lastError = "No pude crear la alarma del sistema (\(error.localizedDescription)). Uso notificaciones."
            }
        }
        #endif
        if !ok { ok = await scheduleNotifications(date) }
        if ok {
            alarmDate = date
            UserDefaults.standard.set(date, forKey: "aro.alarmDate")
            armRingVibration()
        }
    }

    @MainActor
    func cancel() async {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *), let id = UUID(uuidString: alarmID) { KitAlarm.cancel(id) }
        #endif
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: (0..<10).map { "aro.alarm.\($0)" })
        clearState()
    }

    private func clearState() {
        alarmDate = nil
        alarmID = ""
        ringTimer?.invalidate()
        UserDefaults.standard.removeObject(forKey: "aro.alarmDate")
    }

    /// Respaldo si no hay alarmas del sistema: 10 avisos seguidos, uno por minuto
    private func scheduleNotifications(_ date: Date) async -> Bool {
        let c = UNUserNotificationCenter.current()
        guard (try? await c.requestAuthorization(options: [.alert, .sound])) == true else {
            await MainActor.run { lastError = "Activa las notificaciones de Aro en Ajustes para que suene la alarma." }
            return false
        }
        for i in 0..<10 {
            let content = UNMutableNotificationContent()
            content.title = i == 0 ? "Buenos días ☀️" : "Arriba, que se acaba el ciclo"
            content.body = "Has terminado tu ciclo de sueño: es el mejor momento para levantarte."
            content.sound = .default
            if #available(iOS 15.0, *) { content.interruptionLevel = .active }
            let t = date.addingTimeInterval(Double(i) * 60)
            let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: t)
            let req = UNNotificationRequest(identifier: "aro.alarm.\(i)", content: content,
                                            trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
            try? await c.add(req)
        }
        return true
    }

    /// Si Aro sigue viva y conectada a esa hora, el anillo vibra también
    func armRingVibration() {
        ringTimer?.invalidate()
        // El R12 no tiene motor de vibración (solo lo tienen otros modelos de Colmi): no hacemos nada
        guard false, let d = alarmDate, d > Date() else { return }
        ringTimer = Timer(fire: d, interval: 0, repeats: false) { _ in
            for i in 0..<3 {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 4) { Ring.shared.vibrate("Arriba!") }
            }
        }
        RunLoop.main.add(ringTimer!, forMode: .common)
    }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct AroAlarmData: AlarmMetadata {}

@available(iOS 26.0, *)
enum KitAlarm {
    static func schedule(_ date: Date) async throws -> UUID {
        let m = AlarmManager.shared
        if m.authorizationState == .notDetermined { _ = try await m.requestAuthorization() }
        guard m.authorizationState == .authorized else {
            throw NSError(domain: "Aro", code: 1, userInfo: [NSLocalizedDescriptionKey: "permiso de alarmas denegado"])
        }
        let stop = AlarmButton(text: "Estoy despierto", textColor: .white, systemImageName: "sun.max.fill")
        let alert = AlarmPresentation.Alert(title: "Fin de tu ciclo de sueño", stopButton: stop)
        let attrs = AlarmAttributes<AroAlarmData>(presentation: AlarmPresentation(alert: alert), tintColor: Color(hex: 0x9B8CFF))
        let id = UUID()
        let cfg = AlarmManager.AlarmConfiguration<AroAlarmData>(schedule: .fixed(date), attributes: attrs)
        _ = try await m.schedule(id: id, configuration: cfg)
        return id
    }

    static func cancel(_ id: UUID) { try? AlarmManager.shared.cancel(id: id) }
}
#endif
