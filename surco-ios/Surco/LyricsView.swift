import SwiftUI

/// Pantalla de la letra (se abre deslizando hacia arriba en el reproductor), como en Spotify:
/// la línea que suena se ve grande y las palabras se van iluminando según se cantan.
/// Con el botón de la guitarra salen también los acordes encima de la letra (desactivado por defecto).
struct LyricsView: View {
    let q: Player.QItem
    let song: String
    let artist: String
    var close: () -> Void

    @ObservedObject var p = Player.shared
    @State private var doc: LyricsDoc?
    @State private var loading = true
    @State private var guessMsg: String?   // deduciendo la letra escuchando la canción
    @AppStorage("surcoAcordes") private var chordsOn = false
    @AppStorage("surcoTono") private var transpose = 0
    @State private var chords: [ChordSeg]?
    @State private var chordMsg: String?
    @State private var now: Double = 0
    @State private var userScroll = Date.distantPast
    @State private var dragY: CGFloat = 0
    /// solo para las capturas de prueba: adelanta el reloj de la letra
    static let fake: Double = {
        let a = ProcessInfo.processInfo.arguments
        if let i = a.firstIndex(of: "-surcoFakeTime"), i + 1 < a.count { return Double(a[i + 1]) ?? 0 }
        return 0
    }()
    private let tick = Timer.publish(every: 0.07, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0x1E5552), Color(hex: 0x163F3E), Color(hex: 0x0F2C2D)], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            VStack(spacing: 0) {
                header
                if chordsOn { chordBar.padding(.horizontal, 18).padding(.bottom, 6) }
                content
                bottom
            }
        }
        .offset(y: dragY)
        .onReceive(tick) { _ in
            let t = p.av.currentTime().seconds
            if LyricsView.fake > 0 { now = LyricsView.fake } else if t.isFinite { now = t }
        }
        .task(id: q.id) { await loadLyrics() }
        .task(id: "\(q.id)|\(chordsOn)") { await loadChords() }
    }

    // MARK: - partes

    var header: some View {
        HStack(spacing: 8) {
            Button { close() } label: {
                Image(systemName: "chevron.down").font(.system(size: 20, weight: .semibold)).foregroundColor(T.t1).frame(width: 44, height: 44)
            }.buttonStyle(.plain)
            VStack(spacing: 1) {
                Text(song).font(.dm(16, .bold)).foregroundColor(T.t1).lineLimit(1)
                Text(artist).font(.dm(13)).foregroundColor(T.t2).lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            Button {
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                withAnimation(.easeOut(duration: 0.2)) { chordsOn.toggle() }
            } label: {
                Image(systemName: "guitars").font(.system(size: 18, weight: .semibold))
                    .foregroundColor(chordsOn ? T.bg : T.t1)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(chordsOn ? T.mint : Color.white.opacity(0.1)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(chordsOn ? "Quitar acordes" : "Ver acordes")
        }
        .padding(.horizontal, 10).padding(.top, 6).padding(.bottom, 8)
        .contentShape(Rectangle())
        .gesture(DragGesture().onChanged { v in dragY = max(0, v.translation.height) }
            .onEnded { v in if v.translation.height > 110 { close() }; withAnimation(.spring()) { dragY = 0 } })
    }

    /// Acorde que suena (con su dibujo) y el siguiente
    var chordBar: some View {
        let cur = chords?.last { $0.start <= now + 0.05 && now < $0.end + 0.4 }
        let nxt = chords?.first { $0.start > now + 0.05 }
        return HStack(spacing: 14) {
            if let m = chordMsg {
                ProgressView().tint(T.mint)
                Text(m).font(.dm(14, .medium)).foregroundColor(T.t2)
                Spacer()
            } else if chords != nil {
                let cn = cur.map { Chords.name($0.root, $0.minor, transpose: transpose) }
                VStack(spacing: 2) {
                    Text(cn ?? "–").font(.dm(26, .bold)).foregroundColor(T.warmText)
                    Text("ahora").font(.dm(10.5, .medium)).foregroundColor(T.t3)
                }
                .frame(width: 66)
                ChordDiagram(name: cn ?? "", color: T.mint).frame(width: 66, height: 70).opacity(cn == nil ? 0.3 : 1)
                if let n = nxt {
                    let nn = Chords.name(n.root, n.minor, transpose: transpose)
                    VStack(spacing: 2) {
                        Text(nn).font(.dm(18, .bold)).foregroundColor(T.t1.opacity(0.75))
                        Text("en \(max(0, Int((n.start - now).rounded(.up)))) s").font(.dm(10.5, .medium)).foregroundColor(T.t3)
                    }
                    .frame(width: 54)
                }
                Spacer(minLength: 0)
                VStack(spacing: 4) {
                    Text("Tono").font(.dm(10.5, .medium)).foregroundColor(T.t3)
                    HStack(spacing: 0) {
                        Button { transpose -= 1 } label: { Image(systemName: "minus").frame(width: 30, height: 28) }
                        Text(transpose == 0 ? "0" : (transpose > 0 ? "+\(transpose)" : "\(transpose)")).font(.dm(13, .bold)).frame(minWidth: 22)
                        Button { transpose += 1 } label: { Image(systemName: "plus").frame(width: 30, height: 28) }
                    }
                    .font(.system(size: 12, weight: .bold)).foregroundColor(T.t1)
                    .background(Capsule().fill(Color.white.opacity(0.1)))
                    .buttonStyle(.plain)
                }
            } else {
                Text("No se pudieron sacar los acordes de esta canción").font(.dm(13.5)).foregroundColor(T.t2)
                Spacer()
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .background(RoundedRectangle(cornerRadius: 16).fill(Color.black.opacity(0.22)))
    }

    @ViewBuilder var content: some View {
        if loading {
            Spacer(); ProgressView().tint(T.mint); Spacer()
        } else if let d = doc, d.synced {
            synced(d)
                .overlay(alignment: .top) {
                    if d.guessed {
                        Text(guessMsg != nil ? "Deduciendo la letra… (puede tener fallos)" : "Letra deducida escuchando la canción · puede tener fallos")
                            .font(.dm(11.5, .medium)).foregroundColor(T.t2)
                            .padding(.horizontal, 12).padding(.vertical, 5)
                            .background(Capsule().fill(Color.black.opacity(0.3)))
                            .padding(.top, 6)
                    }
                }
        } else if let d = doc, !d.plain.isEmpty {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Esta letra no va sincronizada").font(.dm(12.5, .medium)).foregroundColor(T.t3)
                    Text(d.plain).font(.dm(22, .bold)).foregroundColor(T.t1.opacity(0.85)).lineSpacing(6)
                }
                .padding(.horizontal, 24).padding(.vertical, 16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            Spacer()
            VStack(spacing: 8) {
                if let m = guessMsg {
                    ProgressView().tint(T.mint)
                    Text(m).font(.dm(15, .semibold)).foregroundColor(T.t2).multilineTextAlignment(.center).padding(.horizontal, 30)
                    Text("La canción sigue sonando normal mientras tanto").font(.dm(12.5)).foregroundColor(T.t3)
                } else {
                Image(systemName: "text.quote").font(.system(size: 30)).foregroundColor(T.t3)
                Text("No hay letra para esta canción").font(.dm(16, .semibold)).foregroundColor(T.t2)
                }
                if chordsOn { Text("Los acordes salen arriba igualmente").font(.dm(13)).foregroundColor(T.t3) }
            }
            Spacer()
        }
    }

    func synced(_ d: LyricsDoc) -> some View {
        let cur = d.lineIndex(at: now)
        let placed = chordsOn ? place(d) : [:]
        let intro = chordsOn ? introChords(d) : []
        let active = chordsOn ? chords?.last(where: { $0.start <= now + 0.05 && now < $0.end + 0.4 }) : nil
        return ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: chordsOn ? 18 : 22) {
                    Color.clear.frame(height: 40).id(-1)
                    if !intro.isEmpty {
                        Text("Intro  " + intro.map { Chords.name($0.root, $0.minor, transpose: transpose) }.joined(separator: "  "))
                            .font(.dm(15, .bold)).foregroundColor(T.pl)
                    }
                    ForEach(d.lines) { l in
                        LyricLineView(line: l, state: l.id < cur ? .past : (l.id == cur ? .current : .future), now: now,
                                      chords: placed[l.id], showChords: chordsOn, transpose: transpose, active: active)
                            .id(l.id)
                            .onTapGesture { p.seek(l.start); userScroll = .distantPast }
                    }
                    Color.clear.frame(height: 260)
                }
                .padding(.horizontal, 24)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .simultaneousGesture(DragGesture(minimumDistance: 8).onChanged { _ in userScroll = Date() })
            .onChange(of: cur) { c in
                // sigue a la canción salvo que estés moviendo tú la letra
                guard Date().timeIntervalSince(userScroll) > 3.5 else { return }
                withAnimation(.easeInOut(duration: 0.5)) { proxy.scrollTo(max(-1, c), anchor: UnitPoint(x: 0.5, y: 0.28)) }
            }
            .onAppear { proxy.scrollTo(max(-1, cur), anchor: UnitPoint(x: 0.5, y: 0.28)) }
        }
    }

    var bottom: some View {
        VStack(spacing: 8) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.18))
                    Capsule().fill(T.t1).frame(width: g.size.width * CGFloat(p.duration > 0 ? min(1, now / p.duration) : 0))
                }
            }
            .frame(height: 4)
            HStack {
                Text(fmtDur(now).isEmpty ? "0:00" : fmtDur(now)).font(.dm(12)).foregroundColor(T.t2)
                Spacer()
                Button { p.prev() } label: { Image(systemName: "backward.end.fill").font(.system(size: 20)).foregroundColor(T.t1).frame(width: 44, height: 44) }.buttonStyle(.plain)
                Button { p.toggle() } label: {
                    Image(systemName: p.isPlaying ? "pause.fill" : "play.fill").font(.system(size: 22)).foregroundColor(T.bg)
                        .frame(width: 54, height: 54).background(Circle().fill(T.t1))
                }.buttonStyle(.plain)
                Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 20)).foregroundColor(T.t1).frame(width: 44, height: 44) }.buttonStyle(.plain)
                Spacer()
                Text(p.duration > 0 ? fmtDur(p.duration) : "").font(.dm(12)).foregroundColor(T.t2)
            }
        }
        .padding(.horizontal, 24).padding(.top, 10).padding(.bottom, 14)
        .background(LinearGradient(colors: [Color(hex: 0x0F2C2D).opacity(0), Color(hex: 0x0F2C2D)], startPoint: .top, endPoint: .center))
    }

    // MARK: - datos

    func loadLyrics() async {
        loading = true; doc = nil
        // la duración ayuda a elegir la versión correcta de la letra
        for _ in 0..<20 where p.duration <= 0 { try? await Task.sleep(nanoseconds: 100_000_000) }
        let d = await Lyrics.fetch(artist: artist, title: song, duration: p.duration)
        NSLog("SURCO letra %@ - %@: %d líneas, sincronizada %d, por palabra %d", artist, song, d?.lines.count ?? -1, d?.synced == true ? 1 : 0, d?.wordSync == true ? 1 : 0)
        doc = d
        loading = false
        // sin letra en internet: se deduce escuchando la canción, sin tocar la reproducción
        if d == nil {
            let qid = q.id
            func same() -> Bool { Player.shared.current?.id == qid && !Task.isCancelled }
            guessMsg = "Buscando la letra escuchando la canción…"
            let g = await LyricsGuess.run(q: q, artist: artist, title: song, progress: { m in if same() { guessMsg = m } }) { partial in
                if same(), doc == nil || doc?.guessed == true { doc = partial }
            }
            guard same() else { return }
            if let g, doc == nil || doc?.guessed == true { doc = g }
            NSLog("SURCO letra deducida %@: %d líneas", song, g?.lines.count ?? -1)
            if g != nil || doc?.guessed == true { guessMsg = nil }
            else if guessMsg?.hasPrefix("Activa") != true { guessMsg = nil }
        }
    }

    func loadChords() async {
        guard chordsOn else { return }
        chords = nil
        chordMsg = "Preparando…"
        let r = await Chords.load(for: q) { m in chordMsg = m }
        chords = r
        chordMsg = nil
        if r == nil { chords = nil }
    }

    /// Cada cambio de acorde, encima de la palabra en la que cae
    func place(_ d: LyricsDoc) -> [Int: [Int: [ChordSeg]]] {
        guard let cs = chords, !d.lines.isEmpty else { return [:] }
        var out: [Int: [Int: [ChordSeg]]] = [:]
        for c in cs {
            var li = d.lineIndex(at: c.start + 0.05)
            if li < 0 { continue }   // antes de la primera línea: va en la intro
            var line = d.lines[li]
            // en un hueco sin cantar: al principio de la línea siguiente
            if c.start > line.end + 1, li + 1 < d.lines.count { li += 1; line = d.lines[li] }
            var wi = 0
            for (i, w) in line.words.enumerated() where w.start <= c.start + 0.15 { wi = i }
            out[li, default: [:]][wi, default: []].append(c)
        }
        return out
    }

    func introChords(_ d: LyricsDoc) -> [ChordSeg] {
        guard let cs = chords, let first = d.lines.first else { return [] }
        return Array(cs.filter { $0.start + 0.05 < first.start }.suffix(8))
    }
}

