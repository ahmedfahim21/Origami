import AppKit
import WebKit
import SwiftUI

enum WorkspaceDestination {
    case library, saved(UUID), build([String: Any])

    var url: URL {
        switch self {
        case .library: Config.origin.appendingPathComponent("app")
        case .saved(let id): Config.origin.appendingPathComponent("app/apps/" + id.uuidString.lowercased())
        case .build: Config.origin.appendingPathComponent("app/from-mac")
        }
    }

    static func trusted(_ url: URL) -> Bool {
        url.scheme == Config.origin.scheme && url.host == Config.origin.host && url.port == Config.origin.port &&
        url.user == nil && url.password == nil
    }

    static func appID(_ url: URL) -> UUID? {
        guard trusted(url), url.pathComponents.count == 4, url.path.hasPrefix("/app/apps/") else { return nil }
        return UUID(uuidString: url.lastPathComponent)
    }

    static func reusableLibrary(_ url: URL, failed: Bool, closing: Bool) -> Bool {
        !failed && !closing && trusted(url) && url.path == library.url.path
    }

    static func allows(_ url: URL) -> Bool {
        trusted(url) && (["/app", "/app/settings", "/app/from-mac"].contains(url.path) || appID(url) != nil)
    }
}

/// WebKit may report a non-main source for the app's first load from an empty view.
/// Grant only the requested top-level GET once. This never grants access to the bridge.
struct WorkspaceNavigation {
    enum Decision { case allow, signIn, browser, reject }
    private(set) var pending: URL?

    mutating func begin(_ url: URL) { pending = url }
    mutating func finish() { pending = nil }

    mutating func decide(_ url: URL, method: String?, mainSource: Bool, mainTarget: Bool?,
                         type: WKNavigationType) -> Decision {
        if mainTarget == false { return .allow }
        if mainTarget == true, url == pending, type == .other, method == "GET", WorkspaceDestination.allows(url) {
            pending = nil
            return .allow
        }
        guard mainSource else { return .reject }
        if mainTarget == true, WorkspaceDestination.trusted(url) {
            if WorkspaceDestination.allows(url) || (url.path == "/auth/signout" && method == "POST") {
                return .allow
            }
            if ["/login", "/", ""].contains(url.path) { return .signIn }
        }
        guard ["https", "http"].contains(url.scheme),
              !WorkspaceDestination.trusted(url) || url.path != "/app/from-mac" else { return .reject }
        return .browser
    }
}

/// One in-memory selection, available only to its signed-in main frame.
/// Never write the selection, screenshots or session to a URL, defaults or a transfer store.
struct WorkspaceInput {
    let owner: String
    private var payload: [String: Any]?

    init(owner: String, destination: WorkspaceDestination) {
        self.owner = owner
        if case .build(let ask) = destination { payload = ask }
    }

    var hasSelection: Bool { payload != nil }

    mutating func take(owner: String, url: URL) throws -> [String: Any] {
        guard self.owner == owner, WorkspaceDestination.trusted(url), url.path == "/app/from-mac",
              let payload else { throw CocoaError(.fileReadNoPermission) }
        self.payload = nil
        return payload
    }
}

@MainActor final class WorkspaceWindows {
    private(set) weak var notch: NotchController?
    private(set) var sessions: [WorkspaceWindow] = []
    private(set) var owner: String?
    private var cascade = NSPoint.zero

    init(notch: NotchController) { self.notch = notch }

    func setAccount(_ id: String?) {
        guard owner != id else { return }
        owner = id
        for session in sessions { session.closeImmediately() }
    }

    // Only File > New Workspace explicitly asks for a second library.
    @discardableResult func showLibrary(search: Bool = false) -> Bool {
        if let library = sessions.first(where: { $0.isLibrary }) {
            library.present()
            if search { library.focusSearch() }
            return true
        }
        return open(.library)
    }

