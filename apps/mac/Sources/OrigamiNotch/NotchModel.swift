import AppKit
import Combine

/// What the notch shows and what it will make an app from. The page in the web view does the
/// making and reports back through `handle(_:)`; everything else here is drawn natively.
@MainActor
final class NotchModel: ObservableObject {
    enum Phase: Equatable {
        case asking
        case working
        case showing
        case failed(String)
    }

    enum Account: Equatable {
        case checking
        case signedIn
        case signedOut
        case unreachable(String)
    }

    enum Reading: Equatable { case waiting, reading, done, failed }

    struct Source: Identifiable {
        enum Kind {
            case window(title: String, lines: [String])
            case selection(text: String)
            case tab(url: String, title: String)
            case shot(Shot)
        }

        let id: String
        let app: String
        let kind: Kind
        let icon: NSImage?
        var included: Bool
        var reading: Reading = .waiting
        var note: String?

        var title: String {
            switch kind {
            case .window(let title, _): return title.isEmpty ? app : title
            case .selection(let text): return "“\(text.prefix(40))\(text.count > 40 ? "…" : "")”"
            case .tab(let url, let title): return title.isEmpty ? url : title
            case .shot(let shot): return shot.title
            }
        }

        var symbol: String {
            switch kind {
            case .window: return "macwindow"
            case .selection: return "text.cursor"
            case .tab: return "globe"
            case .shot: return "viewfinder"
            }
        }

        /// As the page's ScreenSource.
        var payload: [String: Any] {
            switch kind {
            case .window(let title, let lines): return ["id": id, "kind": "window", "app": app, "title": title, "lines": lines]
            case .selection(let text): return ["id": id, "kind": "selection", "app": app, "text": text]
            case .tab(let url, let title): return ["id": id, "kind": "tab", "app": app, "url": url, "title": title]
            case .shot(let shot): return ["id": id, "kind": "shot", "app": app, "lines": shot.lines, "png": shot.png.base64EncodedString()]
            }
        }
    }

    @Published var phase: Phase = .asking
    @Published var account: Account = .checking
    @Published private(set) var sources: [Source] = []
    @Published private(set) var readingScreen = false
    @Published private(set) var problems: [String] = []
    @Published var goal = ""
    @Published private(set) var stage: String?
    @Published private(set) var ideaTitle: String?
    @Published private(set) var appId: String?
    @Published private(set) var suggestions: [String] = []
    @Published var change = ""
    @Published private(set) var changing = false
    /// A problem while an app is showing (a change that failed), shown without hiding the app.
    @Published private(set) var notice: String?

    /// Hold ⌃⌥ to talk: listening while held; what's heard goes into the ask (or the change).
    enum Talk: Equatable { case idle, listening, hearing }
    @Published private(set) var talk: Talk = .idle
    /// The microphone's loudness, 0 to 1, for the meter.
    @Published private(set) var level: Float = 0
    @Published private(set) var talkProblem: String?
    /// Let go while the screen was still being read: make once it's read.
    private var makeWhenRead = false

    /// Wired by the controller.
    var callPage: (_ js: String, _ args: [String: Any]) -> Void = { _, _ in }
    var openURL: (URL) -> Void = { NSWorkspace.shared.open($0) }

    var included: [Source] { sources.filter(\.included) }
    var canMake: Bool { account == .signedIn && phase != .working && !readingScreen && !included.isEmpty }

    // MARK: What's on screen

    func startReading() {
        readingScreen = true
        problems = []
    }

