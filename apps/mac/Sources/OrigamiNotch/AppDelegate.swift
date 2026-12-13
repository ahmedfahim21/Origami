import AppKit
import ApplicationServices
import Combine
import Carbon.HIToolbox

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var notch: NotchController!
    private var hotKeys: [HotKey] = []
    private var hotKeyProblems: [String] = []
    private var hintTimer: Timer?
    private var checkingTitles = false
    private var hint: Suggestions.Hint?
    private var suggestEnabled: Bool { UserDefaults.standard.bool(forKey: "suggestFromTitles") }

    private var canSuggest: Bool {
        let m = notch.model
        return suggestEnabled && !notch.isOpen && m.account == .signedIn && m.phase == .asking &&
            m.canStartWidget && m.goal.isEmpty && m.question == nil && !m.readingScreen &&
            NSWorkspace.shared.frontmostApplication?.processIdentifier != ProcessInfo.processInfo.processIdentifier
    }

    private func updateHint(_ next: Suggestions.Hint?) {
        hint = next
        statusItem.button?.title = next.map { "  " + $0.action.label } ?? ""
        statusItem.length = next == nil ? NSStatusItem.squareLength : NSStatusItem.variableLength
    }

    private func checkTitles() {
        guard canSuggest else { updateHint(nil); return }
        guard !checkingTitles else { return }
        checkingTitles = true
        let front = NSWorkspace.shared.frontmostApplication
        notch.reader.titles(front: front) { [weak self] names in
            guard let self else { return }
            self.checkingTitles = false
            self.updateHint(self.canSuggest && front == NSWorkspace.shared.frontmostApplication ? Suggestions.ambient(names) : nil)
        }
    }

    @objc private func toggleHints() {
        UserDefaults.standard.set(!suggestEnabled, forKey: "suggestFromTitles")
        scheduleHints()
    }

    private func scheduleHints() {
        hintTimer?.invalidate()
        updateHint(nil)
        guard suggestEnabled else { return }
        checkTitles()
        hintTimer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.checkTitles() }
        }
        hintTimer?.tolerance = 3
    }

    @objc private func useHint() {
        guard let hint, canSuggest else { return }
        updateHint(nil)
        notch.reviewSuggestion(hint)
    }

    private var progress: AnyCancellable?
    private var statusItem: NSStatusItem!
    private var pendingWidgets: [String] = []

    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls {
            guard let ticket = NotchModel.widgetTicket(url) else { continue }
            if let notch { notch.model.requestWidget(ticket) }
            else { pendingWidgets.append(ticket) }
        }
    }

    private var talkKeys: TalkKeys!

    // A second launch from Finder or Spotlight should reveal the app even
    // when only the menu bar item is running. Never capture Finder on reopen.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows visible: Bool) -> Bool {
        guard let notch, !visible, !notch.isOpen else { return true }
        if let session = notch.workspaces.sessions.last {
            session.present()
        } else if !notch.workspaces.showLibrary() {
            notch.open(reading: false)
        }
        return false
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        CardWindows.shared.restore()
        notch = NotchController()
        for ticket in pendingWidgets { notch.model.requestWidget(ticket) }
        pendingWidgets.removeAll()
        NSApp.servicesProvider = self
        talkKeys = TalkKeys { [weak self] in self?.notch.talk($0) }
        // A shortcut starts with the same two keys as talking: it wins, and the hold isn't talk.
        register(kVK_Space, Config.shortcutLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.toggle(byKeyboard: true) }
        register(kVK_ANSI_C, Config.collectLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.toggleCollection() }
        register(kVK_ANSI_W, Config.widgetLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.newWidget() }
        register(kVK_ANSI_X, Config.selectShortcutLabel) { [weak self] in self?.talkKeys.shortcutFired(); self?.notch.selectOnScreen() }

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        progress = notch.model.$phase.combineLatest(notch.model.$question, notch.model.$changing)
            .sink { [weak self] phase, question, changing in
                let symbol: String?
                let hint: String
                if changing || phase == .working {
                    symbol = "hourglass"
                    hint = "Origami is working"
                } else if question != nil {
                    symbol = "questionmark"
                    hint = "Origami needs your input"
                } else if phase == .showing {
                    symbol = "checkmark"
                    hint = "Your app is ready"
                } else if case .failed = phase {
                    symbol = "exclamationmark"
                    hint = "Origami needs attention"
                } else {
                    symbol = nil
                    hint = "Origami"
                }
                self?.statusItem.button?.image = Ori.menuIcon(status: symbol)
                self?.statusItem.button?.setAccessibilityLabel(hint)
                self?.statusItem.button?.toolTip = "\(hint)  \(Config.shortcutLabel)"
            }
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu
        statusItem.button?.imagePosition = .imageLeading
        scheduleHints()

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

        // Ask for access from explicit commands, never on every launch.
        log("Origami: access at launch accessibility=\(AXIsProcessTrusted()) screen=\(CGPreflightScreenCaptureAccess()) bundle=\(Bundle.main.bundlePath)")
    }

    func applicationWillTerminate(_ notification: Notification) {
        CardWindows.shared.prepareToQuit()
    }

    @objc private func revealWidgets() { CardWindows.shared.showAll() }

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
        if notch.model.account == .signedIn {
            add(menu, "Open Workspace", #selector(openWorkspace))
            for session in notch.workspaces.sessions {
                let item = NSMenuItem(title: "Show " + session.title, action: #selector(showWorkspace(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = session
                menu.addItem(item)
            }
            menu.addItem(.separator())
        }
        if !notch.isOpen && notch.model.hasDraft && notch.model.phase == .asking && !notch.model.readingScreen && !notch.model.adding && notch.model.question == nil {
            add(menu, "Continue draft", #selector(continueDraft))
            add(menu, "Discard draft", #selector(discardDraft))
        }
        if let hint, canSuggest { add(menu, "\(hint.action.label) · Review \(hint.titles.count) sources…", #selector(useHint)) }
        if !notch.isOpen && notch.model.account == .signedIn && notch.model.phase == .asking && !notch.model.readingScreen {
            for recent in notch.model.recent.prefix(3) {
                add(menu, (recent.pending ? "Finish · " : "Resume ") + String(recent.title.prefix(46)), #selector(resumeRecent(_:)))
                menu.items.last?.representedObject = recent.id
            }
        }
        add(menu, notch.isOpen ? "Close Origami" : "Open Origami  \(Config.shortcutLabel)", #selector(toggle), mark: notch.isOpen ? nil : .create)
        if notch.model.canCollect {
            let back = notch.isOpen && notch.model.collecting
            add(menu, (back ? "Return to Create" : "Collect from Windows") + "  \(Config.collectLabel)",
                #selector(collect), mark: back ? .create : .collect)
        }
        if !notch.model.collecting && notch.model.phase != .working && !notch.model.changing && !notch.model.readingScreen { add(menu, "Select on Screen  \(Config.selectShortcutLabel)", #selector(select)) }
        if notch.model.canStartWidget {
            add(menu, "New Desktop Widget  \(Config.widgetLabel)", #selector(newWidget), mark: .widget)
        }
        if CardWindows.shared.count > 0 {
            add(menu, "Show Floating Windows (\(CardWindows.shared.count))", #selector(revealWidgets))
        }
        if NSPasteboard.general.availableType(from: [.string]) != nil {
            add(menu, "Checklist from Clipboard", #selector(clipboardList))
        }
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
        if !CGPreflightScreenCaptureAccess() { add(menu, "Allow Screen Capture…", #selector(requestScreenCapture)) }
        add(menu, "Suggest from Open Titles", #selector(toggleHints))
        menu.items.last?.state = suggestEnabled ? .on : .off
        menu.items.last?.toolTip = "Periodically match visible app window and browser tab titles locally. Review before sending."
        let updates = LiveUpdates.shared
        for appId in updates.settings.apps.sorted() {
            let name = notch.model.recent.first { $0.id == appId }?.title ??
                updates.settings.widgets.values.first(where: { $0.appId == appId })?.title ??
                updates.settings.watches[appId]?.first?.title ?? "Linked app"
            let item = NSMenuItem(title: "Updates · " + String(name.prefix(36)), action: nil, keyEquivalent: "")
            let choices = NSMenu()
            // No delegate on these child menus. Only the top-level menu is rebuilt.
            choices.addItem(withTitle: updates.status[appId] ?? "Waiting for first check", action: nil, keyEquivalent: "")
            if !updates.working.contains(appId) {
                add(choices, "Check now", #selector(checkNow(_:)))
                choices.items.last?.representedObject = appId
            }
            add(choices, "Stop updates and unlink", #selector(stopUpdates(_:)))
            choices.items.last?.representedObject = appId
            item.submenu = choices
            menu.addItem(item)
        }
        add(menu, "Origami Guide…", #selector(openGuide))
        add(menu, "Privacy Policy…", #selector(openPrivacy))
        add(menu, "Check Permissions…", #selector(checkPermissions))
        if !AXIsProcessTrusted() || !CGPreflightScreenCaptureAccess() {
            add(menu, "Show Origami in Finder", #selector(revealApp))
        }
        if notch.model.account == .signedOut { add(menu, "Sign In…", #selector(signIn)) }
        add(menu, "Reload", #selector(reload), key: "r")
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Origami", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    private func add(_ menu: NSMenu, _ title: String, _ action: Selector, key: String = "", mark: PaperIcon.Mark? = nil) {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        if let mark { item.image = PaperIcon.menuImages[mark] }
        menu.addItem(item)
    }

    @objc private func openGuide() { NSWorkspace.shared.open(Config.origin.appending(path: "docs")) }
    @objc private func openPrivacy() { NSWorkspace.shared.open(Config.origin.appending(path: "privacy")) }

    @objc private func checkNow(_ item: NSMenuItem) {
        if let id = item.representedObject as? String { LiveUpdates.shared.refresh(id, force: true) }
    }
    @objc private func stopUpdates(_ item: NSMenuItem) {
        if let id = item.representedObject as? String { LiveUpdates.shared.stop(id) }
    }

    @objc private func continueDraft() {
        notch.model.continueDraft()
        notch.open(reading: false)
    }
    @objc private func discardDraft() { notch.model.discardDraft() }

    @objc private func openWorkspace() {
        if notch.workspaces.showLibrary() { notch.close(why: "menu") }
    }

    @objc private func showWorkspace(_ sender: NSMenuItem) {
        (sender.representedObject as? WorkspaceWindow)?.present()
    }

    @objc private func resumeRecent(_ sender: NSMenuItem) {
        guard let item = notch.model.recent.first(where: { $0.id == sender.representedObject as? String }) else { return }
        notch.model.resume(item)
        if notch.model.notice != nil { notch.open(reading: false) }
    }

    @objc private func newWidget() { notch.newWidget() }

    @objc private func clipboardList() {
        do { try CardWindows.shared.makeList(NSPasteboard.general.string(forType: .string) ?? "") }
        catch { NSAlert(error: error).runModal() }
    }

    @objc func makeChecklist(_ pasteboard: NSPasteboard, userData: String?, error outError: AutoreleasingUnsafeMutablePointer<NSString?>) {
        do { try CardWindows.shared.makeList(pasteboard.string(forType: .string) ?? "") }
        catch { outError.pointee = error.localizedDescription as NSString }
    }

    @objc private func toggle() { notch.toggle(byKeyboard: false) }
    @objc private func collect() { notch.toggleCollection() }
    @objc private func select() { notch.selectOnScreen() }
    @objc private func signIn() { notch.startSignIn() }
    @objc private func reload() { notch.reload() }

    @objc private func openAccessibilitySettings() {
        guard !AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary) else { return }
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }

    @objc private func checkPermissions() {
        let accessibility = AXIsProcessTrusted()
        let screen = CGPreflightScreenCaptureAccess()
        log("Origami: access check accessibility=\(accessibility) screen=\(screen) bundle=\(Bundle.main.bundlePath)")
        let alert = NSAlert()
        alert.messageText = "Origami permissions"
        let help = accessibility && screen ? "Both permissions are active." :
            "If an enabled switch doesn’t match, quit and reopen Origami. If it still differs, remove the old entry in Settings and add this copy using the + button."
        alert.informativeText = """
        Accessibility   \(accessibility ? "Allowed" : "Unavailable")
        Screen capture   \(screen ? "Allowed" : "Unavailable")

        \(help)

        \(Bundle.main.bundlePath)
        """
        alert.addButton(withTitle: "Done")
        alert.addButton(withTitle: "Show in Finder")
        NSApp.activate()
        if alert.runModal() == .alertSecondButtonReturn { revealApp() }
    }

    @objc private func requestScreenCapture() {
        NSApp.activate()
        if !ScreenAccess.request() { ScreenAccess.showSetup() }
    }

    @objc private func revealApp() {
        NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL])
    }
}
