import SwiftUI

@main
struct AroApp: App {
    @StateObject private var ring = Ring.shared
    @StateObject private var store = Store.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var tab = UserDefaults.standard.integer(forKey: "aroTab")

    init() {
        if ProcessInfo.processInfo.arguments.contains("-aroDemo") { Store.shared.seedDemo() }
        let a = UITabBarAppearance()
        a.configureWithOpaqueBackground()
        a.backgroundColor = UIColor(Th.bg)
        UITabBar.appearance().standardAppearance = a
        UITabBar.appearance().scrollEdgeAppearance = a
    }

    var body: some Scene {
        WindowGroup {
            TabView(selection: $tab) {
                TodayView().tabItem { Label("Hoy", systemImage: "figure.walk") }.tag(0)
                SleepView().tabItem { Label("Sueño", systemImage: "moon.fill") }.tag(1)
                AlarmView().tabItem { Label("Alarma", systemImage: "alarm.fill") }.tag(2)
                RingView().tabItem { Label("Anillo", systemImage: "circle.circle") }.tag(3)
            }
            .tint(Th.accent)
            .preferredColorScheme(.dark)
            .environmentObject(ring)
            .environmentObject(store)
            .onChange(of: scenePhase) { p in
                // Al abrir Aro, sincroniza si hace más de 10 min
                if p == .active, ring.phase == .connected, (ring.lastSync ?? .distantPast) < Date().addingTimeInterval(-600) {
                    ring.sync()
                }
            }
        }
    }
}

// MARK: - Estilo

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}

enum Th {
    static let bg = Color(hex: 0x0D0C14)
    static let card = Color.white.opacity(0.06)
    static let stroke = Color.white.opacity(0.08)
    static let accent = Color(hex: 0x9B8CFF)
    static let steps = Color(hex: 0x5EE6A8)
    static let awake = Color(hex: 0xFFB067)
    static let rem = Color(hex: 0xD6CBFF)
    static let light = Color(hex: 0x9B8CFF)
    static let deep = Color(hex: 0x5A3FE0)
    static let hr = Color(hex: 0xFF6B81)
    static let t2 = Color.white.opacity(0.62)
    static let t3 = Color.white.opacity(0.38)

    static func color(_ k: StageType?) -> Color {
        switch k {
        case .deep: return deep
        case .light: return light
        case .rem: return rem
        case .awake: return awake
        case .none: return t3
        }
    }
}

struct Card<Content: View>: View {
    var title: String?
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title { Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Th.t2) }
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Th.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Th.stroke))
    }
}

/// Píldora con el estado de la conexión
struct StatusPill: View {
    @EnvironmentObject var ring: Ring
    var body: some View {
        HStack(spacing: 8) {
            Circle().fill(dot).frame(width: 8, height: 8)
            Text(text).font(.footnote.weight(.medium)).foregroundStyle(Th.t2)
            if let b = ring.battery {
                Spacer(minLength: 4)
                Image(systemName: ring.charging ? "battery.100.bolt" : batteryIcon(b))
                    .font(.footnote).foregroundStyle(b <= 15 ? Th.hr : Th.t2)
                Text("\(b)%").font(.footnote.monospacedDigit()).foregroundStyle(Th.t2)
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 9)
        .background(Th.card, in: Capsule())
    }

    private var dot: Color {
        switch ring.phase {
        case .connected: return Th.steps
        case .syncing: return Th.accent
        case .connecting, .scanning: return Th.awake
        default: return Th.t3
        }
    }

    private var text: String {
        switch ring.phase {
        case .bluetoothOff: return "Bluetooth apagado"
        case .idle: return ring.hasSavedRing ? "Anillo desconectado" : "Sin anillo vinculado"
        case .scanning: return "Buscando anillos…"
        case .connecting: return "Buscando tu anillo…"
        case .syncing: return ring.syncText.isEmpty ? "Sincronizando…" : ring.syncText
        case .connected:
            if let d = ring.lastSync { return "Conectado · " + Fmt.ago(d) }
            return "Conectado"
        }
    }

    private func batteryIcon(_ b: Int) -> String {
        b > 75 ? "battery.100" : b > 50 ? "battery.75" : b > 25 ? "battery.50" : "battery.25"
    }
}

enum Fmt {
    static func hm(_ d: Date) -> String {
        let f = DateFormatter(); f.dateFormat = "H:mm"; return f.string(from: d)
    }
    static func dur(_ min: Int) -> String {
        if min < 60 { return "\(min) min" }
        return "\(min / 60) h \(min % 60) min"
    }
    static func num(_ n: Int) -> String {
        let f = NumberFormatter(); f.numberStyle = .decimal; f.locale = Locale(identifier: "es_ES")
        f.usesGroupingSeparator = true
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }
    static func ago(_ d: Date) -> String {
        let s = Int(Date().timeIntervalSince(d))
        if s < 60 { return "sincronizado ahora" }
        if s < 3600 { return "hace \(s / 60) min" }
        return "a las " + hm(d)
    }
    static func dayName(_ d: Date) -> String {
        let cal = Calendar.current
        if cal.isDateInToday(d) { return "Hoy" }
        if cal.isDateInYesterday(d) { return "Ayer" }
        let f = DateFormatter(); f.locale = Locale(identifier: "es_ES"); f.dateFormat = "EEE d"
        return f.string(from: d).capitalized
    }
    static func weekday(_ d: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "es_ES"); f.dateFormat = "EEEEE"
        return f.string(from: d).uppercased()
    }
}
