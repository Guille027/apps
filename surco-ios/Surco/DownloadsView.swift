import SwiftUI

/// Descargar de YouTube: pegar un enlace (vídeo o lista) o buscar por nombre.
struct DownloadsView: View {
    @EnvironmentObject var app: AppModel
    @EnvironmentObject var ui: UiState
    @ObservedObject var dl = Downloader.shared
    let prefill: String?
    @AppStorage("dl_audio") var audio = true
    @AppStorage("dl_list") var list = ""
    @State private var text = ""
    @State private var results: [YtFind.Video] = []
    @State private var searching = false
    @State private var msg: String?
    @FocusState private var focus: Bool

    var body: some View {
        ZStack {
            GlowBg()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    BackBar(title: "Descargar")
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            TextField("", text: $text, prompt: Text("Enlace de YouTube o nombre de la canción").foregroundColor(T.t3))
                                .font(.dm(15.5)).foregroundColor(T.t1).focused($focus).submitLabel(.go)
                                .autocorrectionDisabled().textInputAutocapitalization(.never)
                                .onSubmit { go() }
                            if text.isEmpty {
                                Button { if let s = UIPasteboard.general.string { text = s; go() } } label: { Pill(text: "Pegar", fill: T.card, fg: T.t1) }.buttonStyle(.plain)
                            } else {
                                Button { text = ""; results = [] } label: { Image(systemName: "xmark.circle.fill").foregroundColor(T.t3) }.buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 16).frame(height: 52)
                        .background(Capsule().fill(Color.white.opacity(0.09)))
                        HStack(spacing: 10) {
                            Picker("", selection: $audio) {
                                Text("Audio").tag(true); Text("Vídeo").tag(false)
                            }.pickerStyle(.segmented).frame(width: 160)
                            Menu {
                                Button("Sin lista") { list = "" }
                                Button("Nueva lista…") {
                                    ui.prompt("Nueva lista", placeholder: "Nombre") { n in if !n.isEmpty { list = Library.shared.createList(n); app.reload() } }
                                }
                                ForEach((app.snap.lists + app.snap.albums).sorted { $0.name < $1.name }) { c in
                                    Button((c.album ? "Álbum · " : "") + c.name) { list = c.key }
                                }
                            } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: "music.note.list")
                                    Text(list.isEmpty ? "Sin lista" : list).lineLimit(1)
                                    Image(systemName: "chevron.down").font(.system(size: 11))
                                }
                                .font(.dm(14, .semibold)).foregroundColor(T.t1)
                                .padding(.horizontal, 14).frame(height: 34)
                                .background(Capsule().fill(T.card))
                            }
                        }
                        Button(action: go) {
                            Text(YtFind.videoId(from: text) != nil || YtFind.playlistId(from: text) != nil ? "Descargar" : "Buscar en YouTube")
                                .font(.dm(15, .bold)).foregroundColor(T.bg).frame(maxWidth: .infinity).frame(height: 48)
                                .background(Capsule().fill(T.mint))
                        }.buttonStyle(.plain).disabled(text.trimmingCharacters(in: .whitespaces).isEmpty)
                        Text("Truco: en YouTube o Spotify, Compartir → Copiar enlace, y aquí dale a Pegar. Toca un resultado para oírlo ya.").font(.dm(12)).foregroundColor(T.t3)
                    }
                    .padding(.horizontal, 18).padding(.top, 6)

                    if searching { ProgressView().tint(T.pl).padding(24).frame(maxWidth: .infinity) }
                    if let m = msg { Text(m).font(.dm(14)).foregroundColor(T.t2).padding(.horizontal, 20).padding(.top, 14) }
                    if !results.isEmpty {
                        SectionTitle(title: "Resultados")
                        ForEach(results) { v in
                            HStack(spacing: 12) {
                                AsyncCover(key: v.thumb) { RoundedRectangle(cornerRadius: 6).fill(T.card) }
                                    .frame(width: 96, height: 54).clipShape(RoundedRectangle(cornerRadius: 6))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(v.title).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(2)
                                    Text(v.channel + (v.length.isEmpty ? "" : " · " + v.length)).font(.dm(12)).foregroundColor(T.t2).lineLimit(1)
                                }
                                Spacer(minLength: 4)
                                Button {
                                    if app.nube {
                                        Library.shared.addCloud(title: v.title, cover: v.thumb, videoId: v.id, list: list.isEmpty ? nil : list)
                                        app.reload(); app.toast("Guardada sin descargar")
                                    } else { add(v.id, v.title) }
                                } label: {
                                    Image(systemName: app.nube ? "plus" : "arrow.down").font(.system(size: 15, weight: .bold)).foregroundColor(T.bg)
                                        .frame(width: 38, height: 38).background(Circle().fill(T.mint))
                                }.buttonStyle(.plain)
                            }
                            .padding(.horizontal, 18).padding(.vertical, 6)
                            .contentShape(Rectangle())
                            .onTapGesture {
                                // suena ya; en modo descargar se va bajando mientras suena
                                let q = Player.QItem(id: "tmp:" + v.id, path: "", title: v.title, sub: v.channel, isAudio: true,
                                                     vid: v.id, cover: v.thumb, dlList: list.isEmpty ? nil : list)
                                app.playStreams([q], start: 0, label: "YouTube")
                            }
                        }
                    }
                    if !dl.jobs.isEmpty {
                        SectionTitle(title: "Descargas", action: dl.jobs.contains { $0.done || $0.failed } ? "Limpiar" : nil) { dl.clearFinished() }
                        ForEach(dl.jobs) { j in JobRow(j: j) }
                    }
                }
                .padding(.bottom, 170)
            }
        }
        .onAppear {
            if let p = prefill, text.isEmpty { text = p; go() }
            else if text.isEmpty, UIPasteboard.general.hasURLs || UIPasteboard.general.hasStrings {
                // si hay un enlace de YouTube copiado, se rellena solo
                if let s = UIPasteboard.general.string, YtFind.videoId(from: s) != nil, s.contains("you") { text = s }
            }
            if !app.snap.byKey.keys.contains(list) && !list.isEmpty && !Library.shared.listNames().contains(list) { list = "" }
        }
    }

    func add(_ id: String, _ title: String) {
        _ = dl.add(videoId: id, title: title, list: list.isEmpty ? nil : list, audio: audio)
        app.toast("Descargando «\(title)»")
    }

    func go() {
        let s = text.trimmingCharacters(in: .whitespaces)
        guard !s.isEmpty else { return }
        focus = false; msg = nil
        if s.contains("spotify.com") || s.hasPrefix("spotify:") {
            ui.push(.spotify(s)); text = ""; return
        }
        if let pl = YtFind.playlistId(from: s), s.contains("list=") {
            searching = true
            Task {
                let (name, vids) = await YtFind.playlist(pl)
                searching = false
                if vids.isEmpty { msg = "No pude leer esa lista de reproducción."; return }
                var target = list.isEmpty ? nil : list
                if target == nil && !name.isEmpty { target = Library.shared.createList(name); app.reload() }
                for v in vids { _ = dl.add(videoId: v.id, title: v.title, list: target, audio: audio) }
                msg = "\(songs(vids.count)) en cola" + (target.map { " en «\($0)»" } ?? "")
                text = ""
            }
            return
        }
        if let id = YtFind.videoId(from: s), s.contains("you") || s.count == 11 {
            add(id, "")
            text = ""
            return
        }
        searching = true
        Task {
            results = await YtFind.webSearch(s)
            searching = false
            if results.isEmpty { msg = "Sin resultados (¿hay internet?)." }
        }
    }
}

