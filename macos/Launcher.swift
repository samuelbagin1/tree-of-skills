import AppKit
import WebKit

private func installMenu() {
    let mainMenu = NSMenu()
    let appItem = NSMenuItem()
    let appMenu = NSMenu(title: "Tree of Skills")
    appMenu.addItem(withTitle: "Quit Tree of Skills", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    mainMenu.addItem(appItem)

    let editItem = NSMenuItem()
    let editMenu = NSMenu(title: "Edit")
    for (title, action, key) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
        editMenu.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
    }
    editItem.submenu = editMenu
    mainMenu.addItem(editItem)
    NSApp.mainMenu = mainMenu
}

@MainActor
final class Launcher: NSObject, NSApplicationDelegate {
    private var window: NSWindow?
    private var webView: WKWebView?
    private var server: Process?
    private var serverOutput: Pipe?
    private var output = Data()
    private var dashboardURL: URL?
    private var stopping = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        installMenu()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: configuration)
        webView = view
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
                              styleMask: [.titled, .closable, .resizable, .miniaturizable],
                              backing: .buffered, defer: false)
        window.title = "Tree of Skills"
        window.minSize = NSSize(width: 440, height: 480)
        window.contentView = view
        window.isReleasedWhenClosed = false
        window.center()
        window.makeKeyAndOrderFront(nil)
        self.window = window
        showMessage("Starting the local dashboard…")
        if #available(macOS 14.0, *) { NSApp.activate() }
        else { NSApp.activate(ignoringOtherApps: true) }
        startServer()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        serverOutput?.fileHandleForReading.readabilityHandler = nil
        if let server, server.isRunning { server.terminate() }
    }

    private func startServer() {
        let bundle = Bundle.main
        let nearApp = bundle.bundleURL.deletingLastPathComponent()
        let originalPath = bundle.object(forInfoDictionaryKey: "TreeOfSkillsProjectPath") as? String
        let locations = [nearApp] + (originalPath.map { [URL(fileURLWithPath: $0, isDirectory: true)] } ?? [])
        let files = FileManager.default
        guard let project = locations.first(where: { files.isReadableFile(atPath: $0.appendingPathComponent("server/start.js").path) }) else {
            showMessage("The Tree of Skills project could not be found. Keep the launcher next to the project’s server and dist folders.")
            return
        }
        guard files.isReadableFile(atPath: project.appendingPathComponent("dist/index.html").path) else {
            showMessage("The dashboard build is missing. Build the project once before using this launcher.")
            return
        }

        let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
        var environment = ProcessInfo.processInfo.environment
        let nvm = environment["NVM_DIR"].map { URL(fileURLWithPath: $0, isDirectory: true) } ?? home.appendingPathComponent(".nvm")
        let versions = (try? files.contentsOfDirectory(at: nvm.appendingPathComponent("versions/node"), includingPropertiesForKeys: nil)) ?? []
        let fromNvm = versions.sorted { $0.lastPathComponent.compare($1.lastPathComponent, options: .numeric) == .orderedDescending }
            .map { $0.appendingPathComponent("bin").path }
        let standard = [home.appendingPathComponent(".local/bin").path, "/opt/homebrew/bin", "/usr/local/bin"]
        let inherited = environment["PATH", default: "/usr/bin:/bin"].split(separator: ":").map(String.init)
        let candidates = fromNvm + standard + inherited
        guard let node = candidates.map({ $0 + "/node" }).first(where: { files.isExecutableFile(atPath: $0) }) else {
            showMessage("Node.js could not be found. Install Node.js 22.12 or later and reopen Tree of Skills.")
            return
        }

        let nodeBin = URL(fileURLWithPath: node).deletingLastPathComponent().path
        var seen = Set<String>()
        environment["PATH"] = ([nodeBin] + standard + inherited).filter { seen.insert($0).inserted }.joined(separator: ":")
        environment["SKILL_DASHBOARD_PORT"] = "0"
        let server = Process()
        server.executableURL = URL(fileURLWithPath: node)
        server.arguments = ["server/start.js"]
        server.environment = environment
        server.currentDirectoryURL = project
        server.standardInput = FileHandle.nullDevice
        let pipe = Pipe()
        server.standardOutput = pipe
        server.standardError = pipe
        self.server = server
        serverOutput = pipe

        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            else { DispatchQueue.main.async { self?.receive(data) } }
        }
        server.terminationHandler = { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                guard let self, !self.stopping else { return }
                if self.dashboardURL != nil { self.showMessage("The local dashboard stopped. Close the window and reopen Tree of Skills.") }
                else {
                    let details = String(decoding: self.output, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                    self.showMessage(details.isEmpty ? "The local dashboard could not start." : details)
                }
            }
        }

        do { try server.run() }
        catch { showMessage("The local dashboard could not start. \(error.localizedDescription)") }
    }

    private func receive(_ data: Data) {
        guard dashboardURL == nil else { return }
        output.append(data)
        let prefix = "Tree of Skills is running at http://127.0.0.1:"
        let lines = String(decoding: output, as: UTF8.self).split(separator: "\n", omittingEmptySubsequences: false)
        for line in lines.dropLast() where line.hasPrefix(prefix) {
            guard let port = UInt16(line.dropFirst(prefix.count)), port > 0,
                  let url = URL(string: "http://127.0.0.1:\(port)/") else { continue }
            dashboardURL = url
            webView?.load(URLRequest(url: url))
            return
        }
        if output.count > 16_384 { output = Data(output.suffix(16_384)) }
    }

    private func showMessage(_ text: String) {
        let escaped = text.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        webView?.loadHTMLString("""
          <!doctype html><meta charset="utf-8"><style>
          body{margin:0;display:grid;min-height:100vh;place-items:center;background:#101117;color:#eeedf5;font:15px system-ui}
          main{max-width:40rem;padding:2rem}p{white-space:pre-wrap;color:#a3a5b8}
          </style><main><h1>Tree of Skills</h1><p>\(escaped)</p></main>
          """, baseURL: nil)
    }
}

