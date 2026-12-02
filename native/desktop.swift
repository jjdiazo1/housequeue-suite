import AppKit
import WebKit

final class Desktop: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    private let port = Bundle.main.object(forInfoDictionaryKey: "HousequeuePort") as? Int ?? 4317
    private let label = Bundle.main.object(forInfoDictionaryKey: "HousequeueServiceLabel") as? String ?? "com.housequeue.server"
    private lazy var room = URL(string: "http://localhost:\(port)")!
    private var window: NSWindow!
    private var web: WKWebView!
    private var loading = false
    private var started = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 760),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Housequeue"
        window.collectionBehavior = .fullScreenPrimary
        window.contentView = web
        window.isReleasedWhenClosed = false
        let accessory = NSTitlebarAccessoryViewController()
        accessory.layoutAttribute = .right
        accessory.view = NSButton(title: "Abrir Soundsystem Sala", target: self, action: #selector(openSoundsystem(_:)))
        window.addTitlebarAccessoryViewController(accessory)
        window.center()
        showRoom(nil)
    }

    @objc func showRoom(_ sender: Any?) {
        window.makeKeyAndOrderFront(nil)
        if !started && !loading { startRoom() }
    }

    @objc func openSoundsystem(_ sender: Any?) {
        let workspace = NSWorkspace.shared
        let paths = ["/Applications/Soundsystem Sala.app",
                     NSHomeDirectory() + "/Applications/Soundsystem Sala.app"]
        let installed = paths.first { FileManager.default.fileExists(atPath: $0) }
        guard let url = workspace.urlForApplication(withBundleIdentifier: "local.housequeue.audiosync")
                ?? installed.map({ URL(fileURLWithPath: $0) }) else {
            let alert = NSAlert()
            alert.messageText = "Instala Soundsystem Sala"
            alert.informativeText = "El README del repositorio explica cómo compilar e instalar el calibrador."
            alert.beginSheetModal(for: window)
            return
        }
        workspace.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
    }

    @objc func reload(_ sender: Any?) {
        if started { web.load(URLRequest(url: room)) }
        else { showRoom(sender) }
    }

    private func startRoom() {
        guard let runner = Bundle.main.url(forResource: "launch", withExtension: "sh") else {
            showError("No se encontró el iniciador del servidor.")
            return
        }
        loading = true
        let process = Process()
        let errors = Pipe()
        process.executableURL = runner
        process.arguments = [String(port), label]
        process.standardError = errors
        process.terminationHandler = { [weak self] task in
            let detail = String(decoding: errors.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
            DispatchQueue.main.async {
                guard let self else { return }
                self.loading = false
                if task.terminationStatus == 0 {
                    self.started = true
                    self.web.load(URLRequest(url: self.room))
                } else {
                    self.showError(detail.trimmingCharacters(in: .whitespacesAndNewlines))
                }
            }
        }
        do { try process.run() }
        catch {
            loading = false
            showError(error.localizedDescription)
        }
    }

    private func showError(_ detail: String) {
        let alert = NSAlert()
        alert.messageText = "No se pudo abrir la sala de Housequeue"
        alert.informativeText = detail
        alert.addButton(withTitle: "Aceptar")
        alert.beginSheetModal(for: window)
    }

    private func isRoom(_ url: URL) -> Bool {
        url.scheme == room.scheme && url.host == room.host && url.port == room.port
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if isRoom(url) || url.absoluteString == "about:blank" {
            decisionHandler(.allow)
            return
        }
        if action.navigationType == .linkActivated, ["http", "https"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func webView(_ view: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if isRoom(url) { view.load(action.request) }
        else if ["http", "https"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        return nil
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        showRoom(nil)
        return true
    }
}

let app = NSApplication.shared
let desktop = Desktop()
app.delegate = desktop
app.setActivationPolicy(.regular)

let mainMenu = NSMenu()
let appItem = NSMenuItem()
mainMenu.addItem(appItem)
let appMenu = NSMenu()
appItem.submenu = appMenu
appMenu.addItem(withTitle: "Cerrar Housequeue", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
let viewItem = NSMenuItem()
mainMenu.addItem(viewItem)
let viewMenu = NSMenu(title: "Vista")
viewItem.submenu = viewMenu
let reload = viewMenu.addItem(withTitle: "Recargar sala", action: #selector(Desktop.reload(_:)), keyEquivalent: "r")
reload.target = desktop
let fullscreen = viewMenu.addItem(withTitle: "Pantalla completa", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
fullscreen.keyEquivalentModifierMask = [.control, .command]
app.mainMenu = mainMenu
app.activate(ignoringOtherApps: true)
app.run()
