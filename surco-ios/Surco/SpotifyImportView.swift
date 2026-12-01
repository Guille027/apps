import SwiftUI

/// Importar una playlist o un álbum de Spotify (sin cuenta ni Premium): se lee la página pública
/// del enlace y cada canción se busca en YouTube. También vale pegar una lista «Artista - Canción».
enum SpotifyImport {
    struct Song: Identifiable, Hashable { let id = UUID(); let title: String; let artist: String; let secs: Double }
    struct Result { var name: String; var cover: String?; var songs: [Song]; var capped: Bool }

    static func parse(_ link: String) -> (String, String)? {
        let re = try! NSRegularExpression(pattern: "(playlist|album|track)[/:]([A-Za-z0-9]{10,})")
        let ns = link as NSString
        guard let m = re.firstMatch(in: link, range: NSRange(location: 0, length: ns.length)) else { return nil }
        return (ns.substring(with: m.range(at: 1)), ns.substring(with: m.range(at: 2)))
    }

    static func fetch(_ link: String) async throws -> Result {
        guard let p = parse(link) else { throw URLError(.badURL) }
        let type = p.0, id = p.1
        var req = URLRequest(url: URL(string: "https://open.spotify.com/embed/\(type)/\(id)")!, timeoutInterval: 15)
        req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", forHTTPHeaderField: "User-Agent")
        req.setValue("es-ES,es", forHTTPHeaderField: "Accept-Language")
        let (d, _) = try await URLSession.shared.data(for: req)
        let html = String(decoding: d, as: UTF8.self)
        guard let r1 = html.range(of: "<script id=\"__NEXT_DATA__\" type=\"application/json\">"),
              let r2 = html.range(of: "</script>", range: r1.upperBound..<html.endIndex),
              let o = try JSONSerialization.jsonObject(with: Data(html[r1.upperBound..<r2.lowerBound].utf8)) as? [String: Any],
              let ent = (((o["props"] as? [String: Any])?["pageProps"] as? [String: Any])?["state"] as? [String: Any])
                .flatMap({ ($0["data"] as? [String: Any])?["entity"] as? [String: Any] }) else { throw URLError(.cannotParseResponse) }
        let name = (ent["name"] as? String) ?? (ent["title"] as? String) ?? "Spotify"
        var cover: String?
        if let ca = ent["coverArt"] as? [String: Any], let srcs = ca["sources"] as? [[String: Any]] {
            cover = srcs.max(by: { (($0["width"] as? NSNumber)?.intValue ?? 0) < (($1["width"] as? NSNumber)?.intValue ?? 0) })?["url"] as? String
        }
        if cover == nil, let vi = ent["visualIdentity"] as? [String: Any], let imgs = vi["image"] as? [[String: Any]] {
            cover = imgs.last?["url"] as? String
        }
        func artists(_ s: String) -> String {
            s.replacingOccurrences(of: "\u{00a0}", with: " ").components(separatedBy: ",").first?.trimmingCharacters(in: .whitespaces) ?? s
        }
        var songs: [Song] = []
        if type == "track" {
            let a = ((ent["artists"] as? [[String: Any]])?.first?["name"] as? String) ?? artists((ent["subtitle"] as? String) ?? "")
            songs.append(Song(title: name, artist: a, secs: ((ent["duration"] as? NSNumber)?.doubleValue ?? 0) / 1000))
        } else {
            for t in (ent["trackList"] as? [[String: Any]]) ?? [] {
                guard let title = t["title"] as? String else { continue }
                songs.append(Song(title: title, artist: artists((t["subtitle"] as? String) ?? ""), secs: ((t["duration"] as? NSNumber)?.doubleValue ?? 0) / 1000))
            }
        }
        if songs.isEmpty { throw URLError(.zeroByteResource) }
        return Result(name: name, cover: cover, songs: songs, capped: type == "playlist" && songs.count >= 100)
    }

    /// Texto pegado: una canción por línea, «Artista - Canción» (también vale «Canción, Artista» de algunas webs)
    static func fromText(_ t: String) -> [Song] {
        t.components(separatedBy: .newlines).compactMap { line in
            var l = line.trimmingCharacters(in: .whitespaces)
            l = l.replacingOccurrences(of: "^\\d+[.)]\\s*", with: "", options: .regularExpression)
            if l.count < 2 || l.hasPrefix("http") { return nil }
            for sep in [" - ", " – ", " — ", " by ", " de "] {
                if let r = l.range(of: sep) {
                    let a = String(l[..<r.lowerBound]).trimmingCharacters(in: .whitespaces)
                    let b = String(l[r.upperBound...]).trimmingCharacters(in: .whitespaces)
                    return sep == " by " || sep == " de " ? Song(title: a, artist: b, secs: 0) : Song(title: b, artist: a, secs: 0)
                }
            }
            return Song(title: l, artist: "", secs: 0)
        }
    }
}