struct JobRow: View {
    @ObservedObject var j: Downloader.Job
    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                Circle().stroke(Color.white.opacity(0.1), lineWidth: 3)
                Circle().trim(from: 0, to: j.done ? 1 : j.progress).stroke(j.failed ? T.pink : T.p, style: StrokeStyle(lineWidth: 3, lineCap: .round)).rotationEffect(.degrees(-90))
                Image(systemName: j.done ? "checkmark" : j.failed ? "exclamationmark" : (j.audio ? "music.note" : "play.rectangle"))
                    .font(.system(size: 13, weight: .bold)).foregroundColor(j.failed ? T.pink : T.pl)
            }.frame(width: 38, height: 38)
            VStack(alignment: .leading, spacing: 2) {
                Text(j.title.isEmpty ? "Vídeo de YouTube" : j.title).font(.dm(14.5, .semibold)).foregroundColor(T.t1).lineLimit(1)
                Text(j.status + (j.status == "Descargando" ? " · \(Int(j.progress * 100)) %" : "") + (j.list.map { " · \($0)" } ?? ""))
                    .font(.dm(12)).foregroundColor(j.failed ? T.pink : T.t2).lineLimit(1)
            }
            Spacer()
            if j.failed {
                Button { Downloader.shared.retry(j) } label: { Image(systemName: "arrow.clockwise").foregroundColor(T.pl).frame(width: 36, height: 36) }.buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 6)
    }
}
