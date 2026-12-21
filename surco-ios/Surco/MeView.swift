import SwiftUI

struct MeView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("TUS ESTADÍSTICAS").font(.dm(11.5, .bold)).kerning(1.6).foregroundColor(T.warmText).padding(.horizontal, 20).padding(.top, 18)
                    Text("Así escuchas").font(.dm(28, .bold)).foregroundColor(T.t1).padding(.horizontal, 20).padding(.top, 6)
                    ExpiryCard().padding(.horizontal, 18).padding(.top, 14)
                    if let st = app.stats, st.totalPlays > 0 {
                        content(st)
                    } else {
                        EmptyCard(title: "Aún no hay escuchas",
                                  text: "Pon música desde Surco y aquí verás cuánto escuchas, tus rachas, tus canciones y artistas favoritos y a qué horas eres más de música. Si te pasas el historial del Android, aparecerá aquí.",
                                  button: "Ir a la Biblioteca") { ui.tab = 2 }
                            .padding(18)
                    }
                    settings
                    Text("Todo se calcula en tu móvil. Las escuchas cuentan a partir de 30 segundos.")
                        .font(.dm(11.5)).foregroundColor(T.t3).multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 18)
                }
                .padding(.bottom, 170)
            }
        }
    }

    @ViewBuilder func content(_ st: Stats) -> some View {
        // tarjeta principal
        ZStack(alignment: .bottomLeading) {
            LinearGradient(colors: [Color(hex: 0x1F6F69), Color(hex: 0x3E8F86), T.warm], startPoint: .topLeading, endPoint: .bottomTrailing)
            Wave(seed: 42, bars: 40).frame(height: 36).opacity(0.5).frame(maxHeight: .infinity, alignment: .bottom)
            VStack(alignment: .leading, spacing: 4) {
                Text("ESTA SEMANA").font(.dm(11, .bold)).kerning(1.2).foregroundColor(.white.opacity(0.85))
                Text(Stats.hoursText(st.weekMs)).font(.dm(40, .bold)).foregroundColor(.white)
                Text(weekCompare(st)).font(.dm(13.5)).foregroundColor(.white.opacity(0.9))
                Spacer(minLength: 30)
            }.padding(18)
        }
        .frame(height: 170)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .padding(.horizontal, 18).padding(.top, 18)

        // cifras
        HStack(spacing: 10) {
            numCard("\(st.totalPlays)", "escuchas", "play.fill", T.p)
            numCard("\(st.streak)", st.streak == 1 ? "día de racha" : "días de racha", "flame.fill", T.warm)
            numCard(Stats.hoursText(st.totalMs), "en total", "clock.fill", T.violet)
        }
        .padding(.horizontal, 18).padding(.top, 12)

        // semana
        SectionTitle(title: "Tu semana")
        Bars(values: st.week, labels: st.weekLabels).frame(height: 150).padding(.horizontal, 18)

        // horas
        if st.topHour >= 0 {
            SectionTitle(title: "Tus horas")
            VStack(alignment: .leading, spacing: 8) {
                Text("\(st.persona ?? "") · sobre todo a las \(st.topHour):00").font(.dm(14, .semibold)).foregroundColor(T.t1)
                HourStrip(hours: st.hours).frame(height: 54)
                HStack { Text("0 h"); Spacer(); Text("6 h"); Spacer(); Text("12 h"); Spacer(); Text("18 h"); Spacer(); Text("23 h") }
                    .font(.dm(11)).foregroundColor(T.t3)
            }
            .padding(16).cardBg(18).padding(.horizontal, 18)
        }

        if !st.topSongs.isEmpty {
            SectionTitle(title: "Tus canciones top")
            let mx = Double(max(1, st.topSongs.first?.plays ?? 1))
            ForEach(Array(st.topSongs.enumerated()), id: \.element.id) { i, t in
                Button { app.play(st.topSongs, start: i, label: "Tus canciones top", source: nil) } label: {
                    HStack(spacing: 14) {
                        Text("\(i + 1)").font(.dm(16, .bold)).foregroundColor(T.t2).frame(width: 22)
                        TrackThumb(t: t, size: 54)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(t.song).font(.dm(16, .semibold)).foregroundColor(T.t1).lineLimit(1)
                            Text((t.artist ?? Library.shared.label(t.item.list)) + " · \(t.plays) escuchas").font(.dm(13)).foregroundColor(T.t2).lineLimit(1)
                            GeometryReader { g in
                                Capsule().fill(LinearGradient(colors: [T.p, T.warm], startPoint: .leading, endPoint: .trailing))
                                    .frame(width: g.size.width * Double(t.plays) / mx, height: 3)
                            }.frame(height: 3)
                        }
                    }
                    .padding(.horizontal, 18).padding(.vertical, 6)
                }.buttonStyle(.plain)
            }
        }
        if !st.topArtists.isEmpty {
            SectionTitle(title: "Tus artistas top")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 16) {
                    ForEach(st.topArtists) { a in
                        Button { ui.push(.coll(a.key)) } label: {
                            VStack(spacing: 4) {
                                LetterTile(key: a.name, name: a.name, radius: 60).frame(width: 110, height: 110)
                                Text(a.name).font(.dm(14.5, .bold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 6)
                                Text("\(a.plays) escuchas").font(.dm(12.5)).foregroundColor(T.t2)
                            }.frame(width: 116)
                        }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 18)
            }
        }
        if !st.topColls.isEmpty {
            SectionTitle(title: "Lo que más pones")
            ForEach(st.topColls) { c in
                Button { ui.push(.coll(c.key)) } label: {
                    HStack(spacing: 14) {
                        CollCover(c: c, radius: 12).frame(width: 64, height: 64)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(c.name).font(.dm(16, .semibold)).foregroundColor(T.t1)
                            Text((c.album ? "Álbum" : "Lista") + " · \(c.plays) escuchas").font(.dm(13)).foregroundColor(T.t2)
                        }
                        Spacer()
                    }.padding(.horizontal, 18).padding(.vertical, 6)
                }.buttonStyle(.plain)
            }
        }
        let facts = factList(st)
        if !facts.isEmpty {
            SectionTitle(title: "Curiosidades")
            ForEach(facts.indices, id: \.self) { fi in
                let f = facts[fi]
                HStack(alignment: .top, spacing: 14) {
                    Image(systemName: f.0).font(.system(size: 18, weight: .bold)).foregroundColor(f.3)
                        .frame(width: 46, height: 46).background(RoundedRectangle(cornerRadius: 12).fill(f.3.opacity(0.18)))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(f.1).font(.dm(15.5, .bold)).foregroundColor(T.t1)
                        Text(f.2).font(.dm(14)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                .padding(16).cardBg(18).padding(.horizontal, 18).padding(.bottom, 10)
            }
        }
    }

    func weekCompare(_ st: Stats) -> String {
        if st.prevWeekMs <= 0 { return "de música en los últimos 7 días" }
        let d = (st.weekMs - st.prevWeekMs) / st.prevWeekMs * 100
        if abs(d) < 5 { return "Más o menos como la semana pasada" }
        return d > 0 ? "Un \(Int(d.rounded())) % más que la semana pasada" : "Un \(Int((-d).rounded())) % menos que la semana pasada"
    }

    func numCard(_ v: String, _ l: String, _ icon: String, _ c: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: icon).font(.system(size: 14, weight: .bold)).foregroundColor(c)
            Text(v).font(.dm(21, .bold)).foregroundColor(T.t1).lineLimit(1).minimumScaleFactor(0.7)
            Text(l).font(.dm(12)).foregroundColor(T.t2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading).cardBg(16)
    }

    func factList(_ st: Stats) -> [(String, String, String, Color)] {
        var f: [(String, String, String, Color)] = []
        if let a = st.comboA, let b = st.comboB { f.append(("list.bullet", "Tu combo", "Después de «\(a.song)» sueles poner «\(b.song)» (\(st.comboN) veces).", T.p)) }
        if let m = st.mostSkipped { f.append(("forward.end.fill", "La que más te saltas", "«\(m.song)», \(m.st?.skips ?? 0) veces. ¿La sacamos de la lista?", T.pink)) }
        if st.audioShare < 0.999 { f.append(("play.rectangle", "Música y vídeo", "El \(Int((st.audioShare * 100).rounded())) % de lo que escuchas es audio; el resto, vídeos.", T.warm)) }
        if st.bestStreak > 1 { f.append(("flame.fill", "Tu mejor racha", "\(st.bestStreak) días seguidos con música.", T.warm)) }
        if st.discoveries > 0 { f.append(("sparkles", "Descubrimientos", "\(st.discoveries) canciones han sonado por primera vez este mes.", T.pl)) }
        if st.activeDays > 0 { f.append(("clock", "Días con música", "Has puesto música \(st.activeDays) \(st.activeDays == 1 ? "día" : "días") desde que Surco lleva la cuenta.", T.violet)) }
        return f
    }

    var settings: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle(title: "Ajustes")
            RingCard().padding(.horizontal, 18)
            Toggle(isOn: $app.mixWifi) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Nuevas de los Mix solo con WiFi").font(.dm(15, .semibold)).foregroundColor(T.t1)
                    Text("Si está apagado, también se bajan con datos al abrir un Mix.").font(.dm(12.5)).foregroundColor(T.t2)
                }
            }
            .tint(T.p)
            .padding(16).cardBg(16).padding(.horizontal, 18)
            VStack(alignment: .leading, spacing: 10) {
                Text("Cuando guardas canciones nuevas").font(.dm(15, .semibold)).foregroundColor(T.t1)
                Picker("", selection: $app.nube) {
                    Text("Descargarlas").tag(false); Text("Sin descargar").tag(true)
                }.pickerStyle(.segmented)
                Text(app.nube
                     ? "Álbumes, Mix, playlists de Spotify y búsquedas se guardan en tus listas sin ocupar espacio: suenan desde internet (☁︎). Puedes descargar las que quieras desde su menú."
                     : "Se descargan al guardarlas. Si pones una que aún no tienes, suena al momento desde internet y se va bajando mientras la escuchas.")
                    .font(.dm(12.5)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
            }
            .padding(16).cardBg(16).padding(.horizontal, 18)
            QualityCard().padding(.horizontal, 18)
            SpeedCard().padding(.horizontal, 18)
            DataCard().padding(.horizontal, 18)
            Button { ui.showImport = true } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Pasar mi música y mi historial").font(.dm(15, .semibold)).foregroundColor(T.t1)
                        Text("Desde la app Surco del Android o desde Archivos").font(.dm(12.5)).foregroundColor(T.t2)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").foregroundColor(T.t3)
                }
                .padding(16).cardBg(16)
            }.buttonStyle(.plain).padding(.horizontal, 18)
        }
    }
}