    @discardableResult func open(_ destination: WorkspaceDestination) -> Bool {
        guard let owner, notch?.model.account == .signedIn else { return false }
        if case .saved(let id) = destination, let existing = sessions.first(where: { $0.appID == id }) {
            existing.present()
            return true
        }
        let session = WorkspaceWindow(self, owner: owner, destination: destination)
        sessions.append(session)
        if sessions.count == 1 {
            NSApp.setActivationPolicy(.regular)
            installMenu()
        }
        if let window = session.window {
            if sessions.count == 1 { window.center() }
            cascade = window.cascadeTopLeft(from: sessions.count == 1 ? NSPoint(x: window.frame.minX, y: window.frame.maxY) : cascade)
        }
        session.present()
        return true
    }

    func closed(_ session: WorkspaceWindow) {
        sessions.removeAll { $0 === session }
        if sessions.isEmpty {
            NSApp.setActivationPolicy(.accessory)
            NSApp.mainMenu = nil
        }
    }

    func capture() {
        guard let notch else { return }
        if notch.model.phase == .showing && !notch.model.changing { notch.model.startOver() }
        notch.open()
    }

    private func installMenu() {
        let bar = NSMenu()
        func group(_ title: String, _ actions: [(String, String, String)]) {
            let item = NSMenuItem()
            bar.addItem(item)
            let menu = NSMenu(title: title)
            item.submenu = menu
            for (title, action, key) in actions {
                let command = menu.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
                if key.first?.isUppercase == true { command.keyEquivalentModifierMask = [.command, .shift] }
            }
            if title == "Window" { NSApp.windowsMenu = menu }
        }
        group("Origami", [("Hide Origami", "hide:", "h"), ("Quit Origami", "terminate:", "q")])
        group("File", [("New Workspace", "newWorkspace:", "n"), ("Close Window", "performClose:", "w")])
        group("Edit", [("Find Saved Tool…", "findSavedTool:", "k"), ("Undo","undo:","z"), ("Redo","redo:","Z"), ("Cut","cut:","x"), ("Copy","copy:","c"),
                       ("Paste","paste:","v"), ("Select All","selectAll:","a")])
        group("Window", [("Minimize","performMiniaturize:","m"), ("Zoom","performZoom:",""), ("Bring All to Front","arrangeInFront:","")])
        NSApp.mainMenu = bar
    }
}

