import SwiftUI

struct RingView: View {
    @EnvironmentObject var ring: Ring
    @State private var confirmForget = false

    private let intervals = [5, 10, 15, 30, 60, 0]

    var body: some View {
        NavigationStack {
            List {
                if ring.hasSavedRing {
                    Section {
                        HStack(spacing: 14) {
                            ZStack {
                                Circle().stroke(Th.accent, lineWidth: 5).frame(width: 34, height: 34)
                                Circle().fill(Th.accent).frame(width: 7, height: 7).offset(y: -17)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text(ring.ringName ?? "Mi anillo").font(.headline)
                                StatusText()
                            }
                        }
                        .padding(.vertical, 4)
                        Button {
                            ring.sync()
                        } label: {
                            Label("Sincronizar ahora", systemImage: "arrow.triangle.2.circlepath")
                        }
                        .disabled(ring.phase != .connected)
                        Button {
                            ring.findRing()
                        } label: {
                            Label("Encender la luz del anillo", systemImage: "light.max")
                        }
                        .disabled(ring.phase != .connected)
                    } footer: {
                        if let d = ring.lastSync { Text("Última sincronización: \(Fmt.dayName(d)) a las \(Fmt.hm(d))") }
                    }

                    RingTextSection()

                    Section {
                        Picker("Medir pulso cada", selection: Binding(
                            get: { ring.hrInterval ?? -1 },
                            set: { ring.setHRInterval($0) })) {
                            if ring.hrInterval == nil { Text("—").tag(-1) }
                            ForEach(intervals, id: \.self) { m in
                                Text(m == 0 ? "Apagado" : "\(m) min").tag(m)
                            }
                        }
                        .disabled(ring.phase != .connected)
                    } header: {
                        Text("Pulso automático")
                    } footer: {
                        Text("Con 5 minutos Aro detecta mucho mejor cuándo te despiertas por la noche. Gasta algo más de batería.")
                    }

                    Section {
                        Toggle(isOn: Binding(get: { ring.gesturesOn }, set: { ring.setGestures($0) })) {
                            Label("Modo gestos", systemImage: "hand.raised.fingers.spread.fill")
                        }
                        .tint(Th.accent)
                        .disabled(ring.phase != .connected)
                        HStack {
                            Label("Toques detectados", systemImage: "hand.tap.fill")
                            Spacer()
                            Text("\(ring.taps)").monospacedDigit().foregroundStyle(Th.accent)
                        }
                        if let t = ring.lastTap {
                            Text("Último: \(Fmt.hm(t))").foregroundStyle(Th.t2)
                        }
                    } header: {
                        Text("Gestos")
                    } footer: {
                        Text("Experimental. Activa el modo gestos y haz el gesto de foto del anillo (gira la muñeca o da toques, según tu modelo). Si el contador sube, podremos usarlo para controlar Surco. Si no, pásame el Registro.")
                    }

                    Section {
                        NavigationLink {
                            LogView()
                        } label: {
                            Label("Registro de Bluetooth", systemImage: "list.bullet.rectangle")
                        }
                        Button(role: .destructive) {
                            confirmForget = true
                        } label: {
                            Label("Olvidar este anillo", systemImage: "xmark.circle")
                        }
                    } header: {
                        Text("Avanzado")
                    }
                } else {
                    Section {
                        Button {
                            ring.scan()
                        } label: {
                            Label(ring.phase == .scanning ? "Buscando…" : "Buscar mi anillo", systemImage: "dot.radiowaves.left.and.right")
                        }
                        .disabled(ring.phase == .scanning || ring.phase == .bluetoothOff)
                        ForEach(ring.found) { f in
                            Button {
                                ring.connect(f)
                            } label: {
                                HStack {
                                    Image(systemName: "circle.circle").foregroundStyle(Th.accent)
                                    Text(f.name).foregroundStyle(.white)
                                    Spacer()
                                    Text(f.rssi == 0 ? "conectado" : "\(f.rssi) dBm").font(.caption).foregroundStyle(Th.t3)
                                }
                            }
                        }
                    } header: {
                        Text("Vincular anillo")
                    } footer: {
                        Text("Antes, cierra QRing del todo (quítala de la multitarea) o desvincula el anillo allí: el anillo solo se conecta a una app a la vez. Acerca el anillo al iPhone.")
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Th.bg.ignoresSafeArea())
            .navigationTitle("Anillo")
            .confirmationDialog("¿Olvidar el anillo?", isPresented: $confirmForget, titleVisibility: .visible) {
                Button("Olvidar", role: .destructive) { ring.forget() }
            } message: {
                Text("Tus datos guardados se quedan en Aro.")
            }
        }
    }
}

struct StatusText: View {
    @EnvironmentObject var ring: Ring
    var body: some View {
        HStack(spacing: 6) {
            switch ring.phase {
            case .connected: Text("Conectado").foregroundStyle(Th.steps)
            case .syncing: Text(ring.syncText.isEmpty ? "Sincronizando…" : ring.syncText).foregroundStyle(Th.accent)
            case .connecting: Text("Buscando tu anillo…").foregroundStyle(Th.awake)
            case .bluetoothOff: Text("Bluetooth apagado").foregroundStyle(Th.hr)
            default: Text("Desconectado").foregroundStyle(Th.t2)
            }
            if let b = ring.battery {
                Text("· \(b)%\(ring.charging ? " cargando" : "")").foregroundStyle(Th.t2)
            }
        }
        .font(.subheadline)
    }
}

struct LogView: View {
    @EnvironmentObject var ring: Ring
    var body: some View {
        ScrollView {
            Text(ring.log.joined(separator: "\n"))
                .font(.system(size: 11, design: .monospaced))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
        }
        .background(Th.bg.ignoresSafeArea())
        .navigationTitle("Registro")
        .toolbar {
            ShareLink(item: ring.log.joined(separator: "\n")) { Image(systemName: "square.and.arrow.up") }
        }
    }
}


struct RingTextSection: View {
    @EnvironmentObject var ring: Ring
    @State private var text = ""
    var body: some View {
        Section {
            HStack {
                TextField("Palabra o frase", text: $text)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .onChange(of: text) { _, v in if v.count > 80 { text = String(v.prefix(80)) } }
                Button("Poner") { ring.setRingText(text) }
                    .disabled(ring.phase != .connected)
            }
            if !ring.ringText.isEmpty {
                Button("Quitar texto (vuelven los pasos)", role: .destructive) { text = ""; ring.setRingText("") }
                    .disabled(ring.phase != .connected)
            }
        } header: {
            Text("Texto en el anillo")
        } footer: {
            Text("Sale en lugar de la pantalla de pasos. Si tiene más de 5 letras se va deslizando. Es una pantalla de 7 segmentos: letras como K, M, W o X se ven aproximadas. Necesita el firmware propio 1.12 o posterior.")
        }
        .onAppear { text = ring.ringText }
    }
}
