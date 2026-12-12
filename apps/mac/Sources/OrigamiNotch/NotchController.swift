import AppKit
import WebKit

/// A borderless panel that takes typing without making Origami the active app, so the app the
/// person was in stays frontmost (and its windows stay what Origami reads).
final class NotchPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    init() {
        super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isFloatingPanel = true
        level = .statusBar
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        backgroundColor = .clear
        isOpaque = false
        hasShadow = true
        isMovable = false
        hidesOnDeactivate = false
    }
}

/// The black shape that grows out of the notch. It keeps the page at full size, pinned to its top
/// centre, so as the panel grows the page is revealed rather than squashed.
final class NotchShape: NSView {
    var content: NSView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let content { addSubview(content) }
            place()
        }
    }
    var contentSize: NSSize = .zero {
        didSet { place() }
    }

    override func resizeSubviews(withOldSize oldSize: NSSize) {
        place()
    }

    private func place() {
        content?.frame = Self.pinned(contentSize, in: bounds)
    }

    /// `size` centred horizontally with its top edge on the top of `bounds` (AppKit's y grows upward).
    static func pinned(_ size: NSSize, in bounds: NSRect) -> NSRect {
        NSRect(x: (bounds.midX - size.width / 2).rounded(), y: bounds.maxY - size.height, width: size.width, height: size.height)
    }
}