struct Bars: View {
    let values: [Double]
    let labels: [String]
    var body: some View {
        let mx = max(values.max() ?? 0, 1)
        HStack(alignment: .bottom, spacing: 10) {
            ForEach(values.indices, id: \.self) { i in
                VStack(spacing: 6) {
                    Text(values[i] > 0 ? Stats.hoursText(values[i]) : "").font(.dm(10)).foregroundColor(T.t3).lineLimit(1).minimumScaleFactor(0.6)
                    GeometryReader { g in
                        VStack {
                            Spacer(minLength: 0)
                            RoundedRectangle(cornerRadius: 6)
                                .fill(i == values.count - 1 ? AnyShapeStyle(LinearGradient(colors: [T.warm, T.p], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(T.p.opacity(values[i] > 0 ? 0.75 : 0.15)))
                                .frame(height: max(6, g.size.height * values[i] / mx))
                        }
                    }
                    Text(labels[i]).font(.dm(12, i == values.count - 1 ? .bold : .regular)).foregroundColor(i == values.count - 1 ? T.t1 : T.t2)
                }
            }
        }
    }
}

struct HourStrip: View {
    let hours: [Int]
    var body: some View {
        let mx = Double(max(hours.max() ?? 1, 1))
        HStack(alignment: .bottom, spacing: 3) {
            ForEach(0..<24, id: \.self) { h in
                RoundedRectangle(cornerRadius: 2)
                    .fill(T.p.opacity(0.25 + 0.75 * Double(hours[h]) / mx))
                    .frame(maxWidth: .infinity)
                    .frame(height: max(4, 54 * Double(hours[h]) / mx))
            }
        }
    }
}


struct QualityCard: View {
    @AppStorage("calidad") var calidad = 0
    @ObservedObject var c = Compressor.shared
    @State private var used: Int64 = 0
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Calidad de las descargas").font(.dm(15, .semibold)).foregroundColor(T.t1)
            Picker("", selection: $calidad) {
                ForEach(Quality.allCases, id: \.rawValue) { q in Text(q.name).tag(q.rawValue) }
            }.pickerStyle(.segmented)
            Text(Quality(rawValue: calidad)?.detail ?? "").font(.dm(12.5)).foregroundColor(T.t2)
            Divider().background(T.stroke)
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tu música ocupa \(ByteCountFormatter.string(fromByteCount: used, countStyle: .file))").font(.dm(14, .semibold)).foregroundColor(T.t1)
                    Text("Pasa lo que ya tienes a esta calidad y arregla las duraciones mal puestas.").font(.dm(12.5)).foregroundColor(T.t2)
                }
                Spacer()
                Button { c.running ? c.stop() : c.start() } label: {
                    Pill(text: c.running ? "Parar" : "Comprimir", fill: c.running ? T.card : T.mint, fg: c.running ? T.t1 : T.bg)
                }.buttonStyle(.plain)
            }
            if c.running && c.total > 0 { ProgressView(value: Double(c.done), total: Double(c.total)).tint(T.p) }
            if !c.status.isEmpty { Text(c.status).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(2) }
        }
        .padding(16).cardBg(16)
        .task(id: c.running) { used = Library.shared.allItems().reduce(0) { $0 + $1.size } }
    }
}


