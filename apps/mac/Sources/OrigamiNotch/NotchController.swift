import AppKit
import Combine
import SwiftUI
import WebKit
import UniformTypeIdentifiers

/// A borderless panel that can take the keyboard without making Origami the active app,
/// so the app the person was in stays where it was.
final class NotchPanel: NSPanel {
    var onCancel: (() -> Void)?

    init() {
        super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1)
        isOpaque = false
        backgroundColor = .clear
        animationBehavior = .none
        // The system shadow outlines even the edge touching the display on recent macOS.
        hasShadow = false
        isMovable = false
        hidesOnDeactivate = false
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    }

    // AppKit normally constrains a new window to the visible frame below the menu bar.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    override var canBecomeKey: Bool { true }
    override func cancelOperation(_ sender: Any?) { onCancel?() }
}

/// The panel's black shape: square top corners meet the notch, the bottom ones round off.
/// The native controls cover all of it; the app's web view sits in the middle.
final class NotchShape: NSView {
    let host: NSView
    let page: NSView
    /// Height of the header that wraps the camera.
    var top: CGFloat = 0 {
        didSet { layoutContent() }
    }

    init(host: NSView, page: NSView) {
        self.host = host
        self.page = page
        super.init(frame: .zero)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        layer?.masksToBounds = true
        layer?.maskedCorners = [.layerMinXMinYCorner, .layerMaxXMinYCorner]
        layer?.cornerRadius = 22
        addSubview(page)
        addSubview(host)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    private var layoutSize: CGSize?
    private var generation = 0
    private(set) var destination: NSRect?

    override func resizeSubviews(withOldSize oldSize: NSSize) {
        layoutContent()
    }

    private func layoutContent() {
        let size = layoutSize ?? bounds.size
        let frame = NSRect(x: bounds.midX - size.width / 2, y: bounds.maxY - size.height, width: size.width, height: size.height)
        host.frame = frame
        page.frame = Self.pageFrame(in: frame, top: top)
    }

    /// Lay out once at the destination. A top-centred mask reveals the contents without
    /// repeatedly resizing SwiftUI, the web page, or the window during the animation.
    func transition(to target: NSRect, from initial: CGSize, style: Motion.Style, duration: TimeInterval, closing: Bool = false, completion: (() -> Void)? = nil) {
        guard let window, let layer else { return }
        generation += 1
        let token = generation
        let visible = layer.mask?.presentation()?.bounds.size ?? (closing ? target.size : initial)
        let opacity = layer.mask?.presentation()?.opacity ?? (closing ? 1 : 0)
        let start = style == .grow ? visible : target.size
        let end = closing && style == .grow ? initial : target.size
        let envelope = CGSize(width: max(start.width, target.width), height: max(start.height, target.height))
        let canvas = NSRect(x: target.midX - envelope.width / 2, y: target.maxY - envelope.height, width: envelope.width, height: envelope.height)
        destination = closing ? nil : target
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        layoutSize = target.size
        // Bleed the top edge by one point so the menu bar hairline stays outside
        // the visible screen at both 1x and 2x. Keep the camera gap centred.
        let displayFrame = canvas.offsetBy(dx: 0, dy: 1)
        window.setFrame(displayFrame, display: false)
        layoutContent()
        layoutSubtreeIfNeeded()
        guard style != .instant else {
            layer.mask = nil
            layoutSize = nil
            completion?()
            return
        }

        let mask = CALayer()
        mask.backgroundColor = NSColor.black.cgColor
        mask.anchorPoint = CGPoint(x: 0.5, y: 1)
        mask.position = CGPoint(x: bounds.midX, y: bounds.maxY)
        mask.cornerRadius = layer.cornerRadius
        mask.maskedCorners = layer.maskedCorners
        mask.bounds = CGRect(origin: .zero, size: end)
        mask.opacity = closing && style == .fade ? 0 : 1
        layer.mask = mask
        let animation = CABasicAnimation(keyPath: style == .fade ? "opacity" : "bounds.size")
        if style == .fade {
            animation.fromValue = opacity
            animation.toValue = mask.opacity
        } else {
            animation.fromValue = NSValue(size: start)
            animation.toValue = NSValue(size: end)
        }
        animation.duration = duration
        animation.timingFunction = Motion.easeOut
        CATransaction.setCompletionBlock { [weak self] in
            MainActor.assumeIsolated {
                guard let self, self.generation == token else { return }
                if !closing && canvas != target { self.window?.setFrame(target.offsetBy(dx: 0, dy: 1), display: false) }
                self.layoutSize = nil
                completion?()
                self.layer?.mask = nil
                self.window?.invalidateShadow()
            }
        }
        mask.add(animation, forKey: "reveal")
    }

    /// Between the split header and the change box.
    static func pageFrame(in bounds: NSRect, top: CGFloat) -> NSRect {
        NSRect(x: bounds.minX, y: bounds.minY + NotchLayout.changeBar, width: bounds.width, height: max(0, bounds.height - top - NotchLayout.changeBar))
    }
}

@MainActor
final class NotchController: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let model = NotchModel()
    lazy var workspaces = WorkspaceWindows(notch: self)
    private let panel = NotchPanel()
    private let webView: WKWebView
    private var host: NSHostingView<NotchRoot>!
    private var shape: NotchShape!
    private var geometry = NotchGeometry.current()
    let reader = ScreenReader()
    private let picker = RegionPicker()
    private let signIn = SignIn()
    private let recorder = Recorder()
    private var watching: AnyCancellable?
    private var updatePending = false
    private var clickAway: Any?
    private var lastPhase: NotchModel.Phase = .asking
    private(set) var isOpen = false
    private var picking = false
    /// What the page should be told once it has loaded.
    private var pageReady = false
    private var queued: [(String, [String: Any])] = []
    /// Signed out at launch: the panel opens once to sign in.
    private var openedForSignIn = false

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // keeps the session cookie between launches
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(WeakHandler(self), name: "origami")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isInspectable = true // Safari ▸ Develop shows the page's console
        webView.setValue(false, forKey: "drawsBackground")
        webView.isHidden = true