private func makeIcon(at destination: URL) throws {
    func integer(_ value: Int) -> Data {
        var bytes = UInt32(value).bigEndian
        return withUnsafeBytes(of: &bytes) { Data($0) }
    }
    var icons = Data()
    for (size, type) in [(128, "ic07"), (256, "ic08"), (512, "ic09"), (1024, "ic10")] {
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
                                     bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                     colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        let transform = NSAffineTransform()
        transform.scale(by: CGFloat(size) / 128)
        transform.concat()
        let background = NSBezierPath(roundedRect: NSRect(x: 7, y: 7, width: 114, height: 114), xRadius: 28, yRadius: 28)
        NSColor(srgbRed: 0.16, green: 0.13, blue: 0.24, alpha: 1).setFill()
        background.fill()
        NSColor(srgbRed: 0.44, green: 0.37, blue: 0.62, alpha: 1).setStroke()
        background.lineWidth = 2
        background.stroke()
        NSColor(srgbRed: 0.80, green: 0.72, blue: 1, alpha: 1).setStroke()
        let branches = NSBezierPath()
        branches.lineWidth = 4
        branches.lineCapStyle = .round
        branches.lineJoinStyle = .round
        branches.move(to: NSPoint(x: 64, y: 80))
        branches.line(to: NSPoint(x: 64, y: 60))
        branches.move(to: NSPoint(x: 39, y: 48))
        branches.line(to: NSPoint(x: 39, y: 60))
        branches.line(to: NSPoint(x: 89, y: 60))
        branches.line(to: NSPoint(x: 89, y: 48))
        branches.stroke()
        for (x, y) in [(64, 87), (39, 39), (89, 39)] {
            let node = NSBezierPath(ovalIn: NSRect(x: x - 8, y: y - 8, width: 16, height: 16))
            node.lineWidth = 4
            node.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        guard let data = bitmap.representation(using: .png, properties: [:]) else {
            throw CocoaError(.fileWriteUnknown)
        }
        icons.append(Data(type.utf8))
        icons.append(integer(data.count + 8))
        icons.append(data)
    }
    var file = Data("icns".utf8)
    file.append(integer(icons.count + 8))
    file.append(icons)
    try file.write(to: destination)
}

@main
struct TreeOfSkillsApp {
    @MainActor
    static func main() throws {
        if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--make-icon" {
            try makeIcon(at: URL(fileURLWithPath: CommandLine.arguments[2]))
            return
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let launcher = Launcher()
        app.delegate = launcher
        app.run()
    }
}
