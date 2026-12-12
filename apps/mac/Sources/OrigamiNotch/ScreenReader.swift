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

    struct Window { let app: String; let bundle: URL?; let title: String; let lines: [String]; let front: Bool }
    struct Tab { let app: String; let bundle: URL?; let url: String; let title: String; let active: Bool }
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
                    // The open tab is read from the screen below (it may be signed in); the rest go to the server.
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
            if !windowsOnly, isFront, let text = selectedText(in: element, bundle: app.bundleIdentifier) { ctx.selection = Selection(app: name, bundle: app.bundleURL, text: text) }
            guard let window = mainWindow(of: element, front: isFront) else { continue }
            let title = string(window, kAXTitleAttribute) ?? name
            let lines = text(of: window, bundle: app.bundleIdentifier)
            if lines.isEmpty {
                if let activeTab { ctx.tabs.insert(activeTab, at: 0) }
                continue
            }
            ctx.windows.append(Window(app: name, bundle: app.bundleURL, title: title, lines: lines, front: isFront))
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

    /// Resolve exactly one visible window of the approved app. Never use the front
    /// window as a substitute if a document was renamed, closed or duplicated.
    func approvedLines(_ sources: [LiveContext.Source]) async -> [String: [String]] {
        guard AXIsProcessTrusted(), sources.contains(where: { !$0.app.isEmpty }) else { return [:] }
        return await withCheckedContinuation { continuation in
            queue.async {
                var result: [String: [String]] = [:]
                for source in sources where !source.app.isEmpty {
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
              if (count of windows) = 0 then return {0, {}}
              set w to front window
              set out to {}
              repeat with t in tabs of w
                set end of out to (URL of t) & (character id 9) & (title of t)
              end repeat
              return {active tab index of w, out}
            end tell
            """
        case .safari:
            source = """
            tell application id "\(id)"
              if (count of windows) = 0 then return {0, {}}
              set w to front window
              set out to {}
              repeat with t in tabs of w
                set end of out to (URL of t) & (character id 9) & (name of t)
              end repeat
              return {index of current tab of w, out}
            end tell
            """
        }
        var result: NSAppleEventDescriptor?
        var error: NSDictionary?
        DispatchQueue.main.sync {
            result = NSAppleScript(source: source)?.executeAndReturnError(&error)
        }
        if let error {
            let code = error[NSAppleScript.errorNumber] as? Int ?? 0
            if code == -1743 { return .failure(.notAllowed) }
            return .failure(.failed(error[NSAppleScript.errorMessage] as? String ?? "AppleScript error \(code)"))
        }
        guard let result, result.numberOfItems == 2, let list = result.atIndex(2) else { return .failure(.failed("it answered in an unexpected way")) }
        let activeIndex = Int(result.atIndex(1)?.int32Value ?? 0)
        let tabs: [Tab] = (0..<list.numberOfItems).compactMap { i in
            guard let line = list.atIndex(i + 1)?.stringValue else { return nil }
            let parts = line.split(separator: "\t", maxSplits: 1).map(String.init)
            guard let url = parts.first, url.hasPrefix("http") else { return nil }
            return Tab(app: name, bundle: app.bundleURL, url: url, title: parts.count > 1 ? parts[1] : url, active: i + 1 == activeIndex)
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