        host = NSHostingView(rootView: root())
        shape = NotchShape(host: host, page: webView)
        shape.top = geometry.headerHeight
        panel.contentView = shape
        panel.onCancel = { [weak self] in self?.close(byKeyboard: true, why: "Esc") }

        model.addLocalWidget = { [weak self] card in
            guard CardWindows.shared.show(card) else { return false }
            self?.close(why: "desktop widget")
            return true
        }
        model.reviewCard = { [weak self] card, fromAccount in
            self?.close(why: "review on Mac")
            return CardWindows.shared.review(card, fromAccount: fromAccount)
        }
        model.showCard = { [weak self] card in
            guard CardWindows.shared.show(card, fromAccount: true) else { return false }
            self?.close(why: "desktop card")
            return true
        }
        LiveUpdates.shared.run = { [weak self] request in
            guard let self, self.pageReady, self.model.account == .signedIn else { throw URLError(.notConnectedToInternet) }
            let result: Any? = try await self.webView.callAsyncJavaScript("return await window.origami.sync(request)",
                arguments: ["request": request], in: nil, contentWorld: .page)
            guard let result, JSONSerialization.isValidJSONObject(result) else { throw CocoaError(.coderReadCorrupt) }
            return try JSONDecoder().decode(LiveUpdates.Reply.self, from: JSONSerialization.data(withJSONObject: result))
        }
        model.chooseFile = { [weak self] in self?.chooseFile() }
        model.presentWorkspace = { [weak self] destination in self?.workspaces.open(destination) == true }
        model.closeForWorkspace = { [weak self] in self?.close(why: "continuing in workspace") }
        model.callPage = { [weak self] js, args in self?.callPage(js, args) }
        watching = model.objectWillChange.sink { [weak self] _ in
            // A screen read publishes several fields together. Measure the finished update once.
            guard let self, !self.updatePending else { return }
            self.updatePending = true
            DispatchQueue.main.async { [weak self] in
                self?.updatePending = false
                self?.modelChanged()
            }
        }
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.screensChanged() }
        }
        load()
    }

    private func root() -> NotchRoot {
        NotchRoot(model: model, geometry: geometry, actions: NotchActions(
            close: { [weak self] in self?.close(why: "close button") },
            closeByKey: { [weak self] in self?.close(byKeyboard: true, why: "key") },
            selectOnScreen: { [weak self] in self?.selectOnScreen() },
            addFromScreen: { [weak self] in
                guard let self else { return }
                self.model.beginAdding()
                self.readScreen(front: NSWorkspace.shared.frontmostApplication)
            },
            newApp: { [weak self] in
                guard let self else { return }
                self.model.startOver()
                self.model.loadRecent()
                self.readScreen(front: NSWorkspace.shared.frontmostApplication, keepShots: false)
            },
            signIn: { [weak self] in self?.startSignIn() },
            reload: { [weak self] in self?.reload() },
            togglePoint: { [weak self] in self?.togglePoint() },
            find: { [weak self] in self?.find($0) },
            refreshPoint: { [weak self] in self?.readWindows() }
        ))
    }

    private func screensChanged() {
        geometry = NotchGeometry.current()
        shape.top = geometry.headerHeight
        host.rootView = root()
        if isOpen { shape.transition(to: targetFrame(), from: panel.frame.size, style: .instant, duration: 0) }
    }

    // MARK: Size

    private var showingApp: Bool { model.widgetDraft == nil && !model.pointing && model.phase == .showing && model.account == .signedIn }

    /// The app at full size; everything else as tall as its content.
    private func targetFrame() -> NSRect {
        if showingApp { return geometry.open }
        host.layoutSubtreeIfNeeded()
        let height = min(host.fittingSize.height, geometry.open.height)
        return geometry.frame(for: NSSize(width: min(NotchLayout.compactWidth, geometry.open.width), height: height))
    }

    private func modelChanged() {
        webView.isHidden = !showingApp
        if model.phase != lastPhase {
            lastPhase = model.phase
            if showingApp { panel.makeFirstResponder(webView) }
        }
        guard isOpen else { return }
        let target = targetFrame()
        guard target != shape.destination else { return }
        shape.transition(to: target, from: panel.frame.size, style: Motion.reduceMotion ? .instant : .grow, duration: Motion.resizeDuration)
    }

    // MARK: Open and close

    func reviewSuggestion(_ hint: Suggestions.Hint) {
        guard !isOpen, model.phase == .asking, model.account == .signedIn else { return }
        let front = NSWorkspace.shared.frontmostApplication
        open(reading: false)
        model.startReading()
        reader.read(front: front) { [weak self] context in
            guard let self else { return }
            self.model.screenRead(context)
            if self.isOpen && self.model.account == .signedIn { self.model.prepare(hint) }
        }
    }

    func toggle(byKeyboard: Bool) {
        isOpen ? close(byKeyboard: byKeyboard, why: byKeyboard ? "shortcut" : "menu") : open(byKeyboard: byKeyboard)
    }

    /// Opens from the notch. Reads the screen again unless an app is being made or shown.
    func open(reading: Bool = true, byKeyboard: Bool = false) {
        guard !isOpen else { return }
        log("Origami: opening (\(byKeyboard ? "keyboard" : "animated"))")
        isOpen = true
        if reading && !model.pointing && model.question == nil && model.phase == .asking && model.account == .signedIn && !model.adding {
            model.loadRecent()
            readScreen(front: NSWorkspace.shared.frontmostApplication)
        }
        let target = targetFrame()
        let style = Motion.style(byKeyboard: byKeyboard, reduceMotion: Motion.reduceMotion)
        panel.ignoresMouseEvents = false
        shape.transition(to: target, from: geometry.notch.size, style: style, duration: style == .fade ? Motion.fadeDuration : Motion.openDuration)
        panel.orderFrontRegardless()
        panel.makeKey()
        // A click in any other app closes the panel; whatever is being made carries on.
        clickAway = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, !self.picking, !self.model.pinned else { return }
                self.close(why: "clicked in another app")
            }
        }
    }

    /// Closes back into the notch, the way it came out.
    func close(byKeyboard: Bool = false, why: String = "closed") {
        guard isOpen else { return }
        log("Origami: closing (\(why))")
        if why == "clicked in another app" || why == "shortcut" || why == "menu" { model.rememberDraft() }
        isOpen = false
        fileRead?.cancel()
        fileRead = nil
        model.readingFile = false
        stopWatchingClicks()
        panel.ignoresMouseEvents = true
        let style = Motion.style(byKeyboard: byKeyboard, reduceMotion: Motion.reduceMotion)
        let target = shape.destination ?? panel.frame
        shape.transition(to: target, from: geometry.notch.size, style: style,
                         duration: style == .fade ? Motion.fadeDuration : Motion.closeDuration, closing: true) { [weak self] in
            guard let self, !self.isOpen else { return }
            self.panel.orderOut(nil)
            self.model.point = nil
            self.model.widgetDraft = nil
            self.model.cancelWidget = {}
        }
    }

    private func stopWatchingClicks() {
        if let clickAway { NSEvent.removeMonitor(clickAway) }
        clickAway = nil
    }

    private func readScreen(front: NSRunningApplication?, keepShots: Bool = true) {
        model.startReading()
        reader.read(front: front) { [weak self] ctx in self?.model.screenRead(ctx, keepShots: keepShots) }
    }

    func newWidget() {
        guard !picking, model.canStartWidget else { return }
        if isOpen {
            model.beginWidget()
            return
        }
        let front = NSWorkspace.shared.frontmostApplication
        let draft = WidgetDraft(loading: true)
        model.cancelWidget = { [weak self] in self?.close(byKeyboard: true, why: "widget cancelled") }
        model.widgetDraft = draft
        open(reading: false, byKeyboard: true)
        reader.selection(front: front) { [weak self] text in
            guard let self, self.model.widgetDraft?.id == draft.id else { return }
            self.model.widgetDraft = WidgetDraft(text: text ?? "")
        }
    }

    func togglePoint() {
        guard model.canPoint, !picking else { return }
        // During a close animation Point is still visible until the mask finishes.
        if model.pointing && isOpen {
            model.point = nil
            if model.phase == .showing { panel.makeFirstResponder(webView) }
            if model.phase == .asking && model.account == .signedIn && !model.readingScreen && model.sources.isEmpty {
                model.loadRecent()
                readScreen(front: NSWorkspace.shared.frontmostApplication)
            }
        } else {
            readWindows()
            if !isOpen { open(reading: false, byKeyboard: true) }
        }
    }

    func importFromWorkspace(_ file: URL? = nil) {
        if model.phase == .showing && !model.changing { model.startOver() }
        guard model.account == .signedIn, model.phase == .asking, !model.pointing,
              !picking, !model.readingScreen, !model.readingFile, model.widgetDraft == nil else {
            alert("Finish the current request", "Return to Make in the notch, then choose your file.")
            return
        }
        open(reading: false)
        if let file { reviewFile(file) } else { chooseFile() }
    }

    private func chooseFile() {
        guard isOpen, !picking, !model.readingScreen, !model.readingFile, model.phase == .asking else { return }
        let picker = NSOpenPanel()
        picker.allowedContentTypes = FileSource.extensions.compactMap { UTType(filenameExtension: $0) }
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = false
        picker.message = "Review extracted text before sending. PDF, text, Markdown, CSV or TSV."
        picker.prompt = "Review"
        picking = true
        NSApp.activate(ignoringOtherApps: true)
        picker.begin { [weak self] response in
            guard let self else { return }
            self.picking = false
            guard self.isOpen else { return }
            self.panel.makeKey()
            guard response == .OK, let url = picker.url else { return }
            self.reviewFile(url)
        }
    }

    private func reviewFile(_ url: URL) {
        model.readingFile = true
        fileRead = Task {
            let job = Task.detached(priority: .userInitiated) { try FileSource.read(url) }
            let result = await withTaskCancellationHandler(operation: { await job.result }, onCancel: { job.cancel() })
            guard !Task.isCancelled else { return }
            self.fileRead = nil
            self.model.receiveFile(result)
        }
    }
    private var fileRead: Task<Void, Never>?

    private func readWindows() {
        let search = WindowSearch(query: model.point?.query ?? "", filter: model.point?.filter ?? .text, collected: model.point?.collected ?? [])
        model.point = search
        reader.read(front: NSWorkspace.shared.frontmostApplication, windowsOnly: true) { [weak self] context in
            guard let self, self.model.point?.id == search.id else { return }
            self.model.point?.receive(context)
        }
    }

    private func find(_ match: WindowSearch.Match) {
        close(byKeyboard: true, why: "point")
        Pointing.point(app: match.window.app, title: match.window.title, needles: [match.hit], flavor: .mint, anchor: match.line) { [weak self] why in
            self?.alert("Couldn’t point to the text", why)
        }
    }

    // MARK: Talking

    /// Hold ⌃⌥ to talk, let go to make it: the panel opens at once (it was asked for from the
    /// keyboard), the words fill the ask as they're heard, and letting go makes the app.
    func talk(_ action: TalkTrigger.Action) {
        switch action {
        case .none:
            return
        case .start:
            if !isOpen { open(byKeyboard: true) }
            guard model.widgetDraft == nil, !model.pointing, model.account == .signedIn, model.phase != .working, !model.adding, !model.changing else { return }
            model.listening()
            Task { @MainActor [weak self] in
                guard let self else { return }
                if let problem = await Recorder.permitted() {
                    model.talkFailed(problem.description)
                    return
                }
                // Let go before the permission answer came back: nothing to record.
                guard model.talk == .listening else { return }
                recorder.onLevel = { [weak self] in self?.model.heardLevel($0) }
                recorder.onFull = { [weak self] in self?.talk(.stop) }
                do {
                    try recorder.start()
                } catch {
                    log("Origami: couldn't start the microphone: \(error)")
                    model.talkFailed(String(describing: error))
                }
            }
        case .stop:
            guard model.talk == .listening else { return }
            guard let clip = recorder.finish() else {
                model.talkFailed("Didn't catch anything. Hold \(Config.talkLabel) while you say it.")
                return
            }
            log("Origami: sending \(clip.count) bytes of speech to be heard")
            model.hearing(clip)
        case .cancel:
            guard model.talk == .listening else { return }
            recorder.cancel()
            model.talkFailed("Stopped listening: another key was pressed.")
        }
    }

    // MARK: Selecting on screen

    /// The crosshair over every screen; what's boxed is captured, read on this Mac, and used.
    func selectOnScreen() {
        guard model.widgetDraft == nil, !model.pointing, !picking, !model.changing, model.phase != .working, !model.readingScreen else { return }
        let front = NSWorkspace.shared.frontmostApplication
        let wasOpen = isOpen
        picking = true
        if isOpen { close(byKeyboard: true, why: "selecting a region") }
        picker.pick { [weak self] result in
            guard let self else { return }
            self.picking = false
            switch result {
            case nil:
                if wasOpen { self.open(reading: false) }
            case .success(let shot):
                self.model.add(shot: shot)
                // Offer what else is on screen too, without using it.
                if self.model.account == .signedIn && self.model.question == nil { self.readScreen(front: front) }
                self.open(reading: false)
            case .failure(let failure):
                log("Origami: \(failure)")
                if case .notAllowed = failure {
                    ScreenAccess.showSetup()
                } else {
                    self.alert("Couldn't use what you selected", failure.description)
                }
                if wasOpen { self.open(reading: false) }
            }
        }
    }

    // MARK: Page

    private func load() {
        pageReady = false
        queued = []
        model.account = .checking
        webView.load(URLRequest(url: Config.origin.appendingPathComponent("notch")))
    }

    func reload() { load() }

    func workspaceSignedOut() {
        workspaces.setAccount(nil)
        CardWindows.shared.setAccount(nil)
        LiveUpdates.shared.setAccount(nil)
        queued.removeAll()
        model.handle(["type": "signedOut"])
        open(reading: false)
        reload()
    }

    private func callPage(_ js: String, _ args: [String: Any]) {
        guard pageReady else { return queued.append((js, args)) }
        webView.callAsyncJavaScript(js, arguments: args, in: nil, in: .page) { [weak self] result in
            guard case .failure(let error) = result else { return }
            log("Origami: the page couldn't run \(js): \(error)")
            // Losing an acknowledgement must not replace a different task in the notch.
            if js.contains("widgetResult") { return }
            MainActor.assumeIsolated { self?.model.handle(["type": "failed", "message": "Origami's page didn't respond: \(error.localizedDescription)"]) }
        }
    }

    func startSignIn() {
        signIn.start(anchor: panel) { [weak self] result in
            switch result {
            case .success(let tokens):
                self?.callPage("await window.origami.session(t)", ["t": ["accessToken": tokens.access, "refreshToken": tokens.refresh]])
            case .failure(SignIn.Failure.cancelled):
                break // They closed the sign-in sheet.
            case .failure(let error):
                log("Origami: sign-in failed: \(error)")
                self?.alert("Couldn't sign in", String(describing: error))
            }
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.scheme == Config.origin.scheme, url.host == Config.origin.host, url.port == Config.origin.port else {
            log("Origami: ignored a message from outside the main page")
            return
        }
        guard let body = message.body as? [String: Any] else {
            log("Origami: the page sent something unexpected: \(message.body)")
            return
        }
        if body["type"] as? String == "ready", let current = LiveUpdates.shared.owner,
           let incoming = body["userId"] as? String, incoming != current {
            model.handle(["type": "signedOut"])
            queued.removeAll()
        }
        let wasSignedIn = model.account == .signedIn
        model.handle(body)
        if model.account == .signedOut {
            workspaces.setAccount(nil)
            LiveUpdates.shared.setAccount(nil)
            if wasSignedIn { CardWindows.shared.setAccount(nil) }
        }
        guard body["type"] as? String == "ready" else { return }
        if model.account == .signedIn, let owner = body["userId"] as? String {
            workspaces.setAccount(owner)
            CardWindows.shared.setAccount(owner)
            if !isOpen { model.loadRecent() }
        }
        pageReady = true
        if model.account == .signedIn { LiveUpdates.shared.setAccount(body["userId"] as? String) }
        let pending = queued
        queued = []
        for (js, args) in pending { callPage(js, args) }
        guard !model.pointing else { return }
        if model.widgetDraft == nil && model.account == .signedIn && !wasSignedIn && isOpen && model.phase == .asking && model.sources.isEmpty {
            model.loadRecent()
            // Just signed in with the panel open: read the screen for them.
            readScreen(front: NSWorkspace.shared.frontmostApplication)
        }
        if model.account == .signedOut && !openedForSignIn {
            // First thing after launch, not in the middle of a task.
            openedForSignIn = true
            open(reading: false)
        }
    }

    // Links leave the panel for the browser; the panel only ever shows Origami's own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == Config.origin.scheme && url.host == Config.origin.host && url.port == Config.origin.port && action.targetFrame?.isMainFrame != false {
            return decisionHandler(.allow)
        }
        if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) } // maps and other embeds
        if ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loadFailed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loadFailed(error) }

    private func loadFailed(_ error: Error) {
        log("Origami: couldn't load \(Config.origin): \(error)")
        model.account = .unreachable(Config.connectionHint(for: Config.origin))
    }

    /// For `--open`: the panel's state in the log, to trace what it shows.
    func logState() {
        log("Origami: panel \(NSStringFromRect(panel.frame)) visible=\(panel.isVisible) phase=\(model.phase) account=\(model.account) reading=\(model.readingScreen) sources=\(model.sources.map { "\($0.included ? "+" : "-")\($0.app):\($0.title)" }) problems=\(model.problems) ready=\(pageReady) page=\(NSStringFromRect(webView.frame)) hidden=\(webView.isHidden)")
    }

    private func alert(_ title: String, _ text: String) {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = text
        a.runModal()
    }
}

/// WKUserContentController holds its handler strongly; this breaks the cycle.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        target?.userContentController(c, didReceive: m)
    }
}
