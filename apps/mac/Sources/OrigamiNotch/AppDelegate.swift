import AppKit
import ApplicationServices
import Carbon.HIToolbox

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var notch: NotchController!
    private var hotKeys: [HotKey] = []
    private var hotKeyProblems: [String] = []
    private var statusItem: NSStatusItem!

    func applicationDidFinishLaunching(_ notification: Notification) {
        notch = NotchController()
        register(kVK_Space, Config.shortcutLabel) { [weak self] in self?.notch.toggle() }
        register(kVK_ANSI_X, Config.selectShortcutLabel) { [weak self] in self?.notch.selectOnScreen() }

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = NSImage(systemSymbolName: "rectangle.topthird.inset.filled", accessibilityDescription: "Origami")
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        // For checking without the shortcut: `--open` opens the panel at launch and logs what it shows;
        // `--make "what"` then makes an app from what's used by default and logs it until it's done.
        let args = CommandLine.arguments
        if args.contains("--open") || args.contains("--make") {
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
        add(menu, "Select on Screen  \(Config.selectShortcutLabel)", #selector(select))
        for problem in hotKeyProblems {
            let item = NSMenuItem(title: problem, action: nil, keyEquivalent: "")
            item.isEnabled = false
            menu.addItem(item)
        }
        menu.addItem(.separator())
        if !AXIsProcessTrusted() { add(menu, "Allow Reading Windows…", #selector(openAccessibilitySettings)) }
        if !CGPreflightScreenCaptureAccess() { add(menu, "Allow Seeing Selections…", #selector(openScreenRecordingSettings)) }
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
    @objc private func select() { notch.selectOnScreen() }
    @objc private func signIn() { notch.startSignIn() }
    @objc private func reload() { notch.reload() }

    @objc private func openAccessibilitySettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }

    @objc private func openScreenRecordingSettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")!)
    }
}
