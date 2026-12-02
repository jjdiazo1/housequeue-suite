import AppKit
import AVFoundation
import CoreAudio
import SwiftUI

@MainActor
final class Controls: ObservableObject {
    @Published var delay = UserDefaults.standard.double(forKey: "cableDelay")
    @Published var volume = 50.0
    @Published var bassOnly = UserDefaults.standard.bool(forKey: "bluetoothBassOnly")
    @Published var cutoff = UserDefaults.standard.object(forKey: "bluetoothCutoff") as? Double ?? 100
    @Published private(set) var mode: Mode?
    @Published private(set) var message = ""
    @Published private(set) var bluetooth: Device?
    @Published private(set) var cable: Device?
    @Published private(set) var source: Device?
    @Published private(set) var requestingAccess = false
    private var session: AudioSession?

    enum Mode { case clicks, music }

    func refresh() {
        let devices = Device.all()
        bluetooth = devices.first {
            $0.transport == kAudioDeviceTransportTypeBluetooth || $0.transport == kAudioDeviceTransportTypeBluetoothLE
        }
        cable = devices.first {
            $0.uid == "BuiltInHeadphoneOutputDevice" || $0.name == "External Headphones"
        }
        source = devices.first { $0.name == "BlackHole 2ch" }
        if bluetooth == nil || cable == nil {
            if mode != nil { stop() }
            message = "Conecta un parlante Bluetooth y otro a la salida de auriculares del Mac."
        }
    }

    func apply() {
        UserDefaults.standard.set(delay, forKey: "cableDelay")
        UserDefaults.standard.set(bassOnly, forKey: "bluetoothBassOnly")
        UserDefaults.standard.set(cutoff, forKey: "bluetoothCutoff")
        session?.history.configure(milliseconds: delay, volume: volume / 100,
                                   bassOnly: bassOnly && mode == .music, cutoff: cutoff)
    }

    func start(_ selection: Mode) {
        stop()
        refresh()
        guard bluetooth != nil, cable != nil else { return }
        guard selection == .music else { run(selection); return }
        guard source != nil else {
            message = "BlackHole 2ch no aparece entre los dispositivos del Mac."
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized:
            run(selection)
        case .notDetermined:
            requestingAccess = true
            message = "macOS pide acceso al micrófono para poder leer la entrada virtual BlackHole."
            Task {
                let allowed = await AVCaptureDevice.requestAccess(for: .audio)
                requestingAccess = false
                if allowed { refresh(); run(selection) }
                else { showAccessMessage() }
            }
        default:
            showAccessMessage()
        }
    }

    private func showAccessMessage() {
        message = "Activa Soundsystem Sala en Ajustes del Sistema → Privacidad y seguridad → Micrófono."
    }

    private func run(_ selection: Mode) {
        guard let bluetooth, let cable else { return }
        if selection == .music && source == nil { return }
        do {
            session = try AudioSession(bluetooth: bluetooth, cable: cable,
                                       source: selection == .music ? source : nil,
                                       delay: delay, volume: volume / 100)
            mode = selection
            apply()
            message = selection == .music
                ? "Reproduce una canción en Música y ajusta el retardo sin pausarla."
                : "Escucha desde tu sitio habitual y ajusta hasta oír un solo clic."
        } catch {
            message = error.localizedDescription
        }
    }

    func stop() {
        session?.stop()
        session = nil
        mode = nil
        message = ""
    }
}

struct CalibrationWindow: View {
    @ObservedObject var controls: Controls

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Soundsystem Sala").font(.title2.bold())
                Text("Parlante Bluetooth · Parlante por cable")
                    .foregroundStyle(.secondary)
                HStack(spacing: 16) {
                    device(controls.bluetooth?.name ?? "Bluetooth", ready: controls.bluetooth != nil)
                    device("Cable", ready: controls.cable != nil)
                }.font(.caption)
            }

            Divider()

            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Retardo de la salida por cable").font(.headline)
                    Spacer()
                    Text("\(Int(controls.delay)) ms").font(.title3.monospacedDigit().weight(.semibold))
                }
                Slider(value: $controls.delay, in: 0...500, step: 1) {
                    Text("Retardo de la salida por cable")
                }.labelsHidden().accessibilityValue("\(Int(controls.delay)) milisegundos")
                HStack {
                    Button("−5 ms") { controls.delay = max(0, controls.delay - 5) }
                        .disabled(controls.delay == 0)
                    Button("+5 ms") { controls.delay = min(500, controls.delay + 5) }
                        .disabled(controls.delay == 500)
                    Spacer()
                    Button("Restablecer") { controls.delay = 0 }.disabled(controls.delay == 0)
                }.controlSize(.small)
            }

            HStack(spacing: 12) {
                Text("Volumen")
                Slider(value: $controls.volume, in: 0...100, step: 1) { Text("Volumen") }
                    .labelsHidden()
                    .accessibilityValue("\(Int(controls.volume)) por ciento")
                Text("\(Int(controls.volume)) %").monospacedDigit().frame(minWidth: 42, alignment: .trailing)
            }

            VStack(alignment: .leading, spacing: 8) {
                Toggle("Solo bajos en Bluetooth", isOn: $controls.bassOnly)
                if controls.bassOnly {
                    HStack {
                        Text("Frecuencia de corte")
                        Slider(value: $controls.cutoff, in: 60...180, step: 5) { Text("Frecuencia de corte") }
                            .labelsHidden()
                            .accessibilityValue("\(Int(controls.cutoff)) hercios")
                        Text("\(Int(controls.cutoff)) Hz").monospacedDigit()
                            .frame(minWidth: 52, alignment: .trailing)
                    }
                    Text("Se aplica al usar Música. Los clics siguen sonando en ambos parlantes.")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }

            Divider()

            HStack {
                Button("Probar clics") { controls.start(.clicks) }
                    .buttonStyle(.borderedProminent)
                    .disabled(controls.mode == .clicks || controls.requestingAccess)
                Button("Usar Música") { controls.start(.music) }
                    .disabled(controls.mode == .music || controls.requestingAccess)
                Spacer()
                Button("Detener") { controls.stop() }.disabled(controls.mode == nil)
            }.controlSize(.large)

            Text(controls.message.isEmpty ? "Empieza con clics de prueba o ajusta el retardo directamente con Música." : controls.message)
                .font(.callout)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(24)
        .frame(width: 470)
        .onAppear { controls.refresh() }
        .onChange(of: controls.delay) { controls.apply() }
        .onChange(of: controls.volume) { controls.apply() }
        .onChange(of: controls.bassOnly) { controls.apply() }
        .onChange(of: controls.cutoff) { controls.apply() }
        .onReceive(Timer.publish(every: 2, on: .main, in: .common).autoconnect()) { _ in
            controls.refresh()
        }
    }

    private func device(_ name: String, ready: Bool) -> some View {
        Label("\(name): \(ready ? "conectado" : "desconectado")",
              systemImage: ready ? "checkmark.circle.fill" : "circle")
            .foregroundStyle(ready ? Color.green : Color.secondary)
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    let controls = Controls()

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { controls.stop() }
}

@main
struct CalibrationApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var app

    var body: some Scene {
        Window("Soundsystem Sala", id: "calibration") {
            CalibrationWindow(controls: app.controls)
        }.windowResizability(.contentSize)
    }
}
