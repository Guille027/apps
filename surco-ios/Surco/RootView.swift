import SwiftUI

enum Route: Hashable {
    case coll(String)
    case search
    case albumSearch(String)
    case album(Discover.Rec)
    case folder(String)
    case downloads(String?)
    case like(String)
    case discoverAll
    case spotify(String)
    case online
    case deezer(DeezerSrc)
    case artist(ArtistRef)
    case releases
}

/// Menús y diálogos compartidos
@MainActor
final class UiState: ObservableObject {
    static let shared = UiState()
    @Published var menuTitle = ""
    @Published var menu: [ActionItem] = []
    @Published var showMenu = false
    @Published var promptTitle = ""
    @Published var promptText = ""
    @Published var promptPlaceholder = ""
    @Published var showPrompt = false
    var promptOK: ((String) -> Void)?
    @Published var showPlayer = false
    @Published var showImport = false
    @Published var tab = 0
    @Published var paths: [NavigationPath] = [NavigationPath(), NavigationPath(), NavigationPath(), NavigationPath(), NavigationPath()]

    func actions(_ title: String, _ items: [ActionItem]) { menuTitle = title; menu = items; showMenu = true }
    func prompt(_ title: String, placeholder: String = "", initial: String = "", ok: @escaping (String) -> Void) {
        promptTitle = title; promptPlaceholder = placeholder; promptText = initial; promptOK = ok; showPrompt = true
    }
    func push(_ r: Route) { paths[tab].append(r) }
}

@main
struct SurcoApp: App {
    @StateObject var app = AppModel.shared
    @StateObject var ui = UiState.shared
    @Environment(\.scenePhase) var phase
    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(app)
                .environmentObject(ui)
                .preferredColorScheme(.dark)
                .onAppear {
                    app.reload()
                    Ring.shared.start()
                    Expiry.schedule()
                    // argumentos de prueba (capturas automáticas)
                    let a = ProcessInfo.processInfo.arguments
                    if let i = a.firstIndex(of: "-surcoTab"), i + 1 < a.count, let t = Int(a[i + 1]) { ui.tab = t }
                    if let i = a.firstIndex(of: "-surcoOpen"), i + 1 < a.count {
                        let k = a[i + 1]
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { ui.push(k == "descargas" ? .downloads(nil) : .coll(k)) }
                    }
                    if a.contains("-surcoPlay") {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                            if let c = app.snap.lists.first { app.playColl(c, shuffle: false); ui.showPlayer = true }
                        }
                    }
                    if a.contains("-surcoImport") { ui.showImport = true }
                    if a.contains("-surcoListLyrics"), let i = a.firstIndex(of: "-surcoListLyrics"), i + 1 < a.count {
                        UserDefaults.standard.set(a.contains("-surcoChords"), forKey: "surcoAcordes")
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                            if let c = app.snap.byKey[a[i + 1]] {
                                let k = c.tracks.firstIndex { $0.song.contains("Columbia") } ?? 0
                                app.play([c.tracks[k]], start: 0, label: c.name, source: c.key)
                                ui.showPlayer = true
                            }
                        }
                    }
                    if a.contains("-surcoLyrics") {
                        UserDefaults.standard.set(a.contains("-surcoChords"), forKey: "surcoAcordes")
                        let q = app.streamItem(title: "Columbia", artist: "Quevedo", cover: nil, videoId: nil, list: nil)
                        app.playStreams([q], start: 0, label: "Prueba letra")
                        ui.showPlayer = true
                    }
                    if a.contains("-surcoTestStream") {
                        let q = app.streamItem(title: "Never Gonna Give You Up", artist: "Rick Astley", cover: nil, videoId: "dQw4w9WgXcQ", list: nil)
                        app.playStreams([q], start: 0, label: "Prueba")
                        ui.showPlayer = true
                        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { NSLog("SURCO stream tiempo %.1f sonando %d", Player.shared.time, Player.shared.isPlaying ? 1 : 0) }
                        Task {
                            do { let r = try await SpotifyImport.fetch("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"); NSLog("SURCO spotify %@ %d %@", r.name, r.songs.count, r.songs.first.map { $0.artist + " - " + $0.title } ?? "") }
                            catch { NSLog("SURCO spotify error %@", String(describing: error)) }
                        }
                    }
                    if a.contains("-surcoCompress") {
                        UserDefaults.standard.set(2, forKey: "calidad")
                        Compressor.shared.start()
                        ui.tab = 3
                        DispatchQueue.main.asyncAfter(deadline: .now() + 50) { NSLog("SURCO compresión: %@", Compressor.shared.status) }
                    }
                    if a.contains("-surcoTestDL") {
                        _ = Downloader.shared.add(videoId: "dQw4w9WgXcQ", title: "", list: Library.shared.createList("Prueba"))
                        _ = Downloader.shared.add(query: ("Do I Wanna Know", "Arctic Monkeys"), title: "Arctic Monkeys - Do I Wanna Know", list: "Prueba")
                        _ = Downloader.shared.add(videoId: "bpOSxM0rNPM", title: "", list: "Prueba")
                        _ = Downloader.shared.add(videoId: "kJQP7kiw5Fk", title: "", list: "Prueba")
                        ui.push(.downloads(nil))
                    }
                }
                .onChange(of: phase) { p in if p == .active { app.reload(); Expiry.schedule() } }
        }
    }
}

