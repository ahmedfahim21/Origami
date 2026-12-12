import AppKit
import ApplicationServices

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var notch: NotchController!
    private var hotKey: HotKey?
    private var hotKeyProblem: String?
    private var statusItem: NSStatusItem!

    func applicationDidFinishLaunching(_ notification: Notification) {
        notch = NotchController()
        do {
            hotKey = try HotKey { [weak self] in self?.notch.toggle() }
        } catch {
            hotKeyProblem = String(describing: error)
            log("Origami: \(error)")
        }

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = NSImage(systemSymbolName: "rectangle.topthird.inset.filled", accessibilityDescription: "Origami")
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        // `--open` opens the panel at launch, for checking it without pressing the shortcut.
        if CommandLine.arguments.contains("--open") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.notch.open() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.notch.logState() }
        }

        // Asks once; macOS shows its own prompt that leads to System Settings.
        if !AXIsProcessTrusted() {
            AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary)
        }
    }

    // Rebuilt each time it opens, so it only offers what works right now.
    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let open = NSMenuItem(title: notch.isOpen ? "Close Origami" : "Open Origami", action: #selector(toggle), keyEquivalent: "")
        open.target = self
        menu.addItem(open)
        if let hotKeyProblem {
            let item = NSMenuItem(title: hotKeyProblem, action: nil, keyEquivalent: "")
            item.isEnabled = false
            menu.addItem(item)
        } else {
            let item = NSMenuItem(title: "Shortcut: \(Config.shortcutLabel)", action: nil, keyEquivalent: "")
            item.isEnabled = false
            menu.addItem(item)
        }
        menu.addItem(.separator())
        if !AXIsProcessTrusted() {
            let allow = NSMenuItem(title: "Allow Reading Windows…", action: #selector(openAccessibilitySettings), keyEquivalent: "")
            allow.target = self
            menu.addItem(allow)
        }
        let signIn = NSMenuItem(title: "Sign In…", action: #selector(signIn), keyEquivalent: "")
        signIn.target = self
        menu.addItem(signIn)
        let reload = NSMenuItem(title: "Reload", action: #selector(reload), keyEquivalent: "r")
        reload.target = self
        menu.addItem(reload)
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Origami", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    @objc private func toggle() { notch.toggle() }
    @objc private func signIn() { notch.startSignIn() }
    @objc private func reload() { notch.reload() }

    @objc private func openAccessibilitySettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }
}
