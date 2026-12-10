import SwiftUI
import AVKit

struct PlayerView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @Environment(\.dismiss) var dismiss
    @ObservedObject var p = Player.shared
    @State private var scrub: Double?
    @State private var showQueue = false
    @State private var addTo: [Track] = []
    @State private var showLists = false
    @State private var dragY: CGFloat = 0
    @State private var showSave = false
    @State private var saved: Set<String> = []
    @State private var feats: [String: [String]] = [:]
    @State private var pickArtist: [String] = []
    @State private var showLyrics = false

    /// Canción y artistas: del título («Artista - Canción (feat. X)») y, si hay, de Deezer (sin productores)
    func credits(_ q: Player.QItem) -> (song: String, artists: [String]) {
        var full = q.title
        if Engine.titleArtist(full) == nil, let qq = q.query, let bar = qq.firstIndex(of: "|"), bar != qq.startIndex {
            full = String(qq[..<bar]) + " - " + String(qq[qq.index(after: bar)...])
        }
        var c = Explore.credits(full)
        for n in feats[q.id] ?? [] where !c.artists.contains(where: { Explore.norm($0) == Explore.norm(n) }) { c.artists.append(n) }
        return c
    }

    func loadFeats(_ q: Player.QItem) async {
        let c = credits(q)
        guard let main = c.artists.first, feats[q.id] == nil else { return }
        if let got = await Explore.contributors(artist: main, title: c.song) { feats[q.id] = got }
    }

    func goArtist(_ names: [String]) {
        guard !names.isEmpty else { return }
        if names.count == 1 { open(names[0]) } else { pickArtist = names }
    }

    func open(_ name: String) {
        dismiss()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { ui.push(.artist(ArtistRef(id: 0, name: name, pic: nil))) }
    }

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0x0F2427), Color(hex: 0x1F4A48), Color(hex: 0x11292B)], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            if let q = p.current {
                VStack(spacing: 0) {
                    HStack {
                        Button { dismiss() } label: { Image(systemName: "chevron.down").font(.system(size: 20, weight: .semibold)).foregroundColor(T.t1).frame(width: 44, height: 44) }.buttonStyle(.plain)
                        Spacer()
                        VStack(spacing: 2) {
                            Text("REPRODUCIENDO DE").font(.dm(11.5, .medium)).kerning(1.5).foregroundColor(T.t2)
                            Text(p.fromLabel.isEmpty ? "Tu música" : p.fromLabel).font(.dm(16, .bold)).foregroundColor(T.t1).lineLimit(1)
                        }
                        Spacer()
                        Button { showQueue = true } label: { Image(systemName: "list.bullet").font(.system(size: 20, weight: .semibold)).foregroundColor(T.t1).frame(width: 44, height: 44) }.buttonStyle(.plain)
                    }
                    .padding(.horizontal, 10)

                    Spacer(minLength: 10)
                    if q.isAudio {
                        Turntable(playing: p.isPlaying, artKey: app.artKey(forTrackId: q.id) ?? q.cover ?? q.vid.map { "https://i.ytimg.com/vi/\($0)/hqdefault.jpg" }, path: q.path)
                            .frame(maxWidth: .infinity).frame(height: 360)
                    } else {
                        VideoPlayer(player: p.av).frame(height: 240).clipShape(RoundedRectangle(cornerRadius: 14)).padding(.horizontal, 16)
                    }
                    Spacer(minLength: 10)

                    HStack(alignment: .center, spacing: 6) {
                        let cr = credits(q)
                        VStack(alignment: .leading, spacing: 6) {
                            Text(cr.song).font(.dm(28, .bold)).foregroundColor(T.t1).lineLimit(2)
                            HStack(spacing: 6) {
                                // los artistas (con invitados); tocar = ir a su perfil
                                Button { goArtist(cr.artists) } label: {
                                    Text(cr.artists.isEmpty ? q.sub : cr.artists.joined(separator: ", ")).lineLimit(1)
                                }.buttonStyle(.plain)
                                if p.queue.count > 1 { Text("·"); Text("\(p.pos + 1) de \(p.order.count)") }
                            }
                            .font(.dm(16)).foregroundColor(T.t2)
                        }
                        .task(id: q.id) { await loadFeats(q) }
                        Spacer(minLength: 4)
                        if app.snap.byId[q.id] == nil && q.isStream {
                            // suena desde internet y no está guardada: guardarla desde aquí
                            Button { showSave = true } label: {
                                HStack(spacing: 5) {
                                    Image(systemName: saved.contains(q.id) ? "checkmark" : "plus").font(.system(size: 14, weight: .bold))
                                    Text(saved.contains(q.id) ? "Guardada" : "Guardar").font(.dm(14, .bold))
                                }
                                .foregroundColor(T.bg).padding(.horizontal, 14).padding(.vertical, 9)
                                .background(Capsule().fill(saved.contains(q.id) ? T.pl.opacity(0.6) : T.mint))
                            }.buttonStyle(.plain)
                        }
                        if app.snap.byId[q.id] != nil {
                            Button {
                                if let t = app.snap.byId[q.id] { addTo = [t]; showLists = true }
                            } label: {
                                Image(systemName: "plus.circle").font(.system(size: 24)).foregroundColor(T.t2).frame(width: 42, height: 42)
                            }.buttonStyle(.plain)
                            Button {
                                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                app.toggleFav(q.id)
                            } label: {
                                Image(systemName: app.isFav(q.id) ? "heart.fill" : "heart").font(.system(size: 23))
                                    .foregroundColor(app.isFav(q.id) ? T.pink : T.t2).frame(width: 42, height: 42)
                            }.buttonStyle(.plain)
                        }
                    }
                    .padding(.leading, 26).padding(.trailing, 16)

                    VStack(spacing: 4) {
                        Slider(value: Binding(get: { scrub ?? p.time }, set: { scrub = $0 }), in: 0...max(1, p.duration)) { editing in
                            if !editing, let s = scrub { p.seek(s); scrub = nil }
                        }
                        .tint(T.pl)
                        HStack {
                            Text(fmtDur(scrub ?? p.time).isEmpty ? "0:00" : fmtDur(scrub ?? p.time))
                            Spacer()
                            if p.buffering { Text("Cargando…") } else {
                            Text(p.duration > 0 ? "-" + fmtDur(max(0, p.duration - (scrub ?? p.time))) : "")
                        }
                        }
                        .font(.dm(13)).foregroundColor(T.t2)
                    }
                    .padding(.horizontal, 24).padding(.top, 18)

                    HStack {
                        Button { p.setShuffle(!p.shuffle) } label: {
                            ModeIcon(name: "shuffle", on: p.shuffle)
                        }.buttonStyle(.plain)
                        Spacer()
                        Button { p.prev() } label: { Image(systemName: "backward.end.fill").font(.system(size: 30)).foregroundColor(T.t1).frame(width: 60, height: 60) }.buttonStyle(.plain)
                        Spacer()
                        Button { p.toggle() } label: {
                            Image(systemName: p.isPlaying ? "pause.fill" : "play.fill").font(.system(size: 34)).foregroundColor(T.bg)
                                .frame(width: 92, height: 92).background(Circle().fill(T.pl))
                                .shadow(color: T.p.opacity(0.4), radius: 16, y: 6)
                        }.buttonStyle(.plain)
                        Spacer()
                        Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 30)).foregroundColor(T.t1).frame(width: 60, height: 60) }.buttonStyle(.plain)
                        Spacer()
                        Button { p.cycleRepeat() } label: {
                            ModeIcon(name: p.repeatMode == 2 ? "repeat.1" : "repeat", on: p.repeatMode > 0)
                        }.buttonStyle(.plain)
                    }
                    .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 6)

                    // deslizar hacia arriba (o tocar aquí) = letra
                    Button { withAnimation(.spring(response: 0.42, dampingFraction: 0.86)) { showLyrics = true } } label: {
                        VStack(spacing: 0) {
                            Image(systemName: "chevron.compact.up").font(.system(size: 22, weight: .semibold))
                            Text("Letra").font(.dm(13, .semibold))
                        }
                        .foregroundColor(T.t2).frame(maxWidth: .infinity).padding(.bottom, 8).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
                .offset(y: dragY)
                .gesture(DragGesture().onChanged { v in dragY = max(0, v.translation.height) }
                    .onEnded { v in
                        if v.translation.height > 140 { dismiss() }
                        else if v.translation.height < -70 { withAnimation(.spring(response: 0.42, dampingFraction: 0.86)) { showLyrics = true } }
                        withAnimation { dragY = 0 }
                    })

                if showLyrics {
                    let cr = credits(q)
                    LyricsView(q: q, song: cr.song, artist: cr.artists.first ?? (Engine.titleArtist(q.title) ?? q.sub)) {
                        withAnimation(.spring(response: 0.4, dampingFraction: 0.9)) { showLyrics = false }
                    }
                    .transition(.move(edge: .bottom))
                    .zIndex(2)
                }
            } else {
                VStack { Text("No suena nada").foregroundColor(T.t2); Button("Cerrar") { dismiss() } }
            }
        }
        .confirmationDialog("Ver artista", isPresented: Binding(get: { !pickArtist.isEmpty }, set: { if !$0 { pickArtist = [] } }), titleVisibility: .visible) {
            ForEach(pickArtist, id: \.self) { n in Button(n) { let x = n; pickArtist = []; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { open(x) } } }
        }
        .onAppear {
            if ProcessInfo.processInfo.arguments.contains("-surcoLyrics") || ProcessInfo.processInfo.arguments.contains("-surcoListLyrics") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { withAnimation { showLyrics = true } }
                if ProcessInfo.processInfo.arguments.contains("-surcoSeek") {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 9) { Player.shared.seek(52) }
                }
            }
        }
        .sheet(isPresented: $showQueue) { QueueView().environmentObject(app) }
        .sheet(isPresented: $showLists) { ListsSheet(tracks: addTo).environmentObject(app) }
        .sheet(isPresented: $showSave) {
            if let q = p.current { SaveStreamSheet(q: q) { saved.insert(q.id) }.environmentObject(app) }
        }
        .overlay(alignment: .top) {
            if let t = app.toastText {
                Text(t).font(.dm(14, .medium)).foregroundColor(T.bg)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Capsule().fill(T.mint)).padding(.top, 60)
            }
        }
    }
}

