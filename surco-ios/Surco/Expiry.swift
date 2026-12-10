import Foundation
import SwiftUI
import UserNotifications

/// Cuándo caduca la app instalada con SideStore/Sideloadly (fecha de su perfil de instalación)
/// y aviso un día antes.
enum Expiry {
    /// Fecha de caducidad (nil si no se puede leer, p. ej. en el simulador o instalada desde la App Store)
    static let date: Date? = {
        if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-surcoExpiry"), i + 1 < ProcessInfo.processInfo.arguments.count,
           let h = Double(ProcessInfo.processInfo.arguments[i + 1]) { return Date().addingTimeInterval(h * 3600) }   // capturas de prueba
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url) else { return nil }
        // el perfil es un plist dentro de una firma: se busca el trozo <?xml … </plist>
        let s = String(decoding: data, as: UTF8.self)
        guard let a = s.range(of: "<?xml"), let b = s.range(of: "</plist>", range: a.upperBound..<s.endIndex) else { return nil }
        let xml = Data(s[a.lowerBound..<b.upperBound].utf8)
        guard let pl = try? PropertyListSerialization.propertyList(from: xml, format: nil) as? [String: Any] else { return nil }
        return pl["ExpirationDate"] as? Date
    }()

    static func left(_ now: Date = Date()) -> TimeInterval? { date.map { $0.timeIntervalSince(now) } }

    static func text(_ now: Date = Date()) -> String {
        guard let l = left(now) else { return "" }
        if l <= 0 { return "Caducada" }
        let d = Int(l / 86400), h = Int(l.truncatingRemainder(dividingBy: 86400) / 3600), m = Int(l.truncatingRemainder(dividingBy: 3600) / 60)
        if d > 0 { return "\(d) \(d == 1 ? "día" : "días") y \(h) h" }
        if h > 0 { return "\(h) h y \(m) min" }
        return "\(m) min"
    }

    /// Programa el aviso de «te queda un día» (y otro 2 h antes). Se rehace cada vez que abres la app,
    /// así vale también después de renovarla.
    static func schedule() {
        guard let exp = date else { return }
        let c = UNUserNotificationCenter.current()
        c.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            guard ok else { return }
            c.removePendingNotificationRequests(withIdentifiers: ["caduca-1d", "caduca-2h"])
            func add(_ id: String, _ at: Date, _ title: String, _ body: String) {
                guard at > Date() else { return }
                let n = UNMutableNotificationContent()
                n.title = title; n.body = body; n.sound = .default
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: at)
                c.add(UNNotificationRequest(identifier: id, content: n, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
            }
            let f = DateFormatter(); f.locale = Locale(identifier: "es_ES"); f.dateFormat = "EEEE 'a las' HH:mm"
            add("caduca-1d", exp.addingTimeInterval(-86400), "Surco caduca mañana", "Te queda 1 día (\(f.string(from: exp))). Renuévala en SideStore para no perder nada.")
            add("caduca-2h", exp.addingTimeInterval(-7200), "Surco caduca en 2 horas", "Renuévala ya en SideStore.")
        }
    }
}

/// Tarjeta con la cuenta atrás (pestaña Tú)
struct ExpiryCard: View {
    var body: some View {
        if let exp = Expiry.date {
            TimelineView(.periodic(from: .now, by: 30)) { ctx in
                let l = Expiry.left(ctx.date) ?? 0
                let urgent = l < 86400 * 1.5
                let f: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "es_ES"); f.dateFormat = "EEEE d 'de' MMMM, HH:mm"; return f }()
                HStack(spacing: 14) {
                    ZStack {
                        Circle().stroke(Color.white.opacity(0.12), lineWidth: 5)
                        Circle().trim(from: 0, to: CGFloat(max(0, min(1, l / (7 * 86400)))))
                            .stroke(urgent ? T.warm : T.pl, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                        Image(systemName: urgent ? "exclamationmark" : "hourglass").font(.system(size: 16, weight: .bold)).foregroundColor(urgent ? T.warm : T.pl)
                    }
                    .frame(width: 48, height: 48)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(l <= 0 ? "La app ha caducado" : "La app caduca en \(Expiry.text(ctx.date))")
                            .font(.dm(16, .bold)).foregroundColor(urgent ? T.warmText : T.t1)
                        Text(f.string(from: exp).capitalized(with: Locale(identifier: "es_ES")) + " · te aviso un día antes")
                            .font(.dm(12.5)).foregroundColor(T.t2)
                    }
                    Spacer(minLength: 0)
                }
                .padding(14)
                .background(RoundedRectangle(cornerRadius: 18).fill(urgent ? T.warm.opacity(0.14) : T.card))
                .overlay(RoundedRectangle(cornerRadius: 18).stroke(urgent ? T.warm.opacity(0.5) : Color.clear, lineWidth: 1))
            }
        }
    }
}
