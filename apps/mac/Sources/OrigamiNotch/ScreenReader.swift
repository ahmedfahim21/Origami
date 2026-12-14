import AppKit
import ApplicationServices

/// Reads what's on screen when the person asks: the text of the windows they can see (through
/// Accessibility), what they've selected, and their browser's tabs (through the browser's own
/// scripting). Background suggestions use a separate, opt-in title-only path.
final class ScreenReader: Sendable {
    static let browsers: [String: Browser] = [
        "com.google.Chrome": .chromium, "com.google.Chrome.canary": .chromium, "com.brave.Browser": .chromium,
        "com.microsoft.edgemac": .chromium, "com.vivaldi.Vivaldi": .chromium, "company.thebrowser.Browser": .chromium,
        "com.apple.Safari": .safari,
    ]

    enum Browser { case chromium, safari }

    /// Most apps read, and the most text taken from one window.
    static let maxApps = 4
    static let maxCharsPerWindow = 30_000

    private let queue = DispatchQueue(label: "origami.screen-reader", qos: .userInitiated)

    /// Reads off the main thread (Accessibility calls can block on a slow app) and answers on the main thread.
    func read(front: NSRunningApplication?, windowsOnly: Bool = false, done: @escaping (Context) -> Void) {
        queue.async {
            let context = self.capture(front: front, windowsOnly: windowsOnly)
            DispatchQueue.main.async { done(context) }
        }
    }

    /// A local widget needs just the front selection. Do not enumerate other windows or tabs.
    func selection(front: NSRunningApplication?, done: @escaping (String?) -> Void) {
        queue.async {
            var text: String?
            if let front, AXIsProcessTrusted() {
                let app = AXUIElementCreateApplication(front.processIdentifier)
                AXUIElementSetMessagingTimeout(app, 0.8)
                text = self.selectedText(in: app, bundle: front.bundleIdentifier)
            }
            DispatchQueue.main.async { done(text) }
        }
    }

    struct Context {
        var windows: [Window] = []
        /// The front browser's open tab first when its page couldn't be read from the screen, then the rest.
        var tabs: [Tab] = []
        var selection: Selection?
        var problems: [String] = []
    }

    struct Window { let app: String; let bundle: URL?; let title: String; let lines: [String]; let front: Bool; var tab: Tab? = nil }
    struct Tab { let app: String; let bundle: URL?; let url: String; let title: String; let active: Bool
        var browserID: String? = nil
        var windowID = ""
        var tabID = ""
        var index = 0
        var activeID = ""
    }
    struct Selection { let app: String; let bundle: URL?; let text: String }

