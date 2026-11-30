import SwiftUI
import UniformTypeIdentifiers

/// Pasar la música (y el historial de escuchas) al iPhone.
struct ImportView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) var dismiss
    @AppStorage("android_ip") var ip = ""
    @State private var code = ""
    @State private var picking = false
    @State private var running = false
    @State private var status = ""
    @State private var progress: Double = 0
    @State private var task: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // Desde el Android
                    VStack(alignment: .leading, spacing: 10) {
                        Label("Desde Surco del Android", systemImage: "wifi").font(.dm(17, .bold)).foregroundColor(T.t1)
                        Text("1. Pon los dos móviles en el mismo WiFi.\n2. En el Android abre Surco → Tú → «Pasar a iPhone».\n3. Escribe aquí la dirección que te sale (por ejemplo 192.168.1.34) y dale a Empezar.")
                            .font(.dm(14)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
                        TextField("", text: $ip, prompt: Text("192.168.1.34").foregroundColor(T.t3))
                            .font(.dm(17, .semibold)).foregroundColor(T.t1).keyboardType(.decimalPad)
                            .padding(.horizontal, 16).frame(height: 50)
                            .background(RoundedRectangle(cornerRadius: 14).fill(Color.white.opacity(0.09)))
                        TextField("", text: $code, prompt: Text("Código de 4 cifras").foregroundColor(T.t3))
                            .font(.dm(17, .semibold)).foregroundColor(T.t1).keyboardType(.numberPad)
                            .padding(.horizontal, 16).frame(height: 50)
                            .background(RoundedRectangle(cornerRadius: 14).fill(Color.white.opacity(0.09)))
                        Button { startAndroid() } label: {
                            Text(running ? "Pasando…" : "Empezar").font(.dm(15, .bold)).foregroundColor(T.bg)
                                .frame(maxWidth: .infinity).frame(height: 48).background(Capsule().fill(T.mint))
                        }.buttonStyle(.plain).disabled(running || ip.isEmpty)
                        Text("Se pasan tus listas, álbumes, portadas y el historial de escuchas (para que los Mix y las estadísticas sigan igual). Lo que ya tengas no se repite.")
                            .font(.dm(12.5)).foregroundColor(T.t3).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(16).cardBg(18)

                    if running || !status.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            if running { ProgressView(value: progress).tint(T.p) }
                            Text(status).font(.dm(14)).foregroundColor(T.t1)
                            if running { Button("Parar") { task?.cancel() }.foregroundColor(T.pink) }
                        }.padding(16).cardBg(18)
                    }

                    // Desde Archivos
                    VStack(alignment: .leading, spacing: 10) {
                        Label("Desde Archivos", systemImage: "folder").font(.dm(17, .bold)).foregroundColor(T.t1)
                        Text("Elige una carpeta de iCloud, Google Drive, un USB… Cada subcarpeta se convierte en una lista. Si eliges la carpeta «YouTube» del Android tal cual, se respeta todo.")
                            .font(.dm(14)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
                        Button { picking = true } label: {
                            Text("Elegir carpeta").font(.dm(15, .bold)).foregroundColor(T.t1)
                                .frame(maxWidth: .infinity).frame(height: 48).background(Capsule().fill(T.card))
                                .overlay(Capsule().stroke(T.stroke))
                        }.buttonStyle(.plain).disabled(running)
                    }
                    .padding(16).cardBg(18)

                    VStack(alignment: .leading, spacing: 8) {
                        Label("Desde el ordenador", systemImage: "desktopcomputer").font(.dm(17, .bold)).foregroundColor(T.t1)
                        Text("Conecta el iPhone por cable. En Windows abre «Dispositivos Apple» (o iTunes) → Archivos → Surco; en Mac, el Finder → tu iPhone → Archivos → Surco. Arrastra las carpetas «Listas» y «Musica».")
                            .font(.dm(14)).foregroundColor(T.t2).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(16).cardBg(18)
                }
                .padding(18)
            }
            .background(T.bg.ignoresSafeArea())
            .navigationTitle("Pasar mi música")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Cerrar") { dismiss() } } }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { r in
                if case .success(let u) = r { importFolder(u) }
            }
        }
        .preferredColorScheme(.dark)
        .interactiveDismissDisabled(running)
    }

    // MARK: Android por WiFi

    func startAndroid() {
        var host = ip.trimmingCharacters(in: .whitespaces)
        host = host.replacingOccurrences(of: "http://", with: "").replacingOccurrences(of: "/", with: "")
        if !host.contains(":") { host += ":8765" }
        running = true; progress = 0; status = "Conectando con el Android…"
        let c = code.trimmingCharacters(in: .whitespaces)
        task = Task {
            defer { running = false; app.reload() }
            let base = "http://\(host)"
            func url(_ p: String) -> URL { URL(string: base + p + (p.contains("?") ? "&" : "?") + "c=" + c)! }
            guard let lr = try? await URLSession.shared.data(from: url("/lista")),
                  (lr.1 as? HTTPURLResponse)?.statusCode == 200,
                  let o = try? JSONSerialization.jsonObject(with: lr.0) as? [String: Any],
                  let files = o["files"] as? [[String: Any]] else {
                status = "No conecto con el Android. Comprueba la dirección, el código y que los dos estéis en el mismo WiFi."
                return
            }
            let L = Library.shared
            // listas y álbumes
            for a in (o["albums"] as? [String]) ?? [] { L.createList(a, album: true) }
            for l in (o["lists"] as? [String]) ?? [] { L.createList(l) }
            // portadas
            for cv in (o["covers"] as? [String]) ?? [] {
                if L.coverURL(cv) != nil { continue }
                if let cr = try? await URLSession.shared.data(from: url("/portada?l=" + (cv.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? cv))),
                   (cr.1 as? HTTPURLResponse)?.statusCode == 200 { L.setCover(cv, data: cr.0) }
            }
            // archivos
            var existing = Set(L.allItems().map { $0.id })
            var done = 0, skipped = 0, failed = 0
            let total = files.count
            for f in files {
                if Task.isCancelled { status = "Parado. \(done) pasadas."; return }
                let rel = f.s("path")         // "Listas/Gym/x.mp3" o "Musica/x.mp3"
                let idx = f.s("id")
                if rel.isEmpty { continue }
                if existing.contains(rel) { skipped += 1; progress = Double(done + skipped + failed) / Double(max(1, total)); continue }
                status = "Pasando \(done + skipped + failed + 1) de \(total): \(URL(fileURLWithPath: rel).deletingPathExtension().lastPathComponent)"
                let dest = L.root.appendingPathComponent(rel)
                try? FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
                do {
                    let (tmp, resp) = try await URLSession.shared.download(from: url("/archivo?id=" + idx))
                    guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                    try? FileManager.default.removeItem(at: dest)
                    try FileManager.default.moveItem(at: tmp, to: dest)
                    if let added = f["added"] as? NSNumber {
                        try? FileManager.default.setAttributes([.creationDate: Date(timeIntervalSince1970: added.doubleValue / 1000)], ofItemAtPath: dest.path)
                    }
                    existing.insert(rel)
                    done += 1
                } catch { failed += 1 }
                progress = Double(done + skipped + failed) / Double(max(1, total))
            }
            // referencias de listas
            if let refs = o["refs"] as? [String: [String]] {
                L.mutate { s in for (l, ids) in refs { s.refs[l] = Array(Set((s.refs[l] ?? []) + ids)) } }
            }
            // historial: las claves del Android son ids de MediaStore → ruta relativa
            var map: [String: String] = [:]
            for f in files { map[f.s("id")] = f.s("path") }
            if UserDefaults.standard.bool(forKey: "historial_pasado") == false,
               let hr = try? await URLSession.shared.data(from: url("/historial")),
               (hr.1 as? HTTPURLResponse)?.statusCode == 200,
               let h = try? JSONSerialization.jsonObject(with: hr.0) as? [String: Any] {
                PlayLog.shared.merge(h) { map[$0] }
                UserDefaults.standard.set(true, forKey: "historial_pasado")
            }
            status = "¡Listo! \(done) canciones pasadas" + (skipped > 0 ? ", \(skipped) ya las tenías" : "") + (failed > 0 ? ", \(failed) fallaron (dale otra vez a Empezar)" : "") + "."
        }
    }

    // MARK: carpeta de Archivos

    func importFolder(_ u: URL) {
        running = true; status = "Copiando…"; progress = 0
        task = Task {
            defer { running = false; app.reload() }
            let ok = u.startAccessingSecurityScopedResource()
            defer { if ok { u.stopAccessingSecurityScopedResource() } }
            let fm = FileManager.default
            let L = Library.shared
            var plan: [(URL, String?)] = []   // (archivo, lista)
            func collect(_ dir: URL, list: String?) {
                guard let items = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles]) else { return }
                for it in items {
                    let isDir = (try? it.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
                    if isDir {
                        let n = it.lastPathComponent
                        if n == "portadas" {
                            for c in (try? fm.contentsOfDirectory(at: it, includingPropertiesForKeys: nil)) ?? [] {
                                if let d = try? Data(contentsOf: c) { L.setCover(c.deletingPathExtension().lastPathComponent, data: d) }
                            }
                            continue
                        }
                        if n == "Listas" || n == "YouTube" || n == "Download" { collect(it, list: nil); continue }
                        if n == "Musica" { collect(it, list: nil); continue }
                        collect(it, list: list ?? n)
                    } else {
                        let ext = it.pathExtension.lowercased()
                        if Library.audioExt.contains(ext) || Library.videoExt.contains(ext) { plan.append((it, list)) }
                    }
                }
            }
            let top = u.lastPathComponent
            collect(u, list: ["Listas", "YouTube", "Download", "Musica"].contains(top) ? nil : top)
            var done = 0
            for (i, (f, l)) in plan.enumerated() {
                if Task.isCancelled { break }
                status = "Copiando \(i + 1) de \(plan.count)"
                if let l = l { L.createList(l) }
                let dest = L.folder(for: l).appendingPathComponent(f.lastPathComponent)
                if !fm.fileExists(atPath: dest.path) {
                    if (try? fm.copyItem(at: f, to: dest)) != nil { done += 1 }
                }
                progress = Double(i + 1) / Double(max(1, plan.count))
            }
            status = "¡Listo! \(done) canciones copiadas."
        }
    }
}
