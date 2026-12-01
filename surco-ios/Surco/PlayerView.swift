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
                        VStack(alignment: .leading, spacing: 6) {
                            Text(Engine.song(q.title)).font(.dm(28, .bold)).foregroundColor(T.t1).lineLimit(2)
                            HStack(spacing: 6) {
                                Text(Engine.titleArtist(q.title) ?? q.sub).lineLimit(1)
                                if p.queue.count > 1 { Text("·"); Text("\(p.pos + 1) de \(p.order.count)") }
                            }
                            .font(.dm(16)).foregroundColor(T.t2)
                        }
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
                            Image(systemName: "shuffle").font(.system(size: 22, weight: .semibold)).foregroundColor(p.shuffle ? T.pl : T.t2).frame(width: 50, height: 50)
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
                            Image(systemName: p.repeatMode == 2 ? "repeat.1" : "repeat").font(.system(size: 22, weight: .semibold))
                                .foregroundColor(p.repeatMode > 0 ? T.pl : T.t2).frame(width: 50, height: 50)
                        }.buttonStyle(.plain)
                    }
                    .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 24)
                }
                .offset(y: dragY)
                .gesture(DragGesture().onChanged { v in dragY = max(0, v.translation.height) }
                    .onEnded { v in if v.translation.height > 140 { dismiss() }; withAnimation { dragY = 0 } })
            } else {
                VStack { Text("No suena nada").foregroundColor(T.t2); Button("Cerrar") { dismiss() } }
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
                ZStack {
                    Vinyl(label: T.p, spinning: playing)
                    AsyncCover(key: artKey) { AsyncCover(key: "embedded:" + path) { Color.clear } }
                        .frame(width: s * 0.42, height: s * 0.42).clipShape(Circle())
                        .rotationEffect(.degrees(0))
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