/// Tocadiscos: vinilo girando y brazo que se apoya al reproducir
struct Turntable: View {
    let playing: Bool
    let artKey: String?
    let path: String
    var body: some View {
        GeometryReader { g in
            let s = min(g.size.width - 60, g.size.height)
            ZStack {
                Vinyl(label: T.p, spinning: playing) {
                    AsyncCover(key: artKey) { AsyncCover(key: "embedded:" + path) { Color.clear } }
                }
                .frame(width: s, height: s)
                .shadow(color: .black.opacity(0.5), radius: 20, y: 10)
                // brazo
                ToneArm()
                    .stroke(Color(hex: 0xE6E4F0), style: StrokeStyle(lineWidth: 7, lineCap: .round, lineJoin: .round))
                    .frame(width: s * 0.36, height: s * 0.62)
                    .rotationEffect(.degrees(playing ? 0 : -24), anchor: UnitPoint(x: 0.8, y: 0.05))
                    .animation(.easeInOut(duration: 0.6), value: playing)
                    .offset(x: s * 0.38, y: -s * 0.08)
                Circle().fill(Color(hex: 0x1F4A48)).frame(width: 58, height: 58)
                    .overlay(Circle().fill(T.pl).frame(width: 30, height: 30))
                    .offset(x: s * 0.49, y: -s * 0.39)
            }
            .frame(width: g.size.width, height: g.size.height)
        }
    }
}

