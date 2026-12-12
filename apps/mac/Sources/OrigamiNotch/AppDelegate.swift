import AppKit
import ApplicationServices
import Combine
import Carbon.HIToolbox

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var notch: NotchController!
    private var hotKeys: [HotKey] = []
    private var hotKeyProblems: [String] = []
    private var progress: AnyCancellable?
    private var statusItem: NSStatusItem!
    private var talkKeys: TalkKeys!

    func applicationDidFinishLaunching(_ notification: Notification) {
        notch = NotchController()
        talkKeys = TalkKeys { [weak self] in self?.notch.talk($0) }
        // A shortcut starts with the same two keys as talking: it wins, and the hold isn't talk.
        register(kVK_Space, Config.shortcutLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.toggle() }
        register(kVK_ANSI_F, Config.pointLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.togglePoint() }
        register(kVK_ANSI_X, Config.selectShortcutLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.selectOnScreen() }

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = NSImage(systemSymbolName: "rectangle.topthird.inset.filled", accessibilityDescription: "Origami")
        progress = notch.model.$phase.combineLatest(notch.model.$question, notch.model.$changing)
            .sink { [weak self] phase, question, changing in
                let symbol: String
                let hint: String
                if changing || phase == .working {
                    symbol = "hourglass"
                    hint = "Origami is working"
                } else if question != nil {
                    symbol = "questionmark.bubble"
                    hint = "Origami needs your input"
                } else if phase == .showing {
                    symbol = "checkmark.circle"
                    hint = "Your app is ready"
                } else if case .failed = phase {
                    symbol = "exclamationmark.triangle"
                    hint = "Origami needs attention"
                } else {
                    symbol = "rectangle.topthird.inset.filled"
                    hint = "Origami"
                }
                self?.statusItem.button?.image = NSImage(systemSymbolName: symbol, accessibilityDescription: hint)
                self?.statusItem.button?.toolTip = "\(hint)  \(Config.shortcutLabel)"
            }
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        // For checking without the shortcut: `--open` opens the panel at launch and logs what it shows;
        // `--make "what"` then makes an app from what's used by default and logs it until it's done.
        let args = CommandLine.arguments
        if args.contains("--open") || args.contains("--make") || args.contains("--hear") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.notch.open() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.notch.logState() }
        }
        if let i = args.firstIndex(of: "--make") {
            let goal = i + 1 < args.count ? args[i + 1] : ""
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
                guard let self else { return }
                self.notch.model.goal = goal
                self.notch.model.make()
                self.notch.logState()
            }
        }

        // `--hear clip.wav` sends a recording as if it had been said while holding ⌃⌥.
        if let i = args.firstIndex(of: "--hear"), i + 1 < args.count {
            let path = args[i + 1]
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
                guard let self else { return }
                guard let clip = FileManager.default.contents(atPath: path) else {
                    log("Origami: --hear couldn't read \(path)")
                    return
                }
                self.notch.model.hearing(clip)
                self.notch.logState()
            }
        }

        // Asks once; macOS shows its own prompt that leads to System Settings.
        if !AXIsProcessTrusted() {
            AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary)
        }
    }

    private func register(_ key: Int, _ label: String, action: @escaping () -> Void) {
        do {
            hotKeys.append(try HotKey(keyCode: key, modifiers: controlKey | optionKey, label: label) { MainActor.assumeIsolated(action) })
        } catch {
            hotKeyProblems.append(String(describing: error))
            log("Origami: \(error)")
        }
    }

    // Rebuilt each time it opens, so it only offers what works right now.
    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        add(menu, notch.isOpen ? "Close Origami" : "Open Origami  \(Config.shortcutLabel)", #selector(toggle))
        if notch.model.canPoint { add(menu, "Find on Screen  \(Config.pointLabel)", #selector(point)) }
        if !notch.model.pointing && notch.model.phase != .working && !notch.model.changing && !notch.model.readingScreen { add(menu, "Select on Screen  \(Config.selectShortcutLabel)", #selector(select)) }
        let talkHint = NSMenuItem(title: "Talk: hold \(Config.talkLabel), let go to make", action: nil, keyEquivalent: "")
        talkHint.isEnabled = false
        menu.addItem(talkHint)
        for problem in hotKeyProblems {
            let item = NSMenuItem(title: problem, action: nil, keyEquivalent: "")
            item.isEnabled = false
            menu.addItem(item)
        }
        menu.addItem(.separator())
        if !AXIsProcessTrusted() { add(menu, "Allow Reading Windows…", #selector(openAccessibilitySettings)) }
        if !CGPreflightScreenCaptureAccess() {
            add(menu, "Allow Screen Capture…", #selector(requestScreenCapture))
            add(menu, "Show Origami in Finder", #selector(revealApp))
        }
        if notch.model.account == .signedOut { add(menu, "Sign In…", #selector(signIn)) }
        add(menu, "Reload", #selector(reload), key: "r")
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Origami", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    private func add(_ menu: NSMenu, _ title: String, _ action: Selector, key: String = "") {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        menu.addItem(item)
    }

    @objc private func toggle() { notch.toggle() }
    @objc private func point() { notch.togglePoint() }
    @objc private func select() { notch.selectOnScreen() }
    @objc private func signIn() { notch.startSignIn() }
    @objc private func reload() { notch.reload() }

    @objc private func openAccessibilitySettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }

    @objc private func requestScreenCapture() {
        NSApp.activate()
        if !ScreenAccess.request() { ScreenAccess.showSetup() }
    }

    @objc private func revealApp() {
        NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL])
    }
}