@MainActor final class WorkspaceWindow: NSWindowController, NSWindowDelegate, NSToolbarDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    private weak var manager: WorkspaceWindows?
    private let web: WKWebView
    private var input: WorkspaceInput
    private var target: URL
    private var busy = false
    private var built = false
    private var canWidget = false
    private var closing = false
    private var failed = false
    private var timeout: Task<Void, Never>?
    private var policy = WorkspaceNavigation()
    private var opening: WKNavigation?
    private lazy var loading = NSHostingView(rootView: openingView())
    private let split = NSSplitViewController()
    private var sidebar: NSHostingController<WorkspaceSidebar>?
    private var sidebarItem: NSSplitViewItem?
    private var items: [String: NSToolbarItem] = [:]
    var title: String { window?.title ?? "Workspace" }
    var isLibrary: Bool { WorkspaceDestination.reusableLibrary(web.url ?? target, failed: failed, closing: closing) }
    var appID: UUID? { WorkspaceDestination.appID(web.url ?? target) }

    init(_ manager: WorkspaceWindows, owner: String, destination: WorkspaceDestination) {
        self.manager = manager
        input = WorkspaceInput(owner: owner, destination: destination)
        target = destination.url
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        web = WKWebView(frame: .zero, configuration: config)
        let frame = NSScreen.main?.visibleFrame.size ?? CGSize(width: 1240, height: 880)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1150, frame.width * 0.92), height: min(810, frame.height * 0.85)),
            styleMask: [.titled, .resizable, .miniaturizable, .closable], backing: .buffered, defer: false)
        super.init(window: window)
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.collectionBehavior = [.fullScreenPrimary, .managed]
        window.minSize = NSSize(width: 620, height: 480)
        window.title = target.path == "/app/from-mac" ? "Making your app" : "Origami"
        window.toolbarStyle = .unified
        let bar = Self.makeToolbar()
        bar.delegate = self
        bar.displayMode = .iconOnly
        let view = NSView()
        let content = NSViewController()
        content.view = view
        if input.hasSelection, let sources = manager.notch?.model.included, !sources.isEmpty {
            let panel = NSHostingController(rootView: WorkspaceSidebar(sources: sources.map(WorkspaceSource.init)))
            panel.sizingOptions = []
            let side = NSSplitViewItem(sidebarWithViewController: panel)
            side.minimumThickness = 192
            side.maximumThickness = 310
            side.preferredThicknessFraction = 0.22
            side.canCollapse = true
            split.addSplitViewItem(side)
            sidebar = panel
            sidebarItem = side
        }
        let center = NSSplitViewItem(viewController: content)
        center.minimumThickness = 420
        split.addSplitViewItem(center)
        let size = window.contentLayoutRect.size
        window.contentViewController = split
        window.toolbar = bar
        window.setContentSize(size)
        NotificationCenter.default.addObserver(self, selector: #selector(cardUpdated(_:)), name: LiveUpdates.updated, object: nil)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "origamiWorkspace")
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        loading.sizingOptions = []
        loading.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(loading)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.topAnchor.constraint(equalTo: view.topAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            loading.leadingAnchor.constraint(equalTo: view.leadingAnchor), loading.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            loading.topAnchor.constraint(equalTo: view.topAnchor), loading.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        loadPage()
    }

    required init?(coder: NSCoder) { nil }

    func present() {
        if window?.isMiniaturized == true { window?.deminiaturize(nil) }
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func openingView(error: String? = nil) -> WorkspaceOpening {
        WorkspaceOpening(selection: input.hasSelection,
                         needsSelection: target.path == "/app/from-mac" && !input.hasSelection,
                         error: error) { [weak self] in self?.loadPage() }
    }

    private func loadPage() {
        if target.path == "/app/from-mac" && !input.hasSelection {
            manager?.capture()
            closeImmediately()
            return
        }
        failed = false
        built = false
        busy = target.path == "/app/from-mac"
        loading.isHidden = false
        web.isHidden = true
        loading.rootView = openingView()
        updateToolbar()
        timeout?.cancel()
        timeout = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(30)) }
            catch { return }
            guard let self, self.opening != nil else { return }
            self.problem("Opening the workspace took too long. Check your connection and try again.")
        }
        policy.begin(target)
        opening = web.load(URLRequest(url: target))
        if opening == nil { problem("The workspace couldn’t start loading.") }
    }

    private func finishOpening() {
        timeout?.cancel()
        opening = nil
        policy.finish()
    }

    private func problem(_ reason: String) {
        guard !failed else { return }
        failed = true
        sidebar?.rootView.activity = input.hasSelection ? .local : .paused
        finishOpening()
        web.stopLoading()
        busy = false
        built = false
        log("Origami workspace: " + reason)
        web.isHidden = true
        loading.isHidden = false
        loading.rootView = openingView(error: reason)
        updateToolbar()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard !failed, opening == nil || opening === navigation else { return }
        revealWorkspace()
    }

    private func revealWorkspace() {
        guard !loading.isHidden else { return }
        finishOpening()
        loading.isHidden = true
        web.isHidden = false
        if !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            web.alphaValue = 0
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.16
                context.timingFunction = CAMediaTimingFunction(name: .easeOut)
                web.animator().alphaValue = 1
            }
        } else {
            web.alphaValue = 1
        }
        window?.makeFirstResponder(web)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard !failed, opening == nil || opening === navigation else { return }
        let failure = error as NSError
        if failure.domain == NSURLErrorDomain, failure.code == NSURLErrorCancelled {
            if opening != nil { problem("The workspace stopped loading before it opened.") }
            return
        }
        log("Origami workspace: navigation failed domain=\(failure.domain) code=\(failure.code)")
        problem(error.localizedDescription)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        problem("The workspace stopped responding. Reopen your saved app or select the sources again.")
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            decisionHandler(.cancel)
            problem("Origami couldn’t open this workspace (HTTP \(http.statusCode)).")
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        let mainTarget = action.targetFrame?.isMainFrame
        let mainSource = action.sourceFrame.isMainFrame
        let requested = mainTarget == true && url == policy.pending
        let decision = policy.decide(url, method: action.request.httpMethod, mainSource: mainSource,
                                     mainTarget: mainTarget, type: action.navigationType)
        if requested || decision == .reject {
            log("Origami workspace: navigation=\(decision) requested=\(requested) mainSource=\(mainSource) mainTarget=\(mainTarget == true)")
        }
        switch decision {
        case .allow: decisionHandler(.allow)
        case .signIn:
            finishOpening()
            decisionHandler(.cancel)
            manager?.notch?.workspaceSignedOut()
        case .browser:
            decisionHandler(.cancel)
            NSWorkspace.shared.open(url)
        case .reject:
            decisionHandler(.cancel)
            if requested { problem("Origami couldn’t verify the workspace address.") }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        guard !failed, message.frameInfo.isMainFrame, let frame = message.frameInfo.request.url,
              WorkspaceDestination.trusted(frame), let url = web.url, WorkspaceDestination.allows(url),
              let manager, manager.owner == input.owner, let notch = manager.notch, notch.model.account == .signedIn,
              let body = message.body as? [String: Any], let type = body["type"] as? String else {
            return replyHandler(nil, "This window is no longer connected to the original account.")
        }
        do {
            switch type {
            case "build":
                guard let owner = body["owner"] as? String else { throw CocoaError(.fileReadNoPermission) }
                let selection = try input.take(owner: owner, url: url)
                busy = true
                sidebar?.rootView.activity = .building(.now)
                revealWorkspace()
                return replyHandler(selection, nil)
            case "saved":
                guard let raw = body["id"] as? String, let id = UUID(uuidString: raw) else { throw CocoaError(.coderReadCorrupt) }
                target = WorkspaceDestination.saved(id).url
                notch.model.loadRecent()
                sidebar?.rootView.activity = .opening
                busy = false
            case "state":
                busy = body["busy"] as? Bool == true
                built = body["built"] as? Bool == true && appID != nil
                canWidget = body["widget"] as? Bool == true
                if let title = body["title"] as? String { window?.title = String(title.prefix(100)) }
                if url.path == "/app/from-mac" {
                    if let sidebar, !input.hasSelection, target.path == "/app/from-mac" {
                        sidebar.rootView.activity = sidebar.rootView.activity.updated(busy: busy)
                    }
                } else {
                    target = url
                    // The saved workspace brings its own app navigator.
                    if let sidebarItem {
                        split.removeSplitViewItem(sidebarItem)
                        self.sidebarItem = nil
                        sidebar = nil
                    }
                }
                updateToolbar()
            case "controlsSaved":
                guard let id = body["id"] as? String, let appID, UUID(uuidString: id) == appID else {
                    throw CocoaError(.fileReadNoPermission)
                }
                LiveUpdates.shared.controlsSaved(id)
            case "capture": manager.capture()
            case "card":
                guard let appID, built else { throw CocoaError(.fileReadNoPermission) }
                let card = try NotchModel.decodeCard(body)
                if let live = card.live, UUID(uuidString: live.appId) != appID { throw CocoaError(.fileReadNoPermission) }
                return replyHandler(try notch.model.deliver(card, to: body["destination"] as? String), nil)
            case "focus":
                guard let app = body["app"] as? String, !app.isEmpty else { throw CocoaError(.coderReadCorrupt) }
                let needles = [body["value"] as? String, body["quote"] as? String].compactMap { $0 }.filter { !$0.isEmpty }
                Pointing.point(app: app, title: body["title"] as? String, needles: needles, flavor: Flavor.of(title)) { [weak self] why in
                    self?.showError(CardDocument.DocumentError(message: why))
                }
            default: throw CocoaError(.coderReadCorrupt)
            }
            replyHandler(true, nil)
        } catch {
            log("Origami workspace: \(type) failed: \(error.localizedDescription)")
            replyHandler(nil, error.localizedDescription)
        }
    }

    private static let tools = [
        ("library", "Open Library", "books.vertical"), ("capture", "New from Mac", "plus"),
        ("file", "Import File", "doc.badge.plus"),
        ("sources", "Sources", "doc.text.magnifyingglass"), ("widget", "Desktop Widget", "widget.small"),
        ("share", "Share", "square.and.arrow.up"), ("pin", "Keep on Top", "pin"), ("browser", "Open in Browser", "safari")
    ]

    // AppKit mirrors insertions across toolbars with the same identifier.
    // Library and build windows have different sidebar and action indices.
    static func makeToolbar() -> NSToolbar {
        NSToolbar(identifier: NSToolbar.Identifier("OrigamiWorkspace-" + UUID().uuidString))
    }

    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        [.toggleSidebar, .sidebarTrackingSeparator, .flexibleSpace, .space] +
            Self.tools.map { NSToolbarItem.Identifier($0.0) }
    }

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        var ids: [NSToolbarItem.Identifier] = sidebar == nil ? [] : [.toggleSidebar, .sidebarTrackingSeparator]
        ids += [.flexibleSpace, .init("library"), .init("capture"), .init("file"), .space]
        if built {
            ids.append(.init("sources"))
            if canWidget { ids.append(.init("widget")) }
            ids += [.init("share"), .init("browser"), .space]
        }
        ids.append(.init("pin"))
        return ids
    }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier id: NSToolbarItem.Identifier, willBeInsertedIntoToolbar flag: Bool) -> NSToolbarItem? {
        guard let tool = Self.tools.first(where: { $0.0 == id.rawValue }) else { return nil }
        let item = NSToolbarItem(itemIdentifier: id)
        item.label = tool.1
        item.toolTip = tool.1
        item.image = NSImage(systemSymbolName: tool.2, accessibilityDescription: tool.1)
        if id.rawValue == "widget", let image = PaperIcon.menuImages[.widget] { item.image = image }
        item.target = self
        item.action = #selector(performTool(_:))
        if id.rawValue == "file", let image = item.image {
            let button = WorkspaceFileButton(image: image, target: self, action: #selector(importFile))
            button.bezelStyle = .toolbar
            button.registerForDraggedTypes([.fileURL])
            button.toolTip = "Choose a file or drop one here to review it in the notch"
            button.dropped = { [weak self] url in self?.manager?.notch?.importFromWorkspace(url) }
            item.view = button
        }
        item.autovalidates = false
        items[id.rawValue] = item
        return item
    }

    private func updateToolbar() {
        if let toolbar = window?.toolbar {
            let desired = toolbarDefaultItemIdentifiers(toolbar)
            // Apply removals back to front before inserting the newly available tools.
            for change in desired.difference(from: toolbar.items.map(\.itemIdentifier)) {
                switch change {
                case .remove(let i, let identifier, _):
                    items.removeValue(forKey: identifier.rawValue)
                    toolbar.removeItem(at: i)
                case .insert(let i, let identifier, _):
                    toolbar.insertItem(withItemIdentifier: identifier, at: i)
                }
            }
        }
        for name in ["sources","share","widget","browser"] {
            items[name]?.isEnabled = built && !busy && (name != "widget" || canWidget)
        }
        let pinned = window?.level == .floating
        items["pin"]?.image = NSImage(systemSymbolName: pinned ? "pin.fill" : "pin", accessibilityDescription: pinned ? "Stop Keeping Window on Top" : "Keep Window on Top")
        items["pin"]?.toolTip = pinned ? "Stop Keeping Window on Top" : "Keep Window on Top"
    }

    @objc private func importFile() { manager?.notch?.importFromWorkspace() }

    @objc func findSavedTool(_ sender: Any?) { manager?.showLibrary(search: true) }

    @objc private func cardUpdated(_ notification: Notification) {
        guard let card = notification.object as? DesktopCard,
              let id = card.live?.appId, let appID, UUID(uuidString: id) == appID,
              !closing, !failed else { return }
        // Invoke the workspace's existing revision check, which protects unsaved controls.
        web.evaluateJavaScript("window.dispatchEvent(new Event('origamiRevision'))") { _, error in
            if let error { log("Origami: workspace revision check failed: \(error.localizedDescription)") }
        }
    }

    func focusSearch() {
        window?.makeFirstResponder(web)
        web.evaluateJavaScript("""
            document.querySelector('[data-workspace-action="search"]')?.select()
            """) { _, error in
            if let error { log("Origami: library search focus failed: \(error.localizedDescription)") }
        }
    }

    @objc func newWorkspace(_ sender: Any?) { manager?.open(.library) }

    @objc private func performTool(_ sender: NSToolbarItem) {
        let name = sender.itemIdentifier.rawValue
        switch name {
        case "library": findSavedTool(nil)
        case "capture": manager?.capture()
        case "file": importFile()
        case "pin":
            window?.level = window?.level == .floating ? .normal : .floating
            updateToolbar()
        case "browser":
            if let appID { NSWorkspace.shared.open(WorkspaceDestination.saved(appID).url) }
        case "widget","sources","share":
            web.callAsyncJavaScript("""
                const button = document.querySelector('[data-workspace-action="' + command + '"]');
                if (!button || button.disabled) throw new Error('This action is unavailable.');
                button.click();
                """, arguments: ["command": name], in: nil, in: .page) { [weak self] result in
                    if case .failure(let error) = result { self?.showError(error) }
                }
        default: break
        }
    }

    private func showError(_ error: Error) {
        log("Origami workspace: \(error)")
        if let window { NSAlert(error: error).beginSheetModal(for: window) }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if closing { return false }
        if busy {
            let alert = NSAlert()
            alert.messageText = "Stop work and close this window?"
            alert.informativeText = "Closing now interrupts the current operation."
            alert.addButton(withTitle: "Keep Working")
            alert.addButton(withTitle: "Stop and Close")
            guard alert.runModal() == .alertSecondButtonReturn else { return false }
        }
        guard built && !failed else { return true }
        closing = true
        Task {
            do {
                _ = try await web.callAsyncJavaScript("await window.origamiFlush?.(); return true", arguments: [:], in: nil, contentWorld: .page)
                closeImmediately()
            } catch {
                closing = false
                showError(error)
            }
        }
        return false
    }

    func closeImmediately() { window?.close() }

    func windowWillClose(_ notification: Notification) {
        finishOpening()
        web.configuration.userContentController.removeScriptMessageHandler(forName: "origamiWorkspace", contentWorld: .page)
        web.stopLoading()
        NotificationCenter.default.removeObserver(self, name: LiveUpdates.updated, object: nil)
        web.navigationDelegate = nil
        web.uiDelegate = nil
        window?.delegate = nil
        manager?.closed(self)
    }
}

@MainActor private final class WorkspaceFileButton: NSButton {
    var dropped: ((URL) -> Void)?

    private func file(_ sender: NSDraggingInfo) -> URL? {
        guard let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL],
              urls.count == 1, let url = urls.first, FileSource.extensions.contains(url.pathExtension.lowercased()) else { return nil }
        return url
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        let accepted = file(sender) != nil
        highlight(accepted)
        return accepted ? .copy : []
    }

    override func draggingExited(_ sender: NSDraggingInfo?) { highlight(false) }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        highlight(false)
        guard let url = file(sender), let dropped else { return false }
        dropped(url)
        return true
    }
}
