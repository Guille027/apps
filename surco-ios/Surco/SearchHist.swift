import SwiftUI

/// Historial del buscador (como Spotify): lo que buscaste y las canciones que pusiste desde ahí.
struct HistEntry: Codable, Hashable, Identifiable {
    var k: String          // "q" búsqueda · "s" canción
    var t: String          // texto buscado o título de la canción
    var a: String = ""     // artista
    var full: String? = nil
    var v: String? = nil   // vídeo de YouTube
    var c: String? = nil   // carátula
    var id: String { k == "s" ? "s|" + Explore.norm(a) + "|" + Explore.norm(t) : "q|" + Explore.norm(t) }
}

enum SearchHist {
    static let key = "surco_busquedas"
    static var lastQuery: String?

    static func all() -> [HistEntry] {
        guard let d = UserDefaults.standard.data(forKey: key), let l = try? JSONDecoder().decode([HistEntry].self, from: d) else { return [] }
        return l
    }
    static func save(_ l: [HistEntry]) {
        if let d = try? JSONEncoder().encode(Array(l.prefix(30))) { UserDefaults.standard.set(d, forKey: key) }
    }
    static func put(_ e: HistEntry) { save([e] + all().filter { $0.id != e.id }) }
    static func remove(_ e: HistEntry) { save(all().filter { $0.id != e.id }) }
    static func clear() { UserDefaults.standard.removeObject(forKey: key) }

    static func query(_ q: String?) {
        guard let q = q?.trimmingCharacters(in: .whitespaces), q.count >= 2 else { return }
        put(HistEntry(k: "q", t: q))
    }
    static func song(_ it: Player.QItem) {
        let artist = Engine.titleArtist(it.title) ?? it.sub
        put(HistEntry(k: "s", t: Engine.song(it.title), a: artist, full: it.title, v: it.vid, c: it.cover))
    }
    @MainActor static func item(_ e: HistEntry) -> Player.QItem {
        if let v = e.v {
            return Player.QItem(id: "tmp:" + v, path: "", title: e.full ?? (e.a.isEmpty ? e.t : "\(e.a) - \(e.t)"), sub: e.a, isAudio: true, vid: v, cover: e.c, dlList: nil)
        }
        return AppModel.shared.streamItem(title: e.t, artist: e.a, cover: e.c, list: nil)
    }
}

struct SearchHistView: View {
    @EnvironmentObject var app: AppModel
    @State private var list: [HistEntry] = SearchHist.all()
    var onQuery: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if list.isEmpty {
                Text("Busca artistas, canciones o álbumes.").font(.dm(14)).foregroundColor(T.t2).padding(20)
            } else {
                HStack {
                    Text("Búsquedas recientes").font(.dm(18, .bold)).foregroundColor(T.t1)
                    Spacer()
                    Button("Borrar todo") { SearchHist.clear(); list = [] }.font(.dm(13, .semibold)).foregroundColor(T.t2).buttonStyle(.plain)
                }.padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 6)
                ForEach(list) { e in
                    HStack(spacing: 12) {
                        if e.k == "s" {
                            AsyncCover(key: e.c ?? "") { RoundedRectangle(cornerRadius: 6).fill(T.card) }
                                .frame(width: 50, height: 50).clipShape(RoundedRectangle(cornerRadius: 6))
                        } else {
                            Image(systemName: "clock.arrow.circlepath").font(.system(size: 19)).foregroundColor(T.t2)
                                .frame(width: 50, height: 50).background(Circle().fill(T.card))
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(e.t).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1)
                            Text(e.k == "s" ? "Canción · " + e.a : "Búsqueda").font(.dm(12.5)).foregroundColor(T.t2).lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        Button { SearchHist.remove(e); list = SearchHist.all() } label: {
                            Image(systemName: "xmark").font(.system(size: 14)).foregroundColor(T.t3).frame(width: 40, height: 44)
                        }.buttonStyle(.plain)
                    }
                    .padding(.leading, 16).padding(.trailing, 6).padding(.vertical, 5)
                    .contentShape(Rectangle())
                    .onTapGesture {
                        if e.k == "s" { app.playRadio(SearchHist.item(e)); list = SearchHist.all() } else { onQuery(e.t) }
                    }
                }
            }
        }
        .onAppear { list = SearchHist.all() }
    }
}