/// Qué método de YouTube contesta y cuánto tarda (para afinar el arranque al escuchar sin descargar).
struct SpeedCard: View {
    @State private var open = false
    @State private var lines: [String] = []
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button { lines = Streamer.diag; withAnimation { open.toggle() } } label: {
                HStack {
                    Text("Velocidad al escuchar").font(.dm(15, .semibold)).foregroundColor(T.t1)
                    Spacer()
                    Image(systemName: open ? "chevron.up" : "chevron.down").foregroundColor(T.t3)
                }
            }.buttonStyle(.plain)
            if open {
                if lines.isEmpty { Text("Pon una canción sin descargar y vuelve aquí.").font(.dm(12.5)).foregroundColor(T.t2) }
                ForEach(Array(lines.reversed().enumerated()), id: \.offset) { l in
                    Text(l.element).font(.system(size: 12.5, design: .monospaced)).foregroundColor(l.element.hasPrefix("✓") ? T.pl : T.t2)
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).cardBg(16)
    }
}


struct RingCard: View {
    @ObservedObject var ring = Ring.shared
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("💍 Anillo").font(.dm(15, .semibold)).foregroundColor(T.t1)
                Spacer()
                Circle().fill(ring.connected ? Color.green : Color.orange).frame(width: 10, height: 10)
            }
            Text(ring.status).font(.dm(13)).foregroundColor(T.t2)
            Text("1 toque: pausa/continuar · 2 toques: siguiente · mantener: cambiar de pantalla")
                .font(.dm(12)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
            if !ring.connected && !ring.seen.isEmpty {
                Text("Cerca: " + ring.seen.prefix(6).joined(separator: ", "))
                    .font(.dm(11.5)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
            }
            Button("Buscar de nuevo") { ring.rescan() }
                .font(.dm(14, .semibold)).foregroundColor(T.p)
        }
        .padding(16).cardBg(16)
    }
}
