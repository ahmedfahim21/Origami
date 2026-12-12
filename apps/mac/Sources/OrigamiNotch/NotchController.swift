import AppKit
import Combine
import SwiftUI
import WebKit

/// A borderless panel that can take the keyboard without making Origami the active app,
/// so the app the person was in stays where it was.
final class NotchPanel: NSPanel {
    var onCancel: (() -> Void)?

    init() {
        super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        level = .statusBar
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        isMovable = false
        hidesOnDeactivate = false
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    }

    override var canBecomeKey: Bool { true }
    override func cancelOperation(_ sender: Any?) { onCancel?() }
}

/// The panel's black shape: square top corners meet the notch, the bottom ones round off.
/// The native controls cover all of it; the app's web view sits in the middle.
final class NotchShape: NSView {
    let host: NSView
    let page: NSView
    /// Height above the page: the notch and the header.
    var top: CGFloat = 0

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

    override func resizeSubviews(withOldSize oldSize: NSSize) {
        host.frame = bounds
        page.frame = Self.pageFrame(in: bounds, top: top)
    }

    /// Below the notch and header, above the change box.
    static func pageFrame(in bounds: NSRect, top: CGFloat) -> NSRect {
        NSRect(x: 0, y: NotchLayout.changeBar, width: bounds.width, height: max(0, bounds.height - top - NotchLayout.changeBar))
    }
}

@MainActor
final class NotchController: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let model = NotchModel()
    private let panel = NotchPanel()
    private let webView: WKWebView
    private var host: NSHostingView<NotchRoot>!
    private var shape: NotchShape!
    private var geometry = NotchGeometry.current()
    private let reader = ScreenReader()
    private let picker = RegionPicker()
    private let signIn = SignIn()
    private let recorder = Recorder()
    private var watching: AnyCancellable?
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
        shape.top = geometry.notch.height + NotchLayout.header
        panel.contentView = shape
        panel.onCancel = { [weak self] in self?.close(byKeyboard: true, why: "Esc") }

        model.callPage = { [weak self] js, args in self?.callPage(js, args) }
        watching = model.objectWillChange.sink { [weak self] _ in
            // After the change lands, so sizes read the new state.
            DispatchQueue.main.async { self?.modelChanged() }
        }
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.screensChanged() }
        }
        load()
    }

    private func root() -> NotchRoot {
        NotchRoot(model: model, notchHeight: geometry.notch.height, openSize: geometry.open.size, actions: NotchActions(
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
        shape.top = geometry.notch.height + NotchLayout.header
        host.rootView = root()
        if isOpen { panel.setFrame(targetFrame(), display: true) }
    }

    // MARK: Size

    private var showingApp: Bool { !model.pointing && model.phase == .showing && model.account == .signedIn }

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
        guard target != panel.frame else { return }
        if Motion.reduceMotion {
            panel.setFrame(target, display: true)
            return
        }
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = Motion.resizeDuration
            ctx.timingFunction = Motion.easeInOut
            ctx.allowsImplicitAnimation = true
            panel.animator().setFrame(target, display: true)
        }
    }

    // MARK: Open and close

    /// The shortcut: opens or closes at once, with no animation to wait for.
    func toggle() {
        isOpen ? close(byKeyboard: true, why: "shortcut") : open(byKeyboard: true)
    }

    /// Opens from the notch. Reads the screen again unless an app is being made or shown.
    func open(reading: Bool = true, byKeyboard: Bool = false) {
        guard !isOpen else { return }
        log("Origami: opening (\(byKeyboard ? "keyboard" : "animated"))")
        isOpen = true
        if reading && model.question == nil && model.phase == .asking && model.account == .signedIn && !model.adding {
            model.loadRecent()
            readScreen(front: NSWorkspace.shared.frontmostApplication)
        }
        let target = targetFrame()
        let style = Motion.style(byKeyboard: byKeyboard, reduceMotion: Motion.reduceMotion)
        panel.setFrame(style == .grow ? geometry.notch : target, display: true)
        host.alphaValue = style == .instant ? 1 : 0
        panel.orderFrontRegardless()
        panel.makeKey()
        if style != .instant {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = style == .grow ? Motion.openDuration : Motion.fadeDuration
                ctx.timingFunction = Motion.easeOut
                if style == .grow { panel.animator().setFrame(target, display: true) }
                host.animator().alphaValue = 1
            }
        }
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
        isOpen = false
        model.point = nil
        stopWatchingClicks()
        let style = Motion.style(byKeyboard: byKeyboard, reduceMotion: Motion.reduceMotion)
        if style == .instant {
            panel.orderOut(nil)
            return
        }
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = style == .grow ? Motion.closeDuration : Motion.fadeDuration
            ctx.timingFunction = Motion.easeOut
            if style == .grow { panel.animator().setFrame(geometry.notch, display: true) }
            host.animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            MainActor.assumeIsolated {
                guard let self, !self.isOpen else { return }
                self.panel.orderOut(nil)
            }
        })
    }

    private func stopWatchingClicks() {
        if let clickAway { NSEvent.removeMonitor(clickAway) }
        clickAway = nil
    }

    private func readScreen(front: NSRunningApplication?, keepShots: Bool = true) {
        model.startReading()
        reader.read(front: front) { [weak self] ctx in self?.model.screenRead(ctx, keepShots: keepShots) }
    }

    func togglePoint() {
        guard model.canPoint, !picking else { return }
        if model.pointing {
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

    private func readWindows() {
        let search = WindowSearch(query: model.point?.query ?? "")
        model.point = search
        reader.read(front: NSWorkspace.shared.frontmostApplication, windowsOnly: true) { [weak self] context in
            guard let self, self.model.point?.id == search.id else { return }
            self.model.point?.receive(context)
        }
    }

    private func find(_ match: WindowSearch.Match) {
        close(byKeyboard: true, why: "point")
        Pointing.point(app: match.window.app, title: match.window.title, needles: [match.hit], flavor: .mint) { [weak self] why in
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
            guard !model.pointing, model.account == .signedIn, model.phase != .working, !model.adding, !model.changing else { return }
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
        guard !model.pointing, !picking, !model.changing, model.phase != .working, !model.readingScreen else { return }
        let front = NSWorkspace.shared.frontmostApplication
        let wasOpen = isOpen
        picking = true
        if isOpen {
            isOpen = false
            stopWatchingClicks()
            panel.orderOut(nil)
        }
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
                self.alert("Couldn't use what you selected", failure.description)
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

    private func callPage(_ js: String, _ args: [String: Any]) {
        guard pageReady else { return queued.append((js, args)) }
        webView.callAsyncJavaScript(js, arguments: args, in: nil, in: .page) { [weak self] result in
            guard case .failure(let error) = result else { return }
            log("Origami: the page couldn't run \(js): \(error)")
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
        let wasSignedIn = model.account == .signedIn
        model.handle(body)
        guard body["type"] as? String == "ready" else { return }
        pageReady = true
        let pending = queued
        queued = []
        for (js, args) in pending { callPage(js, args) }
        guard !model.pointing else { return }
        if model.account == .signedIn && !wasSignedIn && isOpen && model.phase == .asking && model.sources.isEmpty {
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
        model.account = .unreachable("Start it with pnpm dev, then try again.")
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