    /// What was read, as sources: the window the person was in and their selection are used;
    /// other windows and tabs are offered. A box they dragged is used on its own.
    func screenRead(_ ctx: ScreenReader.Context, keepShots: Bool = true) {
        readingScreen = false
        problems = ctx.problems
        let shots = keepShots ? sources.filter { if case .shot = $0.kind { return true } else { return false } } : []
        let focused = shots.isEmpty
        var next = shots
        if let sel = ctx.selection, !sel.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            next.append(Source(id: "sel", app: sel.app, kind: .selection(text: sel.text), icon: Self.icon(sel.bundle), included: focused))
        }
        for (i, w) in ctx.windows.enumerated() {
            next.append(Source(id: "w\(i)", app: w.app, kind: .window(title: w.title, lines: w.lines), icon: Self.icon(w.bundle), included: focused && w.front && ctx.selection == nil))
        }
        let frontRead = ctx.windows.contains { $0.front }
        // A few tabs, not a browser's worth: the open one first, then the next few.
        for (i, t) in ctx.tabs.prefix(Self.maxTabsOffered).enumerated() {
            // The open tab of the front browser stands in for its window when the window had no readable text.
            next.append(Source(id: "b\(i)", app: t.app, kind: .tab(url: t.url, title: t.title), icon: Self.icon(t.bundle), included: focused && t.active && !frontRead && i == 0 && ctx.selection == nil))
        }
        sources = next
        if makeWhenRead {
            makeWhenRead = false
            make()
        }
    }

    func add(shot: Shot) {
        // A box is what they meant: it replaces what was picked by default.
        for i in sources.indices { sources[i].included = false }
        sources.insert(Source(id: "x\(shot.id.uuidString.prefix(8))", app: shot.app, kind: .shot(shot), icon: nil, included: true), at: 0)
        if phase != .working { phase = .asking }
    }

    func toggle(_ id: String) {
        guard phase != .working, let i = sources.firstIndex(where: { $0.id == id }) else { return }
        sources[i].included.toggle()
    }

    func remove(_ id: String) {
        guard phase != .working else { return }
        sources.removeAll { $0.id == id }
    }

    // MARK: Talking

    func listening() {
        talk = .listening
        talkProblem = nil
    }

    /// Let go: Sarvam turns the clip into words through the page, which answers "heard".
    func hearing(_ wav: Data) {
        talk = .hearing
        level = 0
        callPage("window.origami.transcribe(wav)", ["wav": wav.base64EncodedString()])
    }

    func heardLevel(_ value: Float) { level = value }

    func talkFailed(_ message: String) {
        talk = .idle
        level = 0
        talkProblem = message
    }

    /// Let go: make the app from what was said, or change the one on show.
    func spoke(_ words: String) {
        talk = .idle
        level = 0
        guard !words.isEmpty else { return }
        switch phase {
        case .showing:
            change = words
            sendChange()
        case .working:
            return
        case .asking, .failed:
            goal = words
            if readingScreen { makeWhenRead = true } else { make() }
        }
    }

    // MARK: Making

    func make() {
        guard canMake else { return }
        for i in sources.indices { sources[i].reading = .waiting; sources[i].note = nil }
        phase = .working
        stage = "Starting"
        ideaTitle = nil
        appId = nil
        notice = nil
        callPage("window.origami.make(ask)", ["ask": ["sources": included.map(\.payload), "goal": goal]])
    }

    func stop() {
        callPage("window.origami.stop()", [:])
        phase = .asking
        stage = nil
    }

    /// Back to asking, keeping what's on screen, for another app.
    func startOver() {
        callPage("window.origami.reset()", [:])
        phase = .asking
        stage = nil
        ideaTitle = nil
        appId = nil
        suggestions = []
        notice = nil
        makeWhenRead = false
        goal = ""
        change = ""
    }

    func sendChange() {
        let text = change.trimmingCharacters(in: .whitespacesAndNewlines)
        guard phase == .showing, !changing, text.count >= 3 else { return }
        changing = true
        notice = nil
        callPage("window.origami.change(text)", ["text": text])
    }

    func openInOrigami() {
        guard let appId else { return }
        openURL(Config.origin.appendingPathComponent("app/apps/\(appId)"))
    }

    // MARK: From the page

    func handle(_ body: [String: Any]) {
        guard let type = body["type"] as? String else {
            log("Origami: the page sent something unexpected: \(body)")
            return
        }
        switch type {
        case "ready":
            account = (body["signedIn"] as? Bool) == true ? .signedIn : .signedOut
        case "signedOut":
            account = .signedOut
            if phase == .working { phase = .asking }
            changing = false
        case "stage":
            stage = body["text"] as? String
        case "idea":
            ideaTitle = body["title"] as? String
        case "source":
            guard let key = body["key"] as? String, let i = sources.firstIndex(where: { $0.id == key }) else { return }
            switch body["state"] as? String {
            case "reading": sources[i].reading = .reading
            case "done": sources[i].reading = .done
            default: sources[i].reading = .failed
            }
            sources[i].note = body["note"] as? String
        case "showing":
            if phase == .working { phase = .showing }
        case "built":
            appId = body["appId"] as? String
            ideaTitle = (body["title"] as? String) ?? ideaTitle
            suggestions = body["suggestions"] as? [String] ?? []
            stage = nil
            phase = .showing
        case "changed":
            changing = false
            change = ""
        case "failed":
            let message = body["message"] as? String ?? "Something went wrong."
            if phase == .showing {
                changing = false
                notice = message
            } else if account == .checking {
                account = .unreachable(message)
            } else {
                phase = .failed(message)
                stage = nil
            }
        case "heard":
            log("Origami: heard “\((body["text"] as? String ?? "").prefix(80))”")
            let words = (body["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if words.isEmpty { talkFailed("Didn't catch any words. Try again a little closer to the microphone.") } else { spoke(words) }
        case "heardFailed":
            talkFailed(body["message"] as? String ?? "Couldn't hear that.")
        case "open":
            guard let raw = body["url"] as? String, let url = URL(string: raw), ["http", "https"].contains(url.scheme) else {
                log("Origami: refused to open \(body["url"] ?? "nothing")")
                return
            }
            openURL(url)
        case "focus":
            guard let app = body["app"] as? String else { return }
            let needles = [body["value"] as? String, body["quote"] as? String].compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty }
            Pointing.point(app: app, title: body["title"] as? String, needles: needles, flavor: ideaTitle.map(Flavor.of)) { [weak self] why in
                self?.notice = why
            }
        default:
            log("Origami: unknown message from the page: \(type)")
        }
    }

    static let maxTabsOffered = 6

    private static func icon(_ bundle: URL?) -> NSImage? {
        bundle.map { NSWorkspace.shared.icon(forFile: $0.path) }
    }
}