/// Una línea de la letra, palabra a palabra (con sus acordes encima si están activados)
struct LyricLineView: View {
    enum Phase { case past, current, future }
    let line: LyricLine
    let state: Phase
    let now: Double
    let chords: [Int: [ChordSeg]]?
    let showChords: Bool
    let transpose: Int
    let active: ChordSeg?

    var body: some View {
        let hasChords = showChords && !(chords ?? [:]).isEmpty
        WordFlow(spacing: 7, lineSpacing: hasChords ? 2 : 4) {
            ForEach(Array(line.words.enumerated()), id: \.offset) { i, w in
                VStack(alignment: .leading, spacing: 0) {
                    if hasChords {
                        let cs = chords?[i] ?? []
                        Text(cs.isEmpty ? " " : cs.map { Chords.name($0.root, $0.minor, transpose: transpose) }.joined(separator: " "))
                            .font(.dm(15, .bold))
                            .foregroundColor(cs.contains(where: { $0 == active }) ? T.warmText : T.pl)
                    }
                    Text(w.text)
                        .font(.dm(state == .current ? 27 : 25, .bold))
                        .foregroundColor(T.t1.opacity(opacity(i, w)))
                }
            }
        }
        .animation(.easeOut(duration: 0.18), value: state)
    }

    func opacity(_ i: Int, _ w: LyricWord) -> Double {
        switch state {
        case .past: return 0.6
        case .future: return 0.34
        case .current:
            // se ilumina según se canta (con un pequeño fundido)
            let f = (now - w.start) / 0.14
            return 0.38 + 0.62 * min(1, max(0, f))
        }
    }
}

/// Coloca las palabras una detrás de otra y salta de renglón cuando no caben
struct WordFlow: Layout {
    var spacing: CGFloat = 7
    var lineSpacing: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxW = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowH: CGFloat = 0, widest: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > maxW { y += rowH + lineSpacing; x = 0; rowH = 0 }
            x += s.width + spacing
            rowH = max(rowH, s.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: maxW.isFinite ? maxW : widest, height: y + rowH)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x: CGFloat = 0, y: CGFloat = 0, rowH: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > bounds.width { y += rowH + lineSpacing; x = 0; rowH = 0 }
            v.place(at: CGPoint(x: bounds.minX + x, y: bounds.minY + y), anchor: .topLeading, proposal: ProposedViewSize(s))
            x += s.width + spacing
            rowH = max(rowH, s.height)
        }
    }
}
