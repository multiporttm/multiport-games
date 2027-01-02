// Multiport Games for Mac.
// A small native app: one window with the site that is bundled INSIDE the app (Contents/Resources/site),
// a normal Mac menu bar, and "Update App". If the bundled files are missing it opens the live website instead.
// Built by desktop/mac/build.sh (swiftc, universal for Apple silicon and Intel). It is a real compiled program, so macOS
// shows "Multiport Games" in the menu bar and Dock (the old script launcher showed "osascript").
import Cocoa
import WebKit

let liveURL = URL(string: "https://games.multiportllc.com/")!
let releaseAPI = URL(string: "https://api.github.com/repos/multiporttm/multiport-games/releases/tags/mac-app")!
let downloadURL = URL(string: "https://github.com/multiporttm/multiport-games/releases/download/mac-app/MultiportGames-Mac.dmg")!

func out(_ text: String) {
    FileHandle.standardOutput.write((text + "\n").data(using: .utf8)!)
}

// ---- updates ----
// The app is a copy of the site made at build time. "Update App" compares the build this copy came from
// (Resources/build-info.json) with the commit named in the latest GitHub release, and opens the download if they differ.
func readBuildInfo() -> [String: Any] {
    guard let res = Bundle.main.resourceURL,
          let data = try? Data(contentsOf: res.appendingPathComponent("build-info.json")),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
    return obj
}

/// Calls `done` (on a background queue) with status "current", "available" or "error", and a detail text.
func checkLatest(_ done: @escaping (String, String) -> Void) {
    var req = URLRequest(url: releaseAPI)
    req.timeoutInterval = 15
    req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
    req.setValue("MultiportGamesApp", forHTTPHeaderField: "User-Agent")
    URLSession.shared.dataTask(with: req) { data, _, _ in
        guard let data = data else {
            done("error", "Could not reach GitHub. Check your internet connection.")
            return
        }
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let body = obj["body"] as? String,
              let range = body.range(of: "[0-9a-f]{40}", options: .regularExpression) else {
            done("error", "The latest release could not be read.")
            return
        }
        let latest = String(body[range])
        let mine = readBuildInfo()["commit"] as? String
        done(mine == latest ? "current" : "available", String(latest.prefix(7)))
    }.resume()
}

let testMode = ProcessInfo.processInfo.environment["MPG_UPDATE_CHECK"] ?? ""
if testMode == "print" {      // used by the build workflow: run the check without a window
    let sem = DispatchSemaphore(value: 0)
    checkLatest { status, detail in
        out("update-check: {\"status\":\"\(status)\",\"detail\":\"\(detail)\"} build=\(readBuildInfo())")
        sem.signal()
    }
    sem.wait()
    exit(0)
}

