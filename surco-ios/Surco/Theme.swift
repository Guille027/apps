import SwiftUI
import UIKit

// Paleta de Surco (la misma que la APK)
extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: alpha)
    }
}

enum T {
    static let bg = Color(hex: 0x0B1E21)
    static let p = Color(hex: 0x4DB6A9)
    static let pl = Color(hex: 0x9ADCD0)
    static let mint = Color(hex: 0xCDE9E3)
    static let warm = Color(hex: 0xE8875A)
    static let warmText = Color(hex: 0xF2B08E)
    static let card = Color.white.opacity(0.08)
    static let stroke = Color.white.opacity(0.2)
    static let t1 = Color.white
    static let t2 = Color(hex: 0x9BB7B4)
    static let t3 = Color(hex: 0x67827F)
    static let pink = Color(hex: 0xF07A8A)
    static let violet = Color(hex: 0xA07BE6)

    /// Colores de portada por nombre (como Covers.colors en Android)
    static let tilePairs: [(UInt32, UInt32)] = [
        (0xE8875A, 0x9A3E22), (0x4DB6A9, 0x1F5E58), (0xE45A7A, 0x8E2E50), (0x5B7FD0, 0x2A3F7A),
        (0x8E6FE0, 0x4B3699), (0x7CCFB8, 0x2C6E62), (0xD9A441, 0x8A5A12), (0xC75B8F, 0x6E2A55),
    ]
    static let mixPairs: [(UInt32, UInt32)] = [(0xE8728A, 0xBE4A72), (0x45B3A2, 0x24766C), (0x9A6FE6, 0x6A44C2), (0xE8875A, 0xB8532E), (0x5B8BD9, 0x2F539A), (0xD6A23E, 0x9A6A14)]

    static func pair(for key: String) -> (Color, Color) {
        var h: UInt32 = 5381
        for b in key.utf8 { h = (h &* 33) &+ UInt32(b) }
        let p = tilePairs[Int(h % UInt32(tilePairs.count))]
        return (Color(hex: p.0), Color(hex: p.1))
    }

    static func mix(_ i: Int) -> (Color, Color) {
        let p = mixPairs[i % mixPairs.count]
        return (Color(hex: p.0), Color(hex: p.1))
    }
}

extension Font {
    static func dm(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        if UIFont(name: "DM Sans", size: size) != nil || UIFont.familyNames.contains("DM Sans") {
            return .custom("DM Sans", size: size).weight(weight)
        }
        return .system(size: size, weight: weight)
    }
}

/// Fondo con el brillo naranja arriba a la derecha (como la foto de referencia)
struct GlowBg: View {
    var body: some View {
        ZStack {
            T.bg
            RadialGradient(colors: [T.warm.opacity(0.45), .clear], center: UnitPoint(x: 1.0, y: 0.0), startRadius: 10, endRadius: 420)
            RadialGradient(colors: [T.p.opacity(0.28), .clear], center: UnitPoint(x: 0.0, y: 0.05), startRadius: 10, endRadius: 360)
        }
        .ignoresSafeArea()
    }
}

