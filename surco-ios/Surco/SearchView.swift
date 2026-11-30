import SwiftUI

/// Buscador de tu biblioteca
struct SearchView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @State private var q = ""
    @FocusState private var focus: Bool

    var body: some View {
        let n = Engine.norm(q.trimmingCharacters(in: .whitespaces))
        let tracks = n.count < 1 ? [] : Array(app.snap.all.filter { Engine.norm($0.item.title).contains(n) || Engine.norm($0.artist).contains(n) }.prefix(60))
        let colls = n.count < 1 ? [] : (app.snap.lists + app.snap.albums).filter { Engine.norm($0.name).contains(n) }
        let arts = n.count < 1 ? [] : Array(app.snap.artists.filter { Engine.norm($0.name).contains(n) }.prefix(12))
        ZStack {
            GlowBg()
            VStack(spacing: 0) {
                HStack(spacing: 4) {
                    BackBar().frame(width: 50)
                    HStack {
                        Image(systemName: "magnifyingglass").foregroundColor(T.t2)
                        TextField("", text: $q, prompt: Text("Canciones, artistas o listas").foregroundColor(T.t3))
                            .font(.dm(16)).foregroundColor(T.t1).focused($focus).autocorrectionDisabled()
                        if !q.isEmpty { Button { q = "" } label: { Image(systemName: "xmark.circle.fill").foregroundColor(T.t3) }.buttonStyle(.plain) }
                    }
                    .padding(.horizontal, 14).frame(height: 46)
                    .background(Capsule().fill(Color.white.opacity(0.09)))
                }
                .padding(.trailing, 16).padding(.top, 4)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if !arts.isEmpty {
                            SectionTitle(title: "Artistas")
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 14) {
                                    ForEach(arts) { a in
                                        Button { ui.push(.coll(a.key)) } label: {
                                            VStack(spacing: 4) {
                                                LetterTile(key: a.name, name: a.name, radius: 40).frame(width: 80, height: 80)
                                                Text(a.name).font(.dm(13, .semibold)).foregroundColor(T.t1).lineLimit(1)
                                            }.frame(width: 88)
                                        }.buttonStyle(.plain)
                                    }
                                }.padding(.horizontal, 18)
                            }
                        }
                        if !colls.isEmpty {
                            SectionTitle(title: "Listas y álbumes")
                            ForEach(colls) { c in
                                Button { ui.push(.coll(c.key)) } label: {
                                    HStack(spacing: 14) {
                                        CollCover(c: c, radius: 8).frame(width: 52, height: 52)
                                        VStack(alignment: .leading) {
                                            Text(c.name).font(.dm(15.5, .semibold)).foregroundColor(T.t1)
                                            Text((c.album ? "Álbum" : "Lista") + " · " + songs(c.tracks.count)).font(.dm(12.5)).foregroundColor(T.t2)
                                        }
                                        Spacer()
                                    }.padding(.horizontal, 18).padding(.vertical, 5)
                                }.buttonStyle(.plain)
                            }
                        }
                        if !tracks.isEmpty {
                            SectionTitle(title: "Canciones")
                            ForEach(Array(tracks.enumerated()), id: \.element.id) { i, t in
                                TrackRow(t: t, onTap: { app.play(tracks, start: i, label: "Búsqueda", source: nil) }, onMore: { trackMenu(t, from: nil) })
                            }
                        }
                        if n.count >= 2 && tracks.isEmpty && colls.isEmpty && arts.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("No tienes nada con «\(q)».").font(.dm(14)).foregroundColor(T.t2)
                                Button { ui.push(.downloads(q)) } label: { Pill(text: "Buscarla en YouTube") }.buttonStyle(.plain)
                            }.padding(20)
                        }
                    }
                    .padding(.bottom, 170)
                }
            }
        }
        .onAppear { focus = true }
    }
}