// ---- app ----
final class AppController: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var webView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        buildWindow()
        NSApp.activate(ignoringOtherApps: true)
        if testMode == "show" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.updateApp() }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func buildWindow() {
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let w = min(1280, screen.width - 80)
        let h = min(820, screen.height - 80)
        let rect = NSRect(x: screen.midX - w / 2, y: screen.midY - h / 2, width: w, height: h)
        window = NSWindow(contentRect: rect,
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Multiport Games"
        window.minSize = NSSize(width: 720, height: 480)
        window.isReleasedWhenClosed = false

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "mpgApp")   // the page's "Update App" menu item talks to the app through this
        config.mediaTypesRequiringUserActionForPlayback = []
        // Use less memory: don't keep pages you have left in the web view's back/forward page cache (each game page holds
        // canvases and audio). Uses a private WebKit setting, so only if this macOS version has it.
        if config.preferences.responds(to: NSSelectorFromString("_setUsesPageCache:")) {
            config.preferences.setValue(false, forKey: "usesPageCache")
        }
        let resources = Bundle.main.resourceURL
        let siteDir = resources?.appendingPathComponent("site")
        let haveSite = siteDir.map { FileManager.default.fileExists(atPath: $0.appendingPathComponent("index.html").path) } ?? false
        if haveSite, let resources = resources {
            // Pages loaded from files need to read the other bundled files (language files, the AI finder index).
            config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
            config.setValue(true, forKey: "allowUniversalAccessFromFileURLs")
            if let shim = try? String(contentsOf: resources.appendingPathComponent("app-shim.js"), encoding: .utf8) {
                config.userContentController.addUserScript(
                    WKUserScript(source: shim, injectionTime: .atDocumentStart, forMainFrameOnly: false))
            }
        }
        webView = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        window.contentView = webView

        if haveSite, let siteDir = siteDir {
            webView.loadFileURL(siteDir.appendingPathComponent("index.html"), allowingReadAccessTo: siteDir)
        } else {
            webView.load(URLRequest(url: liveURL))
        }
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
    }

    // ---- menu bar ----
    @discardableResult
    func add(_ menu: NSMenu, _ title: String, _ action: Selector?, _ key: String = "",
             _ mods: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = mods
        item.target = target
        menu.addItem(item)
        return item
    }

    func topMenu(_ main: NSMenu, _ title: String) -> NSMenu {
        let holder = NSMenuItem()
        let menu = NSMenu(title: title)
        holder.submenu = menu
        main.addItem(holder)
        return menu
    }

    func buildMenu() {
        let main = NSMenu()
        let name = "Multiport Games"

        let appMenu = topMenu(main, name)
        add(appMenu, "About \(name)", #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
        add(appMenu, "Update App\u{2026}", #selector(AppController.updateApp), "u", target: self)
        appMenu.addItem(.separator())
        add(appMenu, "Hide \(name)", #selector(NSApplication.hide(_:)), "h")
        add(appMenu, "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
        appMenu.addItem(.separator())
        add(appMenu, "Quit \(name)", #selector(NSApplication.terminate(_:)), "q")

        let edit = topMenu(main, "Edit")
        add(edit, "Undo", Selector(("undo:")), "z")
        add(edit, "Redo", Selector(("redo:")), "z", [.command, .shift])
        edit.addItem(.separator())
        add(edit, "Cut", #selector(NSText.cut(_:)), "x")
        add(edit, "Copy", #selector(NSText.copy(_:)), "c")
        add(edit, "Paste", #selector(NSText.paste(_:)), "v")
        add(edit, "Select All", #selector(NSText.selectAll(_:)), "a")

        let view = topMenu(main, "View")
        add(view, "Reload", Selector(("reload:")), "r")
        add(view, "Back", Selector(("goBack:")), "[")
        add(view, "Forward", Selector(("goForward:")), "]")
        view.addItem(.separator())
        add(view, "Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])

        let windowMenu = topMenu(main, "Window")
        add(windowMenu, "Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")
        add(windowMenu, "Zoom", #selector(NSWindow.performZoom(_:)))

        let help = topMenu(main, "Help")
        add(help, "Update App\u{2026}", #selector(AppController.updateApp), "", [], target: self)

        NSApp.mainMenu = main
        NSApp.helpMenu = help
        NSApp.windowsMenu = windowMenu
    }

    @objc func updateApp() {
        checkLatest { status, detail in
            DispatchQueue.main.async {
                let alert = NSAlert()
                switch status {
                case "current":
                    alert.messageText = "Multiport Games is up to date"
                    alert.informativeText = "You have the newest version of the app."
                    alert.addButton(withTitle: "OK")
                case "available":
                    alert.messageText = "A new version is available"
                    alert.informativeText = "Download it, open the disk image, drag Multiport Games into Applications, and choose Replace. The new version has the latest games."
                    alert.addButton(withTitle: "Download Update")
                    alert.addButton(withTitle: "Not Now")
                default:
                    alert.messageText = "Could not check for updates"
                    alert.informativeText = detail
                    alert.addButton(withTitle: "OK")
                }
                NSApp.activate(ignoringOtherApps: true)
                let answer = alert.runModal()
                if status == "available" && answer == .alertFirstButtonReturn {
                    NSWorkspace.shared.open(downloadURL)
                }
            }
        }
    }

    // ---- web view behaviour ----
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if (message.body as? String) == "update" { updateApp() }
    }

    // Links that want a new tab/window open in this window (there are no tabs).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil { webView.load(navigationAction.request) }
        return nil
    }

    // alert() and confirm() do nothing in a web view unless the app shows them.
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
}

let app = NSApplication.shared
let controller = AppController()
app.delegate = controller
app.setActivationPolicy(.regular)
app.run()
