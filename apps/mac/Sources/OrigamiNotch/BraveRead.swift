import AppKit

/// Brave only exposes the selected page to macOS Accessibility. Keep the
/// selection scoped to a verified window, even if tabs are reordered.
struct BraveRead {
    static let bundle = "com.brave.Browser"
    let window: Int
    let previous: Int
    let target: Int

    init?(_ tab: ScreenReader.Tab) {
        guard tab.browserID == Self.bundle, let window = Int(tab.windowID),
              let previous = Int(tab.activeID), let target = Int(tab.tabID),
              window > 0, previous > 0, target > 0 else { return nil }
        self.window = window
        self.previous = previous
        self.target = target
    }

    func read(automatic: Bool, browserActive: Bool,
              select: (Int, Int) -> Bool, capture: () -> BrowserPage.Read) -> BrowserPage.Read {
        guard previous != target else { return capture() }
        guard !automatic || !browserActive else {
            return .blocked("Brave is in use. Choose Check now when you’re ready.")
        }
        guard select(previous, target) else {
            return .blocked("Brave changed tabs. Select the page again.")
        }
        // Only undo a switch we made. A newer selection takes priority.
        defer {
            if !select(target, previous) { log("Origami: Brave selection changed or restore unavailable") }
        }
        return capture()
    }

    /// Verify just the current page. Enumerating all tabs again while the
    /// requested page is on screen makes the switch visible for much longer.
    func isCurrent(url: String) -> Bool {
        let source = """
        with timeout of 2 seconds
          tell application id "com.brave.Browser"
            if (count of windows) = 0 then return {}
            set w to front window
            set t to active tab of w
            return {(id of w) as text, (id of t) as text, URL of t, loading of t}
          end tell
        end timeout
        """
        return DispatchQueue.main.sync {
            var error: NSDictionary?
            let response = NSAppleScript(source: source)?.executeAndReturnError(&error)
            if let error {
                log("Origami: Brave tab check failed, Apple event \(error[NSAppleScript.errorNumber] ?? "unknown")")
                return false
            }
            guard let response, response.numberOfItems == 4 else { return false }
            return response.atIndex(1)?.stringValue == String(window)
                && response.atIndex(2)?.stringValue == String(target)
                && response.atIndex(3)?.stringValue == url
                && response.atIndex(4)?.booleanValue == false
        }
    }

    /// Only numeric identities enter this command. No page script, URL,
    /// activation of Brave, clipboard or browser security preference involved.
    func select(from: Int, to: Int) -> Bool {
        let source = """
        with timeout of 2 seconds
          tell application id "com.brave.Browser"
            if (count of windows) = 0 then return false
            set w to front window
            if ((id of w) as text) is not "\(window)" then return false
            set ids to id of every tab of w
            repeat with n from 1 to count of ids
              if ((item n of ids) as text) is "\(to)" then
                if ((id of active tab of w) as text) is not "\(from)" then return false
                if ((id of tab n of w) as text) is not "\(to)" then return false
                set active tab index of w to n
                return true
              end if
            end repeat
            return false
          end tell
        end timeout
        """
        return DispatchQueue.main.sync {
            var error: NSDictionary?
            let response = NSAppleScript(source: source)?.executeAndReturnError(&error)
            if let error {
                log("Origami: Brave selection failed, Apple event \(error[NSAppleScript.errorNumber] ?? "unknown")")
            }
            return response?.booleanValue == true
        }
    }
}
