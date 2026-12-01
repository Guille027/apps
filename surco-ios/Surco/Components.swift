import SwiftUI

/// Imagen desde la caché (archivo local, internet o carátula incrustada)
struct AsyncCover<Placeholder: View>: View {
    let key: String?
    @ViewBuilder var placeholder: () -> Placeholder
    @State private var img: UIImage?
    @State private var loadedKey: String?
    var body: some View {
        ZStack {
            if let i = img, loadedKey == key {
                Image(uiImage: i).resizable().scaledToFill()
            } else {
                placeholder()
            }
        }
        .task(id: key) {
            guard let k = key else { img = nil; loadedKey = nil; return }
            if let c = ImageCache.shared.cached(k) { img = c; loadedKey = k; return }
            let i = await ImageCache.shared.load(k)
            img = i; loadedKey = k
        }
    }
}

/// Portada de una lista/álbum/Mix/artista
struct CollCover: View {
    @EnvironmentObject var app: AppModel
    let c: Coll
    var radius: CGFloat = 10
    var body: some View {
        Group {
            if c.idx >= 0 {
                MixTile(index: c.idx, radius: radius)
            } else if c.key == Library.ALL {
                ZStack {
                    LinearGradient(colors: [Color(hex: 0x4F3DF0), T.pl], startPoint: .topLeading, endPoint: .bottomTrailing)
                    Image(systemName: "music.note").font(.system(size: 34, weight: .bold)).foregroundColor(.white)
                }.clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            } else if c.key == Library.LOOSE {
                LetterTile(key: c.key, name: "∅", radius: radius)
            } else {
                AsyncCover(key: app.collCover(c)) { LetterTile(key: c.key, name: c.name, radius: radius) }
                    .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            }
        }
    }
}

/// Miniatura de una canción (portada del álbum, de la nueva del Mix o inicial)
struct TrackThumb: View {
    @EnvironmentObject var app: AppModel
    let t: Track
    var ctx: String? = nil
    var size: CGFloat = 46
    var body: some View {
        AsyncCover(key: app.trackArt(t, ctx: ctx)) {
            AsyncCover(key: "embedded:" + t.item.url.path) { LetterTile(key: t.song, name: t.song, radius: 6) }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
    }
}

struct TrackRow: View {
    @EnvironmentObject var app: AppModel
    @ObservedObject var player = Player.shared
    let t: Track
    var number: Int? = nil
    var ctx: String? = nil
    var sub: String? = nil
    var subColor: Color = T.t2
    var trailing: AnyView? = nil
    var selected: Bool? = nil          // en modo selección: marcada o no
    var onTap: () -> Void
    var onMore: () -> Void
    var onLong: (() -> Void)? = nil
    var body: some View {
        let playing = player.current?.id == t.id
        HStack(spacing: 12) {
            if let sel = selected {
                Image(systemName: sel ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22)).foregroundColor(sel ? T.p : T.t3).frame(width: 26)
            } else if let n = number {
                Text("\(n)").font(.dm(13.5, .medium)).foregroundColor(playing ? T.pl : T.t2).frame(width: 24)
            }
            TrackThumb(t: t, ctx: ctx)
            VStack(alignment: .leading, spacing: 3) {
                Text(t.song).font(.dm(15, .semibold)).foregroundColor(playing ? T.pl : T.t1).lineLimit(1)
                HStack(spacing: 4) {
                    if t.item.cloud { Image(systemName: "icloud").font(.system(size: 11, weight: .semibold)).foregroundColor(T.pl) }
                    Text(sub ?? ((t.artist ?? Library.shared.label(t.item.list)) + (t.audio ? "" : " · vídeo")))
                        .font(.dm(12.5)).foregroundColor(subColor).lineLimit(1)
                }
            }
            Spacer(minLength: 4)
            if selected == nil, let tr = trailing { tr }
            if selected == nil && t.item.cloud {
                Button { AppModel.shared.downloadCloud(t.id); AppModel.shared.toast("Descargando «\(t.song)»") } label: {
                    Image(systemName: "arrow.down.circle").font(.system(size: 21)).foregroundColor(T.pl).frame(width: 34, height: 40)
                }.buttonStyle(.plain)
            }
            if t.dur > 0 { Text(fmtDur(t.dur)).font(.dm(12.5)).foregroundColor(T.t3) }
            if selected == nil {
                Button(action: onMore) {
                    Image(systemName: "ellipsis").rotationEffect(.degrees(90)).foregroundColor(T.t3).frame(width: 32, height: 40)
                }.buttonStyle(.plain)
            } else { Spacer().frame(width: 10) }
        }
        .padding(.leading, 16).padding(.trailing, 6).padding(.vertical, 6)
        .background(selected == true ? T.p.opacity(0.12) : Color.clear)
        .contentShape(Rectangle())
        .onTapGesture(perform: onTap)
        .onLongPressGesture(perform: onLong ?? onMore)
    }
}

/// Tarjeta grande (Mix, listas recientes…)
struct CollCard: View {
    let c: Coll
    var size: CGFloat = 142
    var sub: String? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            CollCover(c: c, radius: 14).frame(width: size, height: size)
            Text(c.name).font(.dm(15, .semibold)).foregroundColor(T.t1).lineLimit(1).padding(.top, 6)
            if let s = sub ?? c.desc { Text(s).font(.dm(12.5)).foregroundColor(T.t2).lineLimit(2).frame(width: size, alignment: .leading) }
        }
        .frame(width: size, alignment: .leading)
    }
}

struct Pill: View {
    let text: String
    var fill: Color = T.mint
    var fg: Color = T.bg
    var body: some View {
        Text(text).font(.dm(12.5, .bold)).foregroundColor(fg)
            .padding(.horizontal, 11).padding(.vertical, 5)
            .background(Capsule().fill(fill))
    }
}

struct EmptyCard: View {
    let title: String
    let text: String
    var button: String? = nil
    var action: (() -> Void)? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.dm(17, .bold)).foregroundColor(T.t1)
            Text(text).font(.dm(14)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
            if let b = button, let a = action {
                Button(action: a) { Pill(text: b) }.buttonStyle(.plain).padding(.top, 4)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardBg(18)
    }
}

/// Opciones tipo hoja de acciones
struct ActionItem: Identifiable {
    let id = UUID()
    let title: String
    var role: ButtonRole? = nil
    let run: () -> Void
}

struct BackBar<Trailing: View>: View {
    @Environment(\.dismiss) var dismiss
    var title: String? = nil
    @ViewBuilder var trailing: () -> Trailing
    var body: some View {
        HStack {
            Button { dismiss() } label: {
                Image(systemName: "arrow.left").font(.system(size: 20, weight: .semibold)).foregroundColor(T.t1).frame(width: 44, height: 44)
            }.buttonStyle(.plain)
            if let t = title { Text(t).font(.dm(18, .bold)).foregroundColor(T.t1).lineLimit(1) }
            Spacer()
            trailing()
        }
        .padding(.horizontal, 6)
    }
}

extension BackBar where Trailing == EmptyView {
    init(title: String? = nil) { self.title = title; self.trailing = { EmptyView() } }
}