struct SpotifyImportView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    let initial: String
    @State private var text = ""
    @State private var res: SpotifyImport.Result?
    @State private var loading = false
    @State private var msg: String?
    @State private var listName = ""

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    BackBar(title: "Importar de Spotify")
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Pega el enlace de una playlist o un álbum (Compartir → Copiar enlace). No hace falta cuenta ni Premium. También puedes pegar una lista de canciones, una por línea: «Artista - Canción».")
                            .font(.dm(13.5)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
                        TextEditor(text: $text)
                            .font(.dm(15)).foregroundColor(T.t1)
                            .scrollContentBackground(.hidden)
                            .frame(height: 90).padding(10)
                            .background(RoundedRectangle(cornerRadius: 14).fill(Color.white.opacity(0.09)))
                        HStack {
                            Button { if let s = UIPasteboard.general.string { text = s; go() } } label: { Pill(text: "Pegar", fill: T.card, fg: T.t1) }.buttonStyle(.plain)
                            Spacer()
                            Button(action: go) { Pill(text: "Leer canciones") }.buttonStyle(.plain).disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                    .padding(.horizontal, 18)

                    if loading { ProgressView().tint(T.pl).padding(30).frame(maxWidth: .infinity) }
                    if let m = msg { Text(m).font(.dm(14)).foregroundColor(T.t2).padding(20) }
                    if let r = res { result(r) }
                }
                .padding(.bottom, 170)
            }
        }
        .onAppear { if text.isEmpty && !initial.isEmpty { text = initial; go() } }
    }

    @ViewBuilder func result(_ r: SpotifyImport.Result) -> some View {
        HStack(spacing: 14) {
            AsyncCover(key: r.cover) { LetterTile(key: r.name, name: r.name) }
                .frame(width: 84, height: 84).clipShape(RoundedRectangle(cornerRadius: 10))
            VStack(alignment: .leading, spacing: 4) {
                TextField("Nombre de la lista", text: $listName).font(.dm(19, .bold)).foregroundColor(T.t1)
                Text(songs(r.songs.count)).font(.dm(13)).foregroundColor(T.t2)
            }
        }
        .padding(.horizontal, 18).padding(.top, 22)
        if r.capped {
            Text("Spotify solo enseña las 100 primeras sin iniciar sesión. Para el resto, pega la lista en texto (por ejemplo, la que exporta tu app Exportador).")
                .font(.dm(12.5)).foregroundColor(T.warmText).padding(.horizontal, 18).padding(.top, 8)
        }
        Button(action: save) {
            HStack(spacing: 8) {
                Image(systemName: app.nube ? "plus.circle.fill" : "arrow.down.circle.fill")
                Text(app.nube ? "Crear la lista (sin descargar)" : "Crear la lista y descargarla").font(.dm(15, .bold))
            }
            .foregroundColor(T.bg).frame(maxWidth: .infinity).frame(height: 50)
            .background(Capsule().fill(T.mint))
        }
        .buttonStyle(.plain).padding(.horizontal, 18).padding(.top, 14)
        Button { play(0) } label: { Label("Escuchar ya", systemImage: "play.fill").font(.dm(14, .semibold)).foregroundColor(T.pl) }
            .padding(.horizontal, 20).padding(.top, 10)
        ForEach(Array(r.songs.enumerated()), id: \.element.id) { i, s in
            Button { play(i) } label: {
                HStack(spacing: 12) {
                    Text("\(i + 1)").font(.dm(13.5)).foregroundColor(T.t2).frame(width: 28)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.title).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                        Text(s.artist).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                    }
                    Spacer()
                    if s.secs > 0 { Text(fmtDur(s.secs)).font(.dm(12.5)).foregroundColor(T.t3) }
                }
                .padding(.horizontal, 16).padding(.vertical, 7).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }

    func go() {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return }
        msg = nil; res = nil
        if SpotifyImport.parse(s) != nil && !s.contains("\n") {
            loading = true
            Task {
                do { let r = try await SpotifyImport.fetch(s); res = r; listName = r.name }
                catch { msg = "No pude leer ese enlace. Comprueba que la playlist es pública." }
                loading = false
            }
        } else {
            let songs = SpotifyImport.fromText(s)
            if songs.isEmpty { msg = "No encontré canciones en el texto."; return }
            res = SpotifyImport.Result(name: "Importada", cover: nil, songs: songs, capped: false)
            listName = "Importada"
        }
    }

    func play(_ i: Int) {
        guard let r = res else { return }
        let items = r.songs.map { app.streamItem(title: $0.title, artist: $0.artist, cover: r.cover, list: nil) }
        app.playStreams(items, start: i, label: r.name)
    }

    func save() {
        guard let r = res else { return }
        let name = listName.trimmingCharacters(in: .whitespaces).isEmpty ? r.name : listName
        let list = Library.shared.createList(name)
        if let c = r.cover {
            Task { if let img = await ImageCache.shared.load(c) { Library.shared.setCover(list, image: img); app.reload() } }
        }
        var ids: [String] = []
        for s in r.songs {
            let full = s.artist.isEmpty ? s.title : "\(s.artist) - \(s.title)"
            ids.append(CloudSong.makeId(videoId: nil, title: full))
            ids.append("Listas/\(list)/" + Library.clean(full) + ".m4a")
        }
        Library.shared.saveOrder(list, ids: ids)
        app.saveSongs(r.songs.map { (title: $0.title, artist: $0.artist, cover: nil, secs: $0.secs) }, list: list)
        app.toast(app.nube ? "Lista «\(list)» creada" : "Descargando \(songs(r.songs.count)) en «\(list)»")
        ui.push(app.nube ? .coll(list) : .downloads(nil))
    }
}