/// Portada con la inicial (cuando no hay foto)
struct LetterTile: View {
    let key: String
    let name: String
    var radius: CGFloat = 8
    var body: some View {
        let c = T.pair(for: key)
        GeometryReader { g in
            ZStack {
                LinearGradient(colors: [c.0, c.1], startPoint: .topLeading, endPoint: .bottomTrailing)
                LinearGradient(colors: [Color.white.opacity(0.18), .clear], startPoint: .topTrailing, endPoint: .center)
                Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
                    .font(.dm(g.size.width * 0.42, .bold))
                    .foregroundColor(.white.opacity(0.95))
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

/// Portada de un Mix diario: degradado + ondas + «MIX» + «Mix N»
struct MixTile: View {
    let index: Int
    var radius: CGFloat = 14
    var body: some View {
        let c = T.mix(index)
        GeometryReader { g in
            let w = g.size.width
            ZStack(alignment: .bottomLeading) {
                LinearGradient(colors: [c.0, c.1], startPoint: .topLeading, endPoint: .bottomTrailing)
                ForEach(0..<6, id: \.self) { i in
                    Circle()
                        .stroke(Color.white.opacity(0.13), lineWidth: max(1, w * 0.006))
                        .frame(width: w * (0.25 + CGFloat(i) * 0.3), height: w * (0.25 + CGFloat(i) * 0.3))
                        .position(x: w * 0.8, y: w * 0.2)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text("MIX")
                        .font(.dm(w * 0.075, .bold))
                        .kerning(1.5)
                        .padding(.horizontal, w * 0.04).padding(.vertical, w * 0.015)
                        .background(Color.black.opacity(0.22))
                        .clipShape(RoundedRectangle(cornerRadius: w * 0.03))
                        .foregroundColor(.white)
                    Spacer()
                    Text("Mix \(index + 1)")
                        .font(.dm(w * 0.16, .bold))
                        .foregroundColor(.white)
                }
                .padding(w * 0.07)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

/// Disco de vinilo
struct Vinyl<Center: View>: View {
    var label: Color = T.p
    var spinning: Bool = false
    /// lo que va en la etiqueta del centro (la portada); gira con el disco
    @ViewBuilder var center: () -> Center
    @State private var angle: Double = 0
    var body: some View {
        GeometryReader { g in
            let s = min(g.size.width, g.size.height)
            ZStack {
                Circle().fill(Color(hex: 0x15161A))
                ForEach(0..<9, id: \.self) { i in
                    Circle().stroke(Color.white.opacity(0.06), lineWidth: 1)
                        .frame(width: s * (0.95 - CGFloat(i) * 0.06), height: s * (0.95 - CGFloat(i) * 0.06))
                }
                Circle().trim(from: 0.55, to: 0.68).stroke(Color.white.opacity(0.1), style: StrokeStyle(lineWidth: s * 0.02, lineCap: .round))
                    .frame(width: s * 0.78, height: s * 0.78)
                Circle().trim(from: 0.05, to: 0.18).stroke(Color.white.opacity(0.1), style: StrokeStyle(lineWidth: s * 0.02, lineCap: .round))
                    .frame(width: s * 0.78, height: s * 0.78)
                Circle().fill(LinearGradient(colors: [label, label.opacity(0.65)], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: s * 0.42, height: s * 0.42)
                center().frame(width: s * 0.42, height: s * 0.42).clipShape(Circle())
                Circle().fill(T.bg).frame(width: s * 0.045, height: s * 0.045)
            }
            .frame(width: s, height: s)
            .rotationEffect(.degrees(angle))
            .frame(width: g.size.width, height: g.size.height)
        }
        .onAppear { if spinning { spin() } }
        .onChange(of: spinning) { on in if on { spin() } else { withAnimation(.easeOut(duration: 0.6)) { angle = angle.truncatingRemainder(dividingBy: 360) } } }
    }
    private func spin() {
        withAnimation(.linear(duration: 4).repeatForever(autoreverses: false)) { angle += 360 }
    }
}

extension Vinyl where Center == EmptyView {
    init(label: Color = T.p, spinning: Bool = false) { self.label = label; self.spinning = spinning; self.center = { EmptyView() } }
}

/// Ondas de colores (como el «Wave» de Android)
struct Wave: View {
    let seed: Int
    var bars: Int = 46
    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            let step = w / CGFloat(bars)
            Canvas { ctx, _ in
                var r = UInt64(truncatingIfNeeded: seed &* 2654435761 &+ 7)
                for i in 0..<bars {
                    r = r &* 6364136223846793005 &+ 1442695040888963407
                    let v = Double((r >> 33) % 1000) / 1000.0
                    let bh = h * CGFloat(0.25 + 0.75 * v)
                    let x = CGFloat(i) * step + step / 2
                    let t = Double(i) / Double(max(1, bars - 1))
                    let col = Color(.sRGB, red: 0.30 + (0.91 - 0.30) * t, green: 0.71 + (0.53 - 0.71) * t, blue: 0.66 + (0.35 - 0.66) * t, opacity: 1)
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: h / 2 - bh / 2))
                    p.addLine(to: CGPoint(x: x, y: h / 2 + bh / 2))
                    ctx.stroke(p, with: .color(col), style: StrokeStyle(lineWidth: step * 0.55, lineCap: .round))
                }
            }
        }
    }
}

/// Botón redondo con borde fino
struct RoundIcon: View {
    let system: String
    var size: CGFloat = 46
    var tint: Color = T.t1
    var fill: Color = T.card
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: system)
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundColor(tint)
                .frame(width: size, height: size)
                .background(Circle().fill(fill))
                .overlay(Circle().stroke(T.stroke, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

struct SectionTitle: View {
    let title: String
    var action: String? = nil
    var onAction: (() -> Void)? = nil
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(.dm(22, .bold)).foregroundColor(T.t1)
            Spacer()
            if let a = action, let f = onAction {
                Button(a, action: f).font(.dm(14, .medium)).foregroundColor(T.pl)
            }
        }
        .padding(.horizontal, 18)
        .padding(.top, 26)
        .padding(.bottom, 10)
    }
}

extension View {
    func cardBg(_ r: CGFloat = 16) -> some View {
        background(RoundedRectangle(cornerRadius: r, style: .continuous).fill(T.card))
    }
}

func fmtDur(_ secs: Double) -> String {
    guard secs.isFinite, secs > 0 else { return "" }
    let s = Int(secs.rounded())
    return String(format: "%d:%02d", s / 60, s % 60)
}

func fmtLong(_ secs: Double) -> String {
    let m = Int(secs / 60)
    if m >= 60 { return "\(m / 60) h \(m % 60) min" }
    return "\(m) min"
}

func songs(_ n: Int) -> String { n == 1 ? "1 canción" : "\(n) canciones" }
