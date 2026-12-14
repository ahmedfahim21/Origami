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
            case file(FileSource)
        }

        let id: String
        let app: String
        let kind: Kind
        let icon: NSImage?
        var included: Bool
        var reading: Reading = .waiting
        var note: String?
        enum TabState: Equatable {
            case pending, reading(UUID), ready([String], String), blocked(String), publicPage
        }
        var page: BrowserPage?
        var tabState: TabState = .pending
        var publicURL: String? {
            guard case .tab(let address, _) = kind, var parts = URLComponents(string: address),
                  parts.user == nil, parts.password == nil, parts.scheme == "https", parts.host != nil else { return nil }
            parts.query = nil
            parts.fragment = nil
            return parts.url?.absoluteString
        }
        var method: String {
            switch kind {
            case .tab:
                switch tabState {
                case .ready(_, let method): return method + " · On Mac"
                case .reading: return "Reading…"
                case .blocked: return "Needs attention"
                case .publicPage: return "Public URL"
                case .pending: return app + " · Tab"
                }
            case .shot(let shot): return shot.needsPicture ? "Image" : "OCR · On Mac"
            default: return app + " · On Mac"
            }
        }
        var needsRead: Bool {
            guard case .tab = kind else { return false }
            switch tabState {
            case .ready, .publicPage: return false
            default: return true
            }
        }

        var title: String {
            switch kind {
            case .window(let title, _): return title.isEmpty ? app : title
            case .selection(let text): return "“\(text.prefix(40))\(text.count > 40 ? "…" : "")”"
            case .tab(let url, let title): return title.isEmpty ? url : title
            case .file(let file): return file.name
            case .shot(let shot): return shot.title
            }
        }

        var sendLabel: String {
            switch kind {
            case .selection: return "\(app) selection"
            case .shot(let shot): return "\(app) · \(shot.needsPicture ? "image + text" : "screen text")"
            case .file: return title
            case .window(let title, _):
                // Page markers come from Preview's window title, never the document body.
                if app == "Preview", let page = title.lowercased().firstMatch(of: #/\bpage\s+([1-9][0-9]*)\s+of\s+[1-9][0-9]*\b/#) {
                    return "\(app) · p. \(page.1)"
                }
                return progressTitle
            case .tab(let url, _): return "\(URL(string: url)?.host ?? app) · \(title)"
            }
        }

        var progressTitle: String {
            if case .tab = kind { return title }
            return title == app ? title : "\(app) · \(title)"
        }

        var symbol: String {
            switch kind {
            case .window: return "macwindow"
            case .selection: return "text.cursor"
            case .tab: return "globe"
            case .file: return "doc.text"
            case .shot: return "viewfinder"
            }
        }

        /// As the page's ScreenSource.
        var payload: [String: Any] {
            switch kind {
            case .window(let title, let lines): return ["id": id, "kind": "window", "app": app, "title": title, "lines": lines]
            case .selection(let text): return ["id": id, "kind": "selection", "app": app, "text": text]
            case .tab:
                if case .ready(let lines, _) = tabState, let page {
                    return ["id": id, "kind": "window", "app": app, "title": page.register(), "lines": lines]
                }
                guard tabState == .publicPage, let publicURL else { return [:] }
                return ["id": id, "kind": "tab", "app": app, "url": publicURL, "title": publicURL]
            case .file(let file):
                return ["id": id, "kind": "window", "app": FileSource.label, "title": file.name, "lines": file.lines]
            case .shot(let shot):
                // Keep the pixels in native memory when the text is enough.
                if !shot.needsPicture {
                    return ["id": id, "kind": "window", "app": app, "title": "Selection in \(app)", "lines": shot.lines]
                }
                return ["id": id, "kind": "shot", "app": app, "lines": shot.lines, "png": shot.png.base64EncodedString()]
            }
        }
    }

    @Published var phase: Phase = .asking
    @Published var account: Account = .checking
    @Published private(set) var sources: [Source] = []
    @Published private(set) var readingScreen = false
    @Published private(set) var problems: [String] = []
    struct Recent: Identifiable {
        let id: String
        let title: String
        var pending = false
    }

    /// Keep one deliberate, unfinished draft in memory only. Never save the ambient scan.
    private struct Draft {
        let sources: [Source]
        let goal: String
        let widget: WidgetDraft?
        let deadline: Date
    }
    private var draft: Draft?
    private var expiry: Task<Void, Never>?
    var hasDraft: Bool { draft.map { $0.deadline > .now } ?? false }

    func rememberDraft() {
        guard phase == .asking, !adding, question == nil, !readingScreen, !changing else { return }
        let widget = widgetDraft.flatMap { !$0.loading && !$0.text.isEmpty ? $0 : nil }
        guard widget != nil || (account == .signedIn && (!goal.isEmpty || manuallySelected || reviewing) && !included.isEmpty) else { return }
        let resumable = included.map { item in
            var copy = item
            if case .reading = copy.tabState { copy.tabState = .pending }
            return copy
        }
        draft = Draft(sources: widget == nil ? resumable : [], goal: widget == nil ? goal : "", widget: widget, deadline: .now.addingTimeInterval(1800))
        if widget == nil {
            goal = ""
            sources = []
            reviewing = false
            manuallySelected = false
        }
        expiry?.cancel()
        expiry = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(1800)) }
            catch is CancellationError { return }
            catch { log("Origami: draft timer failed: \(error)") }
            self?.discardDraft()
        }
    }

    func discardDraft() {
        expiry?.cancel()
        expiry = nil
        draft = nil
    }

    func continueDraft() {
        guard let draft, hasDraft, phase == .asking, !readingScreen, !adding, question == nil,
              draft.widget != nil || account == .signedIn else { return }
        sources = draft.sources
        goal = draft.goal
        widgetDraft = draft.widget
        reviewing = draft.widget == nil
        manuallySelected = true
        declinedSources = []
        notice = draft.widget == nil ? "Saved selection. Review it before sending." : nil
        discardDraft()
    }

    @Published var reviewing = false
    @Published var question: String?
    @Published var choices: [String] = []
    private var priorGoal = ""
    private var previousQuestion = ""
    private var restoring = false
    @Published var collection: WindowCollection?
    var collecting: Bool { collection != nil }
    var canCollect: Bool { !readingFile && widgetDraft == nil && !adding && phase != .working && !changing && talk == .idle }

    /// A tiny selection often leaves out the subject. Ask locally before spending a build.
    var fragment: String? {
        guard included.count == 1, case .selection(let raw) = included[0].kind else { return nil }
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count < 32, text.split(whereSeparator: \.isWhitespace).count <= 4,
              !text.contains("\n"), !text.contains("://") else { return nil }
        return text
    }

    func dismissQuestion() {
        goal = priorGoal
        clearQuestion()
        notice = nil
    }

    private func clearQuestion() {
        priorGoal = ""
        previousQuestion = ""
        question = nil
        choices = []
    }

    @Published var pinned = false
    @Published private(set) var adding = false
    @Published private(set) var canUndo = false
    @Published private(set) var preview: [String] = []
    @Published private(set) var recent: [Recent] = []
    @Published private(set) var feedback: String?
    @Published var goal = ""
    @Published private(set) var stage: String?
    @Published private(set) var ideaTitle: String?
    @Published private(set) var appId: String? {
        didSet { if oldValue != appId { card = nil } }
    }
    @Published private(set) var card: DesktopCard?
    private var widgetTickets = Set<String>()

    static func widgetTicket(_ url: URL) -> String? {
        guard url.scheme == "origami-widget", url.host == "add", url.query == nil, url.fragment == nil,
              url.user == nil, url.password == nil, url.port == nil, url.pathComponents.count == 2,
              UUID(uuidString: url.lastPathComponent) != nil else { return nil }
        return url.lastPathComponent
    }

    func requestWidget(_ ticket: String) {
        guard UUID(uuidString: ticket) != nil, widgetTickets.insert(ticket).inserted else { return }
        callPage("window.origami.widget(ticket)", ["ticket": ticket])
    }

    var widgetError: (String) -> Void = { message in
        let alert = NSAlert()
        alert.messageText = "Couldn’t add this widget"
        alert.informativeText = message
        alert.runModal()
    }

    var confirmWidgetCopy: (WidgetList) -> Bool = { list in
        // A custom URL alone must never replace the clipboard.
        let alert = NSAlert()
        alert.messageText = "Copy for Widget?"
        alert.informativeText = "\(list.title) · \(list.items.count) items\nThis replaces your clipboard. Click Import list on Origami Checklist to use it."
        alert.addButton(withTitle: "Copy for Widget")
        alert.addButton(withTitle: "Cancel")
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertFirstButtonReturn else { return false }
        return WidgetExport.copy(list)
    }
    var reviewCard: (DesktopCard, Bool) -> Bool = { CardWindows.shared.review($0, fromAccount: $1) }
    var showCard: (DesktopCard) -> Bool = { CardWindows.shared.show($0, fromAccount: true) }

    @Published var widgetDraft: WidgetDraft?
    var cancelWidget: () -> Void = {}
    var addLocalWidget: (DesktopCard) -> Bool = { CardWindows.shared.show($0) }

    var canStartWidget: Bool {
        !readingFile && widgetDraft == nil && !collecting && !changing && !adding && talk == .idle && phase != .working
    }

    /// Only selected lines, local OCR and explicit file or reminder lists are safe to add directly.
    /// Other windows need an editable preview so app chrome never silently becomes a task.
    var selectedWidget: WidgetDraft? {
        guard canStartWidget, !readingScreen, question == nil, !included.isEmpty else { return nil }
        var parts: [String] = []
        for source in included {
            switch source.kind {
            case .selection(let text): parts.append(text)
            case .shot(let shot) where !shot.lines.isEmpty: parts.append(contentsOf: shot.lines)
            case .window(_, let lines) where source.app == "Reminders" && lines.allSatisfy({ $0.hasPrefix("☑ ") || $0.hasPrefix("☐ ") }):
                parts.append(contentsOf: lines)
            default: return nil
            }
        }
        let text = parts.joined(separator: "\n")
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        let title: String
        if included.count == 1, case .window(let name, _) = included[0].kind { title = name }
        else { title = "" }
        return WidgetDraft(text: text, title: title)
    }

    func beginWidget() {
        guard canStartWidget else { return }
        if included.count == 1, case .file(let file) = included[0].kind {
            widgetDraft = WidgetDraft(file: file)
        } else if included.count == 1, case .ready(let lines, _) = included[0].tabState {
            widgetDraft = WidgetDraft(text: lines.joined(separator: "\n"), title: included[0].page?.label ?? included[0].app)
        } else if let selected = selectedWidget {
            widgetDraft = selected
        } else if !readingScreen, included.count == 1, case .window(let title, let lines) = included[0].kind {
            widgetDraft = WidgetDraft(text: lines.joined(separator: "\n"), title: title)
        } else {
            let items = included.compactMap { source -> String? in
                switch source.kind {
                case .tab(let url, let title):
                    // Don't turn query strings or private deep links into persistent desktop text.
                    return title.isEmpty || title == url ? URL(string: url)?.host : title
                case .file(let file): return file.name
                case .selection(let text): return text
                case .window(let title, _): return title.isEmpty ? source.app : title
                case .shot(let shot): return shot.lines.joined(separator: "\n")
                }
            }
            widgetDraft = WidgetDraft(text: items.joined(separator: "\n"), title: items.isEmpty ? "" : "Reading list")
        }
    }

    func addWidget(_ draft: WidgetDraft) {
        guard !draft.loading else { return }
        do {
            let card = try draft.card()
            if addLocalWidget(card) { widgetDraft = nil }
        } catch {
            log("Origami: review widget input: \(error.localizedDescription)")
            widgetDraft = draft
        }
    }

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
    var chooseFile: () -> Void = {}
    @Published var readingFile = false
    func receiveFile(_ result: Result<FileSource, Error>) {
        readingFile = false
        guard account == .signedIn, phase == .asking, !changing else { return }
        switch result {
        case .success(let file):
            guard included.count < 12 else { notice = "Deselect a source before adding a file."; return }
            guard !sources.contains(where: { source in
                if case .file(let existing) = source.kind { return existing.name == file.name && existing.lines == file.lines }
                return false
            }) else { notice = "This file is already in Sources."; return }
            // On the first import, replace automatic foreground content. Keep explicit choices.
            if !manuallySelected && question == nil {
                for index in sources.indices {
                    switch sources[index].kind {
                    case .file, .shot: continue
                    default: sources[index].included = false
                    }
                }
            }
            sources.insert(Source(id: "f" + String(UUID().uuidString.prefix(8)), app: FileSource.label,
                                  kind: .file(file), icon: nil, included: true), at: 0)
            reviewing = true
            notice = nil
        case .failure(let error):
            log("Origami: file read failed (\((error as NSError).domain), \((error as NSError).code))")
            notice = (error as? FileSource.Problem)?.errorDescription ?? "Couldn’t read the file. Check access and try again."
        }
    }
    private var manuallySelected = false
    var presentWorkspace: (WorkspaceDestination) -> Bool = { _ in false }
    var closeForWorkspace: () -> Void = {}
    var openURL: (URL) -> Bool = { NSWorkspace.shared.open($0) }

    var included: [Source] { sources.filter(\.included) }
    private var declinedSources = Set<String>()
    var suggested: Suggestions.Match {
        guard canMake, phase == .asking, !adding, question == nil, goal.isEmpty else {
            return .init(actions: [], related: [])
        }
        return Suggestions.match(sources, excluding: declinedSources, vague: fragment != nil)
    }

    /// Only a second, explicit submission can send newly chosen sources.
    func choose(_ action: Suggestions.Idea) {
        let match = suggested
        guard match.actions.contains(action) else { return }
        goal = action.request
        if action == match.actions.first && !match.related.isEmpty {
            sources = sources.map { source in
                var next = source
                if match.related.contains(next.id) { next.included = true }
                return next
            }
            reviewing = true
            readSelectedTabs()
            return
        }
        make()
    }

    var canMake: Bool {
        widgetDraft == nil && !collecting && talk == .idle && account == .signedIn && !changing && !readingScreen && !readingFile && !included.isEmpty && included.count <= 12
            && included.filter { if case .shot = $0.kind { return true }; return false }.count <= 4
            && phase != .working && phase != .showing
    }

    func loadRecent() {
        if account == .signedIn { callPage("window.origami.recent()", [:]) }
    }

    func resume(_ app: Recent) {
        guard phase == .asking, !adding, account == .signedIn, !readingScreen else { return }
        guard let id = UUID(uuidString: app.id), presentWorkspace(.saved(id)) else {
            notice = "Couldn’t open this workspace. Check your account and try again."
            return
        }
        rememberDraft()
        closeForWorkspace()
    }

    func previewInNotch(_ app: Recent) {
        guard !app.pending, phase == .asking, !adding, account == .signedIn, !readingScreen else { return }
        phase = .working
        restoring = true
        clearQuestion()
        stage = "Opening saved app"
        ideaTitle = app.title
        preview = []
        sources = []
        callPage("window.origami.resume(id)", ["id": app.id])
    }

    /// A capture stays local until Add is pressed. The current app remains mounted.
    func beginAdding() {
        guard phase == .showing, !changing, appId != nil else { return }
        sources = []
        adding = true
        phase = .asking
        notice = nil
        feedback = nil
    }

    func cancelAdding() {
        guard adding, !changing else { return }
        adding = false
        sources = []
        phase = .showing
        notice = nil
    }

    func undo() {
        guard phase == .showing, canUndo, !changing else { return }
        changing = true
        notice = nil
        feedback = nil
        stage = "Restoring your app"
        callPage("window.origami.undo()", [:])
    }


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
        reviewing = false
        let shots = keepShots ? sources.filter { if case .shot = $0.kind { return true } else { return false } } : []
        let focused = shots.isEmpty
        var next = shots
        if let sel = ctx.selection, !sel.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            next.append(Source(id: "sel", app: sel.app, kind: .selection(text: sel.text), icon: Self.icon(sel.bundle), included: focused))
        }
        for (i, w) in ctx.windows.enumerated() {
            if let t = w.tab, let page = BrowserPage(tab: t) {
                next.append(Source(id: "w\(i)", app: w.app, kind: .tab(url: t.url, title: t.title), icon: Self.icon(w.bundle), included: focused && w.front && ctx.selection == nil, page: page, tabState: .ready(w.lines, "Accessibility")))
                continue
            }
            next.append(Source(id: "w\(i)", app: w.app, kind: .window(title: w.title, lines: w.lines), icon: Self.icon(w.bundle), included: focused && w.front && ctx.selection == nil))
        }
        let frontRead = ctx.windows.contains { $0.front }
        // A few tabs, not a browser's worth: the open one first, then the next few.
        for (i, t) in ctx.tabs.enumerated() {
            // The open tab of the front browser stands in for its window when the window had no readable text.
            next.append(Source(id: "b\(i)", app: t.app, kind: .tab(url: t.url, title: t.title), icon: Self.icon(t.bundle), included: focused && t.active && !frontRead && i == 0 && ctx.selection == nil, page: BrowserPage(tab: t)))
        }
        manuallySelected = false
        declinedSources = []
        sources = next
        if makeWhenRead {
            makeWhenRead = false
            make()
        }
    }

    func prepare(_ hint: Suggestions.Hint) {
        let allowed = Set(hint.titles)
        var matched = Set<Suggestions.Title>()
        for index in sources.indices {
            let item = sources[index]
            let key = Suggestions.Title(app: item.app, name: item.title)
            switch item.kind {
            case .window, .tab:
                sources[index].included = allowed.contains(key) && matched.insert(key).inserted
            default: sources[index].included = false
            }
        }
        manuallySelected = true
        reviewing = true
        readSelectedTabs()
        goal = hint.action.request
        if matched.count < hint.titles.count { notice = "Some windows changed. Check the sources before continuing." }
    }

    func add(shot: Shot) {
        if phase == .showing { beginAdding() }
        guard phase != .working, !changing else { return }
        // A new region replaces automatic defaults but keeps prior hand-picked regions.
        for i in sources.indices where question == nil {
            if case .shot = sources[i].kind { continue }
            sources[i].included = false
        }
        sources.insert(Source(id: "x\(shot.id.uuidString.prefix(8))", app: shot.app, kind: .shot(shot), icon: nil, included: true), at: 0)
        if phase != .working { phase = .asking }
    }

    @Published private(set) var loadingTabs = false
    func showTabs(_ id: String, name: String) {
        guard !loadingTabs else { return }
        loadingTabs = true
        Task {
            defer { loadingTabs = false }
            let result = await browserReader.browserTabs(id)
            guard account == .signedIn, phase == .asking, !readingScreen else { return }
            switch result {
            case .failure(let error): problems = [error.message(app: name)]
            case .success(let tabs):
                let kept = sources.filter { $0.included || $0.page?.bundle != id }
                let selected = Set(kept.compactMap { $0.page?.key })
                let choices = tabs.compactMap { t -> Source? in
                    guard let page = BrowserPage(tab: t), !selected.contains(page.key) else { return nil }
                    return Source(id: UUID().uuidString, app: t.app, kind: .tab(url: t.url, title: t.title), icon: Self.icon(t.bundle), included: false, page: page)
                }
                sources = choices + kept
                problems = choices.isEmpty ? ["No more web tabs in the front " + name + " window."] : []
            }
        }
    }

    private let browserReader = ScreenReader()
    var tabReader: ((BrowserPage) async -> BrowserPage.Read)?
    func readSelectedTabs() {
        for source in included where source.page != nil && source.tabState == .pending {
            readPage(source.id)
        }
    }

    func readPage(_ id: String) {
        guard let i = sources.firstIndex(where: { $0.id == id && $0.included }),
              let page = sources[i].page else { return }
        let request = UUID()
        sources[i].tabState = .reading(request)
        reviewing = true
        Task { [weak self] in
            guard let self else { return }
            let result: BrowserPage.Read
            if let tabReader { result = await tabReader(page) }
            else { result = await browserReader.readTab(bundle: page.bundle, key: page.key) }
            guard let index = sources.firstIndex(where: { $0.id == id && $0.included && $0.tabState == .reading(request) }) else { return }
            switch result {
            case .local(let lines, let method): sources[index].tabState = .ready(lines, method)
            case .blocked(let reason): sources[index].tabState = .blocked(reason)
            }
        }
    }

    func usePublicPage(_ id: String) {
        guard let i = sources.firstIndex(where: { $0.id == id && $0.included }),
              sources[i].publicURL != nil else { return }
        sources[i].tabState = .publicPage
    }

    func toggle(_ id: String) {
        guard phase != .working, !changing, let i = sources.firstIndex(where: { $0.id == id }) else { return }
        manuallySelected = true
        sources[i].included.toggle()
        if !sources[i].included { sources[i].tabState = .pending }
        else if sources[i].page != nil { readPage(id) }
        if sources[i].included { declinedSources.remove(id) } else { declinedSources.insert(id) }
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
        guard !words.isEmpty, !adding else { return }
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
        if included.contains(where: \.needsRead) {
            reviewing = true
            readSelectedTabs()
            return
        }
        if adding {
            changing = true
            stage = "Reading your selection"
            notice = nil
            callPage("window.origami.append(sources)", ["sources": included.map(\.payload)])
            return
        }
        let reply = goal.trimmingCharacters(in: .whitespacesAndNewlines)
        if question != nil && reply.isEmpty && !previousQuestion.isEmpty {
            notice = "Answer the question or go back to edit your request."
            return
        }
        if reply.isEmpty, let fragment {
            question = "What does “\(fragment)” refer to, and what would you like to do with it?"
            choices = []
            return
        }
        let request = [priorGoal, reply].filter { !$0.isEmpty }.joined(separator: "\n")
        guard request.utf16.count <= 500 else {
            notice = "Shorten your request to 500 characters."
            return
        }
        let context = previousQuestion
        goal = request
        clearQuestion()
        reviewing = false
        preview = []
        for i in sources.indices { sources[i].reading = .waiting; sources[i].note = nil }
        phase = .working
        stage = "Opening workspace"
        ideaTitle = nil
        appId = nil
        notice = nil
        let ask: [String: Any] = ["sources": included.map(\.payload), "goal": goal, "question": context]
        guard presentWorkspace(.build(ask)) else {
            phase = .failed("Couldn’t open the workspace. Your selection is still here.")
            return
        }
        closeForWorkspace()
        clearRequest()
        sources = []
    }

    func stop() {
        restoring = false
        callPage("window.origami.stop()", [:])
        phase = .asking
        preview = []
        stage = nil
    }

    /// Back to asking, keeping what's on screen, for another app.
    func startOver() {
        guard !changing else { return }
        callPage("window.origami.reset()", [:])
        clearRequest()
    }

    private func clearRequest() {
        clearQuestion()
        reviewing = false
        adding = false
        canUndo = false
        preview = []
        feedback = nil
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
        feedback = nil
        stage = "Changing the app"
        callPage("window.origami.change(text)", ["text": text])
    }

    func openInOrigami() {
        guard let appId, let id = UUID(uuidString: appId), presentWorkspace(.saved(id)) else {
            notice = "Couldn’t open the workspace."
            return
        }
        closeForWorkspace()
        startOver()
    }

    static func decodeCard(_ body: [String: Any]) throws -> DesktopCard {
        guard let payload = body["card"] as? [String: Any], JSONSerialization.isValidJSONObject(payload) else {
            throw CocoaError(.coderReadCorrupt)
        }
        let snapshot = try JSONDecoder().decode(DesktopCard.self, from: JSONSerialization.data(withJSONObject: payload))
        guard (1...96).contains(snapshot.rows.count) else { throw CocoaError(.coderReadCorrupt) }
        return snapshot
    }

    func deliver(_ snapshot: DesktopCard, to destination: String?) throws -> Bool {
        switch destination {
        case "checklist": return confirmWidgetCopy(snapshot.remaining(snapshot.initiallyDone))
        case "widget":
            var widget = snapshot
            widget.openWidget = true
            return reviewCard(widget, true)
        case "review": return reviewCard(snapshot, true)
        case "floating": return showCard(snapshot)
        default: throw CocoaError(.coderReadCorrupt)
        }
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
            if account == .signedOut { handle(["type": "signedOut"]) }
        case "signedOut":
            discardDraft()
            if account == .signedIn { widgetDraft = nil }
            clearQuestion()
            restoring = false
            goal = ""
            change = ""
            ideaTitle = nil
            notice = nil
            preview = []
            account = .signedOut
            if phase == .working { phase = .asking }
            changing = false
            pinned = false
            recent = []
            adding = false
            canUndo = false
            appId = nil
            sources = []
            phase = .asking
        case "widgetFailed":
            guard let ticket = body["ticket"] as? String, widgetTickets.remove(ticket) != nil else { return }
            widgetError(body["message"] as? String ?? "Sign in with the same account and try again.")
        case "card", "widget":
            let ticket = body["ticket"] as? String
            if type == "widget" {
                guard let ticket, widgetTickets.remove(ticket) != nil, account == .signedIn else { return }
            } else {
                guard let id = body["appId"] as? String, id == appId, account == .signedIn else { return }
            }
            do {
                let snapshot = try Self.decodeCard(body)
                if let ticket, type == "widget" {
                    let delivered = try deliver(snapshot, to: body["destination"] as? String)
                    callPage("await window.origami.widgetResult(ticket, added)", ["ticket": ticket, "added": delivered])
                } else { card = snapshot }
            } catch {
                if let ticket, type == "widget" {
                    log("Origami: invalid widget: \(error)")
                    callPage("await window.origami.widgetResult(ticket, added)", ["ticket": ticket, "added": false])
                    widgetError("The selected items couldn’t be displayed.")
                    return
                }
                card = nil
                log("Origami: invalid desktop card: \(error)")
                notice = "Couldn’t read the desktop card."
            }
        case "recent":
            recent = (body["apps"] as? [[String: String]] ?? []).compactMap { row in
                guard let id = row["id"], let title = row["title"] else { return nil }
                return Recent(id: id, title: title, pending: row["pending"] == "yes")
            }
        case "clarify":
            guard phase == .working, let prompt = body["question"] as? String else { return }
            priorGoal = goal
            previousQuestion = prompt
            goal = ""
            question = prompt
            choices = body["choices"] as? [String] ?? []
            stage = nil
            phase = .asking
        case "preview":
            guard phase == .working else { return }
            preview = body["rows"] as? [String] ?? []
        case "updated":
            changing = false
            canUndo = true
            stage = nil
            cancelAdding()
            let count = body["count"] as? Int ?? 0
            feedback = "Added \(count) \(count == 1 ? "item" : "items")"
        case "undone":
            changing = false
            stage = nil
            canUndo = false
            feedback = "Change undone"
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
            restoring = false
            preview = []
            changing = false
            adding = false
            feedback = nil
            canUndo = false
            appId = body["appId"] as? String
            ideaTitle = (body["title"] as? String) ?? ideaTitle
            suggestions = body["suggestions"] as? [String] ?? []
            stage = nil
            phase = .showing
        case "changed":
            canUndo = true
            feedback = (body["added"] as? String).map { "Added: " + $0 } ?? "Changes saved"
            stage = nil
            changing = false
            change = ""
        case "failed":
            let message = body["message"] as? String ?? "Something went wrong."
            if restoring {
                restoring = false
                phase = .asking
                ideaTitle = nil
            }
            if account == .checking {
                account = .unreachable(message)
            } else if phase == .showing || adding || phase == .asking {
                stage = nil
                changing = false
                notice = message
            } else {
                phase = .failed(message)
                stage = nil
            }
        case "heard":
            let words = (body["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if words.isEmpty { talkFailed("Didn't catch any words. Try again a little closer to the microphone.") } else { spoke(words) }
        case "heardFailed":
            talkFailed(body["message"] as? String ?? "Couldn't hear that.")
        case "open":
            guard let raw = body["url"] as? String, let url = URL(string: raw), ["http", "https"].contains(url.scheme) else {
                log("Origami: refused to open \(body["url"] ?? "nothing")")
                return
            }
            _ = openURL(url)
        case "focus":
            guard let app = body["app"] as? String else { return }
            let needles = [body["value"] as? String, body["quote"] as? String].compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty }
            if app == FileSource.label {
                let title = body["title"] as? String ?? FileSource.label
                notice = ([title] + needles.suffix(1)).joined(separator: " · ")
                return
            }
            Pointing.point(app: app, title: body["title"] as? String, needles: needles, flavor: ideaTitle.map(Flavor.of)) { [weak self] why in
                self?.notice = why
            }
        default:
            log("Origami: unknown message from the page: \(type)")
        }
    }



    private static func icon(_ bundle: URL?) -> NSImage? {
        bundle.map { NSWorkspace.shared.icon(forFile: $0.path) }
    }
}