struct RootView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var player = Player.shared

    var body: some View {
        ZStack(alignment: .bottom) {
            T.bg.ignoresSafeArea()
            ZStack {
                tabStack(0) { HomeView() }.opacity(ui.tab == 0 ? 1 : 0).allowsHitTesting(ui.tab == 0)
                tabStack(1) { SearchTabView() }.opacity(ui.tab == 1 ? 1 : 0).allowsHitTesting(ui.tab == 1)
                tabStack(2) { LibraryView() }.opacity(ui.tab == 2 ? 1 : 0).allowsHitTesting(ui.tab == 2)
                tabStack(3) { MeView() }.opacity(ui.tab == 3 ? 1 : 0).allowsHitTesting(ui.tab == 3)
            }
            VStack(spacing: 0) {
                if player.current != nil {
                    MiniPlayer().onTapGesture { ui.showPlayer = true }
                        .padding(.horizontal, 8).padding(.bottom, 6)
                }
                TabBar()
            }
            if let t = app.toastText {
                Text(t).font(.dm(14, .medium)).foregroundColor(T.bg)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Capsule().fill(T.mint))
                    .padding(.bottom, 150)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: app.toastText)
        .fullScreenCover(isPresented: $ui.showPlayer) { PlayerView().environmentObject(app).environmentObject(ui) }
        .sheet(isPresented: $ui.showImport) { ImportView().environmentObject(app) }
        .confirmationDialog(ui.menuTitle, isPresented: $ui.showMenu, titleVisibility: .visible) {
            // la acción se lanza cuando el menú ya se ha cerrado (si no, iOS ignora
            // el siguiente menú, diálogo o selector de fotos que se abra desde ella)
            ForEach(ui.menu) { m in Button(m.title, role: m.role) { let r = m.run; DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { r() } } }
            Button("Cancelar", role: .cancel) {}
        }
        .alert(ui.promptTitle, isPresented: $ui.showPrompt) {
            TextField(ui.promptPlaceholder, text: $ui.promptText)
            Button("Cancelar", role: .cancel) {}
            Button("Aceptar") { ui.promptOK?(ui.promptText.trimmingCharacters(in: .whitespaces)) }
        }
    }

    func tabStack<V: View>(_ i: Int, @ViewBuilder _ content: () -> V) -> some View {
        NavigationStack(path: $ui.paths[i]) {
            content()
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: Route.self) { r in
                    destination(r).toolbar(.hidden, for: .navigationBar)
                }
        }
    }

    @ViewBuilder func destination(_ r: Route) -> some View {
        switch r {
        case .coll(let k): DetailView(key: k)
        case .search: SearchView()
        case .albumSearch(let q): AlbumSearchView(initial: q)
        case .album(let rec): AlbumDownloadView(rec: rec)
        case .folder(let f): FolderView(name: f)
        case .downloads(let prefill): DownloadsView(prefill: prefill)
        case .like(let q): LikeView(initial: q)
        case .discoverAll: DiscoverAllView()
        case .spotify(let link): SpotifyImportView(initial: link)
        case .online: OnlineSearchView()
        case .deezer(let s): DeezerListView(src: s)
        case .artist(let r): ArtistView(ref: r)
        case .releases: ReleasesView()
        }
    }
}

struct TabBar: View {
    @EnvironmentObject var ui: UiState
    let items: [(String, String)] = [("house.fill", "Inicio"), ("magnifyingglass", "Buscar"), ("books.vertical", "Biblioteca"), ("chart.bar.fill", "Tú")]
    var body: some View {
        HStack {
            ForEach(0..<4, id: \.self) { i in
                Button {
                    if ui.tab == i { ui.paths[i] = NavigationPath() }
                    ui.tab = i
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: items[i].0)
                            .font(.system(size: 19, weight: .semibold))
                            .frame(width: 60, height: 32)
                            .background(Capsule().fill(ui.tab == i ? Color.white.opacity(0.12) : .clear))
                        Text(items[i].1).font(.dm(12, ui.tab == i ? .semibold : .regular))
                    }
                    .foregroundColor(ui.tab == i ? T.t1 : T.t3)
                    .frame(maxWidth: .infinity)
                }.buttonStyle(.plain)
            }
        }
        .padding(.top, 8)
        .padding(.bottom, 2)
        .background(
            Rectangle().fill(T.bg)
                .shadow(color: .black.opacity(0.35), radius: 10, y: -4)
                .ignoresSafeArea(edges: .bottom)
        )
    }
}

struct MiniPlayer: View {
    @EnvironmentObject var app: AppModel
    @ObservedObject var p = Player.shared
    var body: some View {
        if let q = p.current {
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    AsyncCover(key: app.artKey(forTrackId: q.id)) {
                        AsyncCover(key: "embedded:" + q.path) { Vinyl(label: T.p) }
                    }
                    .frame(width: 46, height: 46).clipShape(RoundedRectangle(cornerRadius: 8))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Engine.song(q.title)).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                        Text(Engine.titleArtist(q.title) ?? q.sub).font(.dm(13)).foregroundColor(T.t2).lineLimit(1)
                    }
                    Spacer()
                    Button { p.prev() } label: { Image(systemName: "backward.end.fill").font(.system(size: 18)).foregroundColor(T.t1).frame(width: 36, height: 40) }.buttonStyle(.plain)
                    Button { p.toggle() } label: {
                        Image(systemName: p.isPlaying ? "pause.fill" : "play.fill").font(.system(size: 20)).foregroundColor(T.bg)
                            .frame(width: 46, height: 46).background(Circle().fill(T.pl))
                    }.buttonStyle(.plain)
                    Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 18)).foregroundColor(T.t1).frame(width: 36, height: 40) }.buttonStyle(.plain)
                }
                .padding(.horizontal, 10).padding(.vertical, 8)
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.1))
                        Capsule().fill(T.p).frame(width: p.duration > 0 ? g.size.width * min(1, p.time / p.duration) : 0)
                    }
                }.frame(height: 3).padding(.horizontal, 14).padding(.bottom, 4)
            }
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color(hex: 0x17302F)))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Color.white.opacity(0.06)))
            .contentShape(Rectangle())
        }
    }
}