    private func capture(front: NSRunningApplication?, windowsOnly: Bool) -> Context {
        var ctx = Context()
        let trusted = AXIsProcessTrusted()
        if !trusted {
            ctx.problems.append("Origami can't read your windows yet. Allow it in System Settings ▸ Privacy & Security ▸ Accessibility, then open Origami again.")
        }
        for app in visibleApps(front: front) {
            let name = app.localizedName ?? app.bundleIdentifier ?? "App"
            let isFront = app.processIdentifier == front?.processIdentifier
            let browser = app.bundleIdentifier.flatMap { Self.browsers[$0] }
            var activeTab: Tab?
            if let browser, !windowsOnly {
                switch tabs(of: app, browser: browser) {
                case .success(let found):
                    activeTab = found.active
                    // The open tab is read from the screen below (it may be signed in); the rest remain metadata until selected.
                    ctx.tabs += found.tabs.filter { $0.url != found.active?.url }
                case .failure(let problem):
                    ctx.problems.append(problem.message(app: name))
                }
            }
            guard trusted else {
                if let activeTab { ctx.tabs.insert(activeTab, at: 0) }
                continue
            }
            let element = AXUIElementCreateApplication(app.processIdentifier)
            AXUIElementSetMessagingTimeout(element, 0.8)
            // Chromium browsers only expose page text to assistive apps that ask for it.
            if browser == .chromium { AXUIElementSetAttributeValue(element, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
            if isFront, let text = selectedText(in: element, bundle: app.bundleIdentifier) { ctx.selection = Selection(app: name, bundle: app.bundleURL, text: text) }
            guard let window = mainWindow(of: element, front: isFront) else { continue }
            let title = string(window, kAXTitleAttribute) ?? name
            let area = activeTab.flatMap { webArea(window, url: $0.url) }
            let lines = text(of: area ?? window, bundle: app.bundleIdentifier)
            if lines.isEmpty {
                if let activeTab { ctx.tabs.insert(activeTab, at: 0) }
                continue
            }
            ctx.windows.append(Window(app: name, bundle: app.bundleURL, title: title, lines: lines, front: isFront, tab: area == nil ? nil : activeTab))
        }
        return ctx
    }

    /// Apps with a window on screen, front to back, the one the person was in first. Not Origami itself.
    private func visibleApps(front: NSRunningApplication?) -> [NSRunningApplication] {
        let me = ProcessInfo.processInfo.processIdentifier
        let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        var pids: [pid_t] = []
        if let front, front.processIdentifier != me { pids.append(front.processIdentifier) }
        for w in info where (w[kCGWindowLayer as String] as? Int) == 0 {
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != me, !pids.contains(pid) else { continue }
            pids.append(pid)
        }
        return pids.compactMap { NSRunningApplication(processIdentifier: $0) }.filter { $0.activationPolicy == .regular }.prefix(Self.maxApps).map { $0 }
    }

    /// Do not traverse window contents, read selections or request new Automation access.
    func titles(front: NSRunningApplication?, done: @escaping ([Suggestions.Title]) -> Void) {
        queue.async {
            var names: [Suggestions.Title] = []
            for app in self.visibleApps(front: front) {
                guard let id = app.bundleIdentifier, let name = app.localizedName else { continue }
                if let browser = Self.browsers[id] {
                    let target = NSAppleEventDescriptor(bundleIdentifier: id)
                    guard AEDeterminePermissionToAutomateTarget(target.aeDesc, typeWildCard, typeWildCard, false) == noErr else { continue }
                    let field = browser == .safari ? "name" : "title"
                    let active = browser == .safari ? "current tab" : "active tab"
                    let script = """
                    with timeout of 2 seconds
                      tell application id "\(id)"
                        if (count of windows) = 0 then return {}
                        tell front window
                          return {\(field) of \(active)} & (\(field) of every tab)
                        end tell
                      end tell
                    end timeout
                    """
                    DispatchQueue.main.sync {
                        var error: NSDictionary?
                        let result = NSAppleScript(source: script)?.executeAndReturnError(&error)
                        if let error { log("Origami: tab title check failed \(error[NSAppleScript.errorNumber] ?? "unknown")"); return }
                        guard let result else { return }
                        for i in 0..<min(24, result.numberOfItems) {
                            if let title = result.atIndex(i + 1)?.stringValue { names.append(.init(app: name, name: title)) }
                        }
                    }
                } else if AXIsProcessTrusted() {
                    let element = AXUIElementCreateApplication(app.processIdentifier)
                    AXUIElementSetMessagingTimeout(element, 0.25)
                    if let window = self.mainWindow(of: element, front: app == front),
                       let title = self.string(window, kAXTitleAttribute) { names.append(.init(app: name, name: title)) }
                }
                if app == front && names.isEmpty { break }
            }
            let result = names
            DispatchQueue.main.async { done(result) }
        }
    }

    func browserTabs(_ id: String) async -> Result<[Tab], TabProblem> {
        await withCheckedContinuation { continuation in
            queue.async {
                let apps = NSRunningApplication.runningApplications(withBundleIdentifier: id)
                guard apps.count == 1, let app = apps.first, let browser = Self.browsers[id] else {
                    continuation.resume(returning: .failure(.failed("open one browser instance first")))
                    return
                }
                continuation.resume(returning: self.tabs(of: app, browser: browser).map { $0.tabs })
            }
        }
    }

    // Notch and widget readers must not interleave temporary selections.
    private static let tabQueue = DispatchQueue(label: "origami.tab-reader", qos: .userInitiated)

    func readTab(bundle: String, key: String) async -> BrowserPage.Read {
        await withCheckedContinuation { continuation in
            Self.tabQueue.async { continuation.resume(returning: self.localTab(bundle: bundle, key: key)) }
        }
    }

    private func localTab(bundle: String, key: String, automatic: Bool = false) -> BrowserPage.Read {
        let missing = BrowserPage.Read.blocked("Keep the original tab in the front browser window. Close duplicates or select the tab again.")
        let apps = NSRunningApplication.runningApplications(withBundleIdentifier: bundle)
        guard let browser = Self.browsers[bundle], apps.count == 1, let app = apps.first else { return missing }
        func resolve() -> Tab? {
            guard case .success(let found) = tabs(of: app, browser: browser) else { return nil }
            let candidates = found.tabs.filter { BrowserPage(tab: $0)?.key == key }
            return candidates.count == 1 ? candidates.first : nil
        }
        guard let tab = resolve(), tab.index > 0 else { return missing }
        if bundle == BraveRead.bundle {
            guard AXIsProcessTrusted(), let selection = BraveRead(tab) else {
                return .blocked("Brave needs Accessibility access and an open tab on this Mac.")
            }
            return selection.read(automatic: automatic, browserActive: app.isActive, select: selection.select) {
                let element = AXUIElementCreateApplication(app.processIdentifier)
                AXUIElementSetMessagingTimeout(element, 0.5)
                AXUIElementSetAttributeValue(element, "AXManualAccessibility" as CFString, kCFBooleanTrue)
                let deadline = ProcessInfo.processInfo.systemUptime + 2
                repeat {
                    if selection.isCurrent(url: tab.url),
                       let window = mainWindow(of: element, front: false),
                       let area = webArea(window, url: tab.url) {
                        let lines = text(of: area, bundle: bundle)
                        if !lines.isEmpty, selection.isCurrent(url: tab.url) {
                            return .local(lines, "Accessibility")
                        }
                    }
                    Thread.sleep(forTimeInterval: 0.08)
                } while ProcessInfo.processInfo.systemUptime < deadline
                log("Origami: Brave did not expose the selected page to Accessibility")
                return .blocked("Wait for the Brave page to load and retry, or capture a region.")
            }
        }
        // Only allowlisted bundle IDs and integer indices enter the script.
        // Safari exposes tab text natively. Chromium may disallow Apple Events JS.
        let read = browser == .safari ? "set pageText to text of t" :
            #"set pageText to execute t javascript "document.body?.innerText.slice(0,30000) || ''""#
        let source = """
        with timeout of 4 seconds
          tell application id "\(bundle)"
            set w to front window
            set t to tab \(tab.index) of w
            set beforeURL to URL of t
            \(read)
            return {beforeURL, URL of t, pageText, (id of w) as text, \(browser == .safari ? "\"\"" : "(id of t) as text")}
          end tell
        end timeout
        """
        var result: NSAppleEventDescriptor?
        var error: NSDictionary?
        DispatchQueue.main.sync { result = NSAppleScript(source: source)?.executeAndReturnError(&error) }
        if let error {
            log("Origami: local tab read failed for \(bundle), Apple event \(error[NSAppleScript.errorNumber] ?? "unknown")")
        }
        guard let after = resolve() else { return missing }
        if let result, result.numberOfItems == 5,
           result.atIndex(1)?.stringValue == tab.url, result.atIndex(2)?.stringValue == tab.url,
           result.atIndex(4)?.stringValue == tab.windowID, result.atIndex(5)?.stringValue == tab.tabID,
           let raw = result.atIndex(3)?.stringValue {
            let lines = BrowserPage.lines(raw)
            if !lines.isEmpty { return .local(lines, "Browser") }
        }
        // Never switch tabs or capture a whole display during a background check.
        if after.active, AXIsProcessTrusted() {
            let element = AXUIElementCreateApplication(app.processIdentifier)
            AXUIElementSetMessagingTimeout(element, 0.6)
            if browser == .chromium { AXUIElementSetAttributeValue(element, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
            if let window = mainWindow(of: element, front: false),
               let area = webArea(window, url: after.url) {
                let lines = text(of: area, bundle: bundle)
                if !lines.isEmpty, resolve()?.active == true { return .local(lines, "Accessibility") }
            }
        }
        return .blocked("Open this tab in \(tab.app) and retry, or use Capture to select a region for OCR.")
    }

    private func webArea(_ element: AXUIElement, url: String, depth: Int = 0) -> AXUIElement? {
        guard depth < 16 else { return nil }
        let role = string(element, kAXRoleAttribute)
        if role == "AXWebArea" {
            return (value(element, kAXURLAttribute) as? URL)?.absoluteString == url ? element : nil
        }
        guard !Self.skipped.contains(role ?? ""), let children = value(element, kAXChildrenAttribute) as? [AXUIElement] else { return nil }
        for child in children.prefix(60) {
            if let match = webArea(child, url: url, depth: depth + 1) { return match }
        }
        return nil
    }

    /// Resolve exactly one visible window of the approved app. Never use the front
    /// window as a substitute if a document was renamed, closed or duplicated.
    func approvedLines(_ sources: [LiveContext.Source], automatic: Bool) async -> [String: [String]] {
        guard sources.contains(where: { !$0.app.isEmpty }) else { return [:] }
        return await withCheckedContinuation { continuation in
            Self.tabQueue.async {
                var result: [String: [String]] = [:]
                for source in sources where !source.app.isEmpty {
                    if let key = source.tabKey, let bundle = source.bundle {
                        if case .local(let lines, _) = self.localTab(bundle: bundle, key: key, automatic: automatic) { result[source.id] = lines }
                        continue
                    }
                    guard AXIsProcessTrusted() else { continue }
                    let apps = NSWorkspace.shared.runningApplications.filter { !$0.isHidden && $0.localizedName == source.app }
                    guard apps.count == 1, let app = apps.first, app.bundleIdentifier == source.bundle,
                          let bundle = app.bundleIdentifier, Self.browsers[bundle] == nil else { continue }
                    let element = AXUIElementCreateApplication(app.processIdentifier)
                    AXUIElementSetMessagingTimeout(element, 0.5)
                    guard let windows = self.value(element, kAXWindowsAttribute) as? [AXUIElement] else { continue }
                    let matches = windows.filter { self.string($0, kAXTitleAttribute) == source.title }
                    guard matches.count == 1, let window = matches.first,
                          (self.value(window, kAXMinimizedAttribute) as? Bool) != true else { continue }
                    let lines = self.text(of: window, bundle: bundle)
                    guard !lines.isEmpty, self.string(window, kAXTitleAttribute) == source.title else { continue }
                    result[source.id] = lines
                }
                continuation.resume(returning: result)
            }
        }
    }

    // MARK: Accessibility

    private func value(_ element: AXUIElement, _ attribute: String) -> AnyObject? {
        var out: AnyObject?
        return AXUIElementCopyAttributeValue(element, attribute as CFString, &out) == .success ? out : nil
    }

    private func string(_ element: AXUIElement, _ attribute: String) -> String? {
        (value(element, attribute) as? String).flatMap { $0.isEmpty ? nil : $0 }
    }

    private func mainWindow(of app: AXUIElement, front: Bool) -> AXUIElement? {
        for attribute in front ? [kAXFocusedWindowAttribute, kAXMainWindowAttribute] : [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
            if let w = value(app, attribute), CFGetTypeID(w) == AXUIElementGetTypeID() { return (w as! AXUIElement) }
        }
        let windows = value(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
        return windows.first { (value($0, kAXMinimizedAttribute) as? Bool) != true }
    }

    private func selectedText(in app: AXUIElement, bundle: String?) -> String? {
        guard let focused = value(app, kAXFocusedUIElementAttribute), CFGetTypeID(focused) == AXUIElementGetTypeID() else { return nil }
        let target = focused as! AXUIElement
        guard string(target, kAXSubroleAttribute) != "AXSecureTextField" else { return nil }
        if let selection = string(target, kAXSelectedTextAttribute)?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty {
            return selection
        }
        guard bundle == "com.apple.finder" else { return nil }
        // Finder selections are rows, not text. Only take their display names, never file paths or contents.
        for attribute in [kAXSelectedRowsAttribute, kAXSelectedChildrenAttribute] {
            guard let selected = value(target, attribute) as? [AXUIElement] else { continue }
            let names = selected.prefix(96).compactMap { row -> String? in
                if let url = value(row, kAXURLAttribute) as? URL, url.isFileURL { return url.lastPathComponent }
                return string(row, kAXTitleAttribute)?.nilIfEmpty
            }
            if !names.isEmpty { return names.joined(separator: "\n") }
        }
        return nil
    }

    /// Roles whose text is chrome, not content.
    private static let skipped: Set<String> = ["AXMenuBar", "AXMenu", "AXMenuItem", "AXScrollBar", "AXToolbar", "AXTabGroup", "AXSplitter", "AXImage", "AXValueIndicator"]
    private static let textRoles: Set<String> = ["AXStaticText", "AXTextArea", "AXTextField", "AXHeading", "AXCell"]

    /// A window's visible text, in reading order, as lines.
    func text(of window: AXUIElement, bundle: String?) -> [String] {
        var lines: [String] = []
        var chars = 0
        var visited = 0
        var reminderRows: [String] = []
        var noteBody: [String] = []
        func walk(_ element: AXUIElement, depth: Int) {
            guard depth < 60, visited < 8000, chars < Self.maxCharsPerWindow else { return }
            visited += 1
            let role = string(element, kAXRoleAttribute) ?? ""
            if Self.skipped.contains(role) || string(element, kAXSubroleAttribute) == "AXSecureTextField" { return }
            if bundle == "com.apple.reminders", role == "AXCheckBox",
               let name = string(element, kAXTitleAttribute)?.nilIfEmpty ?? string(element, kAXDescriptionAttribute)?.nilIfEmpty {
                let done = (value(element, kAXValueAttribute) as? NSNumber)?.boolValue ?? false
                let line = Self.reminderLine(name, done: done)
                if let line {
                    reminderRows.append(line)
                    chars += line.count
                    return
                }
            }
            if Self.textRoles.contains(role), let text = string(element, kAXValueAttribute) ?? string(element, kAXTitleAttribute) {
                let start = lines.count
                for line in text.components(separatedBy: .newlines) {
                    let clean = line.trimmingCharacters(in: .whitespaces)
                    guard !clean.isEmpty, clean != lines.last || clean.contains(where: \.isNumber) else { continue }
                    guard chars < Self.maxCharsPerWindow else { break }
                    let part = String(clean.prefix(Self.maxCharsPerWindow - chars))
                    lines.append(part)
                    chars += part.count
                }
                // A text area's value already holds everything inside it.
                if role == "AXTextArea" {
                    if bundle == "com.apple.Notes", lines.count - start > noteBody.count {
                        noteBody = Array(lines.dropFirst(start))
                    }
                    return
                }
            }
            for child in value(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] { walk(child, depth: depth + 1) }
        }
        walk(window, depth: 0)
        if !noteBody.isEmpty { return noteBody }
        if !reminderRows.isEmpty { return reminderRows }
        return lines
    }

    static func reminderLine(_ name: String, done: Bool) -> String? {
        let cleaned = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty, !["complete", "mark as completed", "completed", "incomplete", "reminder"].contains(cleaned.lowercased()) else { return nil }
        return (done ? "☑ " : "☐ ") + String(cleaned.prefix(500))
    }

    // MARK: Browser tabs

    enum TabProblem: Error {
        case notAllowed
        case failed(String)

        func message(app: String) -> String {
            switch self {
            case .notAllowed: return "Origami can't see \(app)'s tabs. Allow it in System Settings ▸ Privacy & Security ▸ Automation."
            case .failed(let why): return "Couldn't read \(app)'s tabs: \(why)"
            }
        }
    }

    /// The front window's tabs. NSAppleScript only runs on the main thread, so this waits for it there.
    private func tabs(of app: NSRunningApplication, browser: Browser) -> Result<(tabs: [Tab], active: Tab?), TabProblem> {
        guard let id = app.bundleIdentifier else { return .failure(.failed("it has no bundle identifier")) }
        let name = app.localizedName ?? id
        let source: String
        switch browser {
        case .chromium:
            source = """
            tell application id "\(id)"
              if (count of windows) = 0 then return {0, {}, ""}
              set w to front window
              set out to {}
              repeat with t in tabs of w
                set end of out to {URL of t, title of t, (id of t) as text}
              end repeat
              return {active tab index of w, out, (id of w) as text}
            end tell
            """
        case .safari:
            source = """
            tell application id "\(id)"
              if (count of windows) = 0 then return {0, {}, ""}
              set w to front window
              set out to {}
              repeat with t in tabs of w
                set end of out to {URL of t, name of t, ""}
              end repeat
              return {index of current tab of w, out, (id of w) as text}
            end tell
            """
        }
        var result: NSAppleEventDescriptor?
        var error: NSDictionary?
        DispatchQueue.main.sync {
            result = NSAppleScript(source: "with timeout of 4 seconds\n" + source + "\nend timeout")?.executeAndReturnError(&error)
        }
        if let error {
            let code = error[NSAppleScript.errorNumber] as? Int ?? 0
            if code == -1743 { return .failure(.notAllowed) }
            return .failure(.failed(error[NSAppleScript.errorMessage] as? String ?? "AppleScript error \(code)"))
        }
        guard let result, result.numberOfItems == 3, let windowID = result.atIndex(3)?.stringValue, let list = result.atIndex(2) else { return .failure(.failed("it answered in an unexpected way")) }
        let activeIndex = Int(result.atIndex(1)?.int32Value ?? 0)
        let tabs: [Tab] = (0..<list.numberOfItems).compactMap { i in
            guard let row = list.atIndex(i + 1), row.numberOfItems == 3,
                  let url = row.atIndex(1)?.stringValue, url.hasPrefix("http") else { return nil }
            return Tab(app: name, bundle: app.bundleURL, url: url, title: row.atIndex(2)?.stringValue ?? "",
                       active: i + 1 == activeIndex, browserID: id, windowID: windowID,
                       tabID: row.atIndex(3)?.stringValue ?? "", index: i + 1,
                       activeID: activeIndex > 0 ? list.atIndex(activeIndex)?.atIndex(3)?.stringValue ?? "" : "")
        }
        return .success((tabs, tabs.first { $0.active }))
    }
}

/// Brings a window forward when the person clicks a source that came from it.
enum WindowFocus {
    static func bring(app name: String, title: String?) {
        guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName == name }) else {
            log("Origami: \(name) isn't running any more")
            NSSound.beep()
            return
        }
        app.activate()
        guard let title, AXIsProcessTrusted() else { return }
        let element = AXUIElementCreateApplication(app.processIdentifier)
        var windows: AnyObject?
        guard AXUIElementCopyAttributeValue(element, kAXWindowsAttribute as CFString, &windows) == .success else { return }
        for w in windows as? [AXUIElement] ?? [] {
            var t: AnyObject?
            if AXUIElementCopyAttributeValue(w, kAXTitleAttribute as CFString, &t) == .success, (t as? String) == title {
                AXUIElementPerformAction(w, kAXRaiseAction as CFString)
                return
            }
        }
    }
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