struct ToneArm: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.maxX * 0.8, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX * 0.95, y: r.maxY * 0.55))
        p.addLine(to: CGPoint(x: r.maxX * 0.55, y: r.maxY * 0.92))
        p.addLine(to: CGPoint(x: r.maxX * 0.42, y: r.maxY))
        return p
    }
}

struct QueueView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    @ObservedObject var p = Player.shared
    var body: some View {
        NavigationStack {
            List {
                if let c = p.current {
                    Section("Sonando") {
                        Text(Engine.song(c.title)).font(.dm(15, .bold)).foregroundColor(T.pl)
                    }
                }
                Section("A continuación") {
                    ForEach(Array(p.order.enumerated()).filter { $0.offset > p.pos }, id: \.offset) { item in
                        let q = p.queue[item.element]
                        Button { p.jump(toOrder: item.offset) } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(Engine.song(q.title)).font(.dm(15, .semibold)).foregroundColor(T.t1)
                                Text(Engine.titleArtist(q.title) ?? q.sub).font(.dm(12.5)).foregroundColor(T.t2)
                            }
                        }
                        .swipeActions { Button("Quitar", role: .destructive) { p.remove(atOrder: item.offset) } }
                    }
                    .onMove { from, to in
                        if let f = from.first { p.move(fromOrder: f + p.pos + 1, to: to + p.pos + 1) }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(T.bg)
            .navigationTitle("Cola")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } }
                ToolbarItem(placement: .navigationBarLeading) { EditButton() }
            }
        }
        .preferredColorScheme(.dark)
    }
}


/// Aleatorio / bucle: activado = menta, círculo suave detrás y un puntito debajo (como en Spotify)
struct ModeIcon: View {
    let name: String
    let on: Bool
    var body: some View {
        ZStack {
            if on { Circle().fill(T.mint.opacity(0.16)).frame(width: 42, height: 42) }
            Image(systemName: name).font(.system(size: 21, weight: .semibold)).foregroundColor(on ? T.mint : T.t2.opacity(0.75))
            if on { Circle().fill(T.mint).frame(width: 5, height: 5).offset(y: 24) }
        }
        .frame(width: 50, height: 54)
        .animation(.easeOut(duration: 0.15), value: on)
    }
}