/// The notch: opens into a panel showing Origami's /notch page, and passes what's on screen to it.
final class NotchController: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private let panel = NotchPanel()
    private let shape = NotchShape()
    private let webView: WKWebView
    private var geometry = NotchGeometry.current()
    private var pageReady = false
    private var pending: [String: Any]?
    private(set) var isOpen = false
    private let reader = ScreenReader()
    private let signIn = SignIn()

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // keeps the Origami session between launches
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(WeakHandler(self), name: "origami")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isInspectable = true // Safari ▸ Develop shows the page's console
        webView.setValue(false, forKey: "drawsBackground")

        shape.wantsLayer = true
        shape.layer?.backgroundColor = NSColor.black.cgColor
        shape.layer?.masksToBounds = true
        // Square top corners join the notch; the bottom ones round off.
        shape.layer?.maskedCorners = [.layerMinXMinYCorner, .layerMaxXMinYCorner]
        shape.layer?.cornerRadius = 24
        shape.content = webView
        panel.contentView = shape
        layout()
        load()

        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            self?.layout()
        }
    }

    private func layout() {
        let next = NotchGeometry.current()
        let reload = next.notch.height != geometry.notch.height
        geometry = next
        shape.contentSize = geometry.open.size
        panel.setFrame(isOpen ? geometry.open : geometry.notch, display: false)
        if reload { load() }
    }

    private func load() {
        pageReady = false
        var url = URLComponents(url: Config.origin.appendingPathComponent("notch"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "top", value: String(Int(geometry.notch.height)))]
        webView.load(URLRequest(url: url.url!))
    }

    func toggle() {
        isOpen ? close() : open()
    }

    func open() {
        guard !isOpen else { return }
        isOpen = true
        // Remember what the person was looking at before the panel takes the keyboard.
        let front = NSWorkspace.shared.frontmostApplication
        send(capture: nil)
        reader.read(front: front) { [weak self] context in self?.send(capture: context) }

        layout()
        panel.setFrame(geometry.notch, display: true)
        shape.layer?.cornerRadius = 10
        webView.alphaValue = 0
        panel.orderFrontRegardless()
        panel.makeKey()
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.34
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0.9, 0.25, 1)
            panel.animator().setFrame(geometry.open, display: true)
            webView.animator().alphaValue = 1
        }
        animateCorner(to: 24, duration: 0.34)
        panel.makeFirstResponder(webView)
    }

    func close() {
        guard isOpen else { return }
        isOpen = false
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.22
            ctx.timingFunction = CAMediaTimingFunction(name: .easeIn)
            panel.animator().setFrame(geometry.notch, display: true)
            webView.animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            guard let self, !self.isOpen else { return }
            self.panel.orderOut(nil)
        })
        animateCorner(to: 10, duration: 0.22)
    }

    private func animateCorner(to radius: CGFloat, duration: CFTimeInterval) {
        guard let layer = shape.layer else { return }
        let anim = CABasicAnimation(keyPath: "cornerRadius")
        anim.fromValue = layer.cornerRadius
        anim.toValue = radius
        anim.duration = duration
        layer.cornerRadius = radius
        layer.add(anim, forKey: "corner")
    }

    // MARK: Page ⇄ app

    /// What's on screen, to the page. nil means "reading the screen now".
    private func send(capture context: [String: Any]?) {
        guard pageReady else {
            pending = context
            return
        }
        webView.callAsyncJavaScript("window.origami.capture(ctx)", arguments: ["ctx": context ?? NSNull()], in: nil, in: .page) { result in
            if case .failure(let error) = result { log("Origami: couldn't hand the screen to the page: \(error)") }
        }
    }

    func startSignIn() {
        signIn.start(anchor: panel) { [weak self] result in
            switch result {
            case .success(let tokens):
                self?.webView.callAsyncJavaScript("await window.origami.session(t)", arguments: ["t": ["accessToken": tokens.access, "refreshToken": tokens.refresh]], in: nil, in: .page) { result in
                    if case .failure(let error) = result {
                        log("Origami: the page couldn't take the session: \(error)")
                        self?.alert("Signed in, but Origami couldn't use the session", error.localizedDescription)
                    }
                }
            case .failure(SignIn.Failure.cancelled):
                break // They closed the sign-in sheet.
            case .failure(let error):
                log("Origami: sign-in failed: \(error)")
                self?.alert("Couldn't sign in", String(describing: error))
            }
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else {
            log("Origami: the page sent something unexpected: \(message.body)")
            return
        }
        switch type {
        case "ready":
            pageReady = true
            if isOpen { send(capture: pending) }
            pending = nil
        case "close":
            close()
        case "signin":
            startSignIn()
        case "open":
            guard let raw = body["url"] as? String, let url = URL(string: raw), ["http", "https"].contains(url.scheme) else {
                log("Origami: refused to open \(body["url"] ?? "nothing")")
                return
            }
            NSWorkspace.shared.open(url)
        case "focus":
            guard let app = body["app"] as? String else { return }
            WindowFocus.bring(app: app, title: body["title"] as? String)
        default:
            log("Origami: unknown message from the page: \(type)")
        }
    }

    // Links leave the panel for the browser; the panel only ever shows Origami's own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.host == Config.origin.host && url.port == Config.origin.port && action.targetFrame?.isMainFrame != false {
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
        let html = """
        <body style="background:#000;color:#aaa;font:13px -apple-system;display:grid;place-items:center;height:100vh;margin:0;text-align:center">
        <div><p>Can't reach Origami at \(Config.origin.absoluteString).</p><p>Start it with <code>pnpm dev</code>, then choose Reload from the menu bar icon.</p></div></body>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    func reload() { load() }

    /// For `--open`: what's on screen, in the log, so a blank panel can be traced.
    func logState() {
        log("Origami: panel \(NSStringFromRect(panel.frame)) visible=\(panel.isVisible) shape=\(NSStringFromRect(shape.frame)) page=\(NSStringFromRect(webView.frame)) alpha=\(webView.alphaValue) ready=\(pageReady) url=\(webView.url?.absoluteString ?? "none")")
        webView.evaluateJavaScript("JSON.stringify({text: document.body.innerText.slice(0, 300), bg: getComputedStyle(document.body).backgroundColor, color: getComputedStyle(document.body).color, h: innerHeight, w: innerWidth})") { result, error in
            log("Origami: page says \(result ?? "nothing") \(error.map { "error: \($0)" } ?? "")")
        }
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
