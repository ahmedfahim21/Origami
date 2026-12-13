import AppKit
import SwiftUI

/// Pointing: when you click a value in an app that came from a window on your Mac, Origami
/// brings that window forward, finds the value in it through Accessibility, and rings it on
/// screen for a moment, so you can see exactly where the number came from.
enum TextMatch {
    /// Where the first needle that appears sits in `text`, matching case and spacing loosely.
    /// Needles go most exact first (the value, then the quote around it).
    static func range(in text: String, needles: [String]) -> Range<String.Index>? {
        for needle in needles {
            let n = needle.trimmingCharacters(in: .whitespacesAndNewlines)
            guard n.count >= 2 else { continue }
            if let r = text.range(of: n, options: [.caseInsensitive, .diacriticInsensitive]) { return r }
            // Pages wrap and double-space text; let any run of spaces stand for one.
            let pattern = n.split(whereSeparator: \.isWhitespace).map { NSRegularExpression.escapedPattern(for: String($0)) }.joined(separator: "\\s+")
            if let r = text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) { return r }
        }
        return nil
    }

    static func anchored(in text: String, needles: [String], anchor: String?) -> Range<String.Index>? {
        guard let anchor, let line = range(in: text, needles: [anchor]) else { return nil }
        for needle in needles {
            if let hit = text.range(of: needle, options: [.caseInsensitive, .diacriticInsensitive], range: line) { return hit }
        }
        return nil
    }

    /// Accessibility gives rectangles from the top-left of the main screen; AppKit wants them
    /// from the bottom-left.
    static func cocoaRect(fromAX r: CGRect, mainScreenHeight h: CGFloat) -> CGRect {
        CGRect(x: r.minX, y: h - r.maxY, width: r.width, height: r.height)
    }
}

/// Finds text in a window's Accessibility tree and says where it is on screen.
enum ScreenFinder {
    private static let textRoles: Set<String> = ["AXStaticText", "AXTextArea", "AXTextField", "AXCell", "AXHeading", "AXLink", "AXButton"]

    /// The on-screen rectangle (AX coordinates) of the best match: the smallest element holding
    /// it, narrowed to the exact characters when the element can say where they are.
    static func find(_ needles: [String], in window: AXUIElement, anchor: String? = nil) -> CGRect? {
        var best: (rect: CGRect, area: CGFloat, anchored: Bool)?
        var visited = 0
        func walk(_ el: AXUIElement, depth: Int) {
            guard depth < 40, visited < 6000 else { return }
            visited += 1
            let role = string(el, kAXRoleAttribute) ?? ""
            if textRoles.contains(role), let text = string(el, kAXValueAttribute) ?? string(el, kAXTitleAttribute) ?? string(el, kAXDescriptionAttribute) {
                let exact = TextMatch.anchored(in: text, needles: needles, anchor: anchor)
                if let range = exact ?? TextMatch.range(in: text, needles: needles),
                   let rect = bounds(of: range, in: text, el) ?? frame(el), rect.width > 0, rect.height > 0 {
                    let area = rect.width * rect.height
                    let anchored = exact != nil
                    if best == nil || (anchored && !best!.anchored) || (anchored == best!.anchored && area < best!.area) {
                        best = (rect, area, anchored)
                    }
                }
            }
            for child in value(el, kAXChildrenAttribute) as? [AXUIElement] ?? [] { walk(child, depth: depth + 1) }
        }
        walk(window, depth: 0)
        return best?.rect
    }

    static func frontWindow(of pid: pid_t, titled title: String?) -> AXUIElement? {
        let el = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(el, 0.8)
        let windows = value(el, kAXWindowsAttribute) as? [AXUIElement] ?? []
        if let title, let w = windows.first(where: { string($0, kAXTitleAttribute) == title }) { return w }
        if let w = value(el, kAXFocusedWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() { return (w as! AXUIElement) }
        return windows.first
    }

    private static func bounds(of r: Range<String.Index>, in text: String, _ el: AXUIElement) -> CGRect? {
        var cf = CFRange(location: text.utf16.distance(from: text.startIndex, to: r.lowerBound), length: text.utf16.distance(from: r.lowerBound, to: r.upperBound))
        guard let range = AXValueCreate(.cfRange, &cf) else { return nil }
        var out: AnyObject?
        guard AXUIElementCopyParameterizedAttributeValue(el, kAXBoundsForRangeParameterizedAttribute as CFString, range, &out) == .success, let v = out, CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
        var rect = CGRect.zero
        return AXValueGetValue(v as! AXValue, .cgRect, &rect) ? rect : nil
    }

    private static func frame(_ el: AXUIElement) -> CGRect? {
        guard let p = value(el, kAXPositionAttribute), let s = value(el, kAXSizeAttribute),
              CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
        var point = CGPoint.zero, size = CGSize.zero
        guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
        return CGRect(origin: point, size: size)
    }

    private static func value(_ el: AXUIElement, _ attr: String) -> AnyObject? {
        var out: AnyObject?
        return AXUIElementCopyAttributeValue(el, attr as CFString, &out) == .success ? out : nil
    }

    private static func string(_ el: AXUIElement, _ attr: String) -> String? { value(el, attr) as? String }
}

/// Clicking a value from a window on this Mac: bring the window forward, then ring the value.
@MainActor
enum Pointing {
    private static var request = 0
    private static let queue = DispatchQueue(label: "app.origami.pointing", qos: .userInitiated)
    /// How long the window gets to come forward before Origami measures where things are.
    static let settle: TimeInterval = 0.3

    /// `missed` says, in the person's words, why nothing could be ringed.
    static func point(app name: String, title: String?, needles: [String], flavor: Flavor?, anchor: String? = nil, missed: @escaping (String) -> Void) {
        request += 1
        let token = request
        WindowFocus.bring(app: name, title: title)
        guard !needles.isEmpty else { return }
        guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName == name }) else { return missed("That window has closed.") }
        guard AXIsProcessTrusted() else {
            missed("Allow Origami under Accessibility to point at where values are.")
            return
        }
        let pid = app.processIdentifier
        queue.asyncAfter(deadline: .now() + settle) {
            let rect = ScreenFinder.frontWindow(of: pid, titled: title).flatMap { ScreenFinder.find(needles, in: $0, anchor: anchor) }
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard token == request else { return }
                    if let rect {
                        PointerOverlay.shared.show(axRect: rect, flavor: flavor)
                    } else {
                        log("Origami: no matching text in target window")
                        missed("Couldn’t find “\(needles[0].prefix(40))” in \(name) now. The window is in front for you to look.")
                    }
                }
            }
        }
    }
}

/// The ring itself: a see-through window over everything, which clicks pass straight through.
@MainActor
final class PointerOverlay {
    static let shared = PointerOverlay()
    private var panel: NSPanel?
    private var hide: DispatchWorkItem?

    /// How long the ring stays before it fades.
    static let hold: TimeInterval = 2.4

    func show(axRect: CGRect, flavor: Flavor?) {
        guard let main = NSScreen.screens.first else { return }
        let rect = TextMatch.cocoaRect(fromAX: axRect, mainScreenHeight: main.frame.height).insetBy(dx: -8, dy: -6)
        let frame = rect.insetBy(dx: -20, dy: -20) // room for Ori beside the ring
        let panel = self.panel ?? Self.makePanel()
        self.panel = panel
        let reduce = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        panel.contentView = NSHostingView(rootView: Ring(flavor: flavor, reduceMotion: reduce))
        panel.setFrame(frame, display: true)
        panel.orderFrontRegardless()
        hide?.cancel()
        let work = DispatchWorkItem { [weak self, weak panel] in
            guard let self, let panel, panel === self.panel else { return }
            // Retire this window before fading. A new result owns a different panel.
            self.panel = nil
            NSAnimationContext.runAnimationGroup({ ctx in
                ctx.duration = Motion.closeDuration
                ctx.timingFunction = Motion.easeOut
                panel.animator().alphaValue = 0
            }, completionHandler: { panel.orderOut(nil) })
        }
        hide = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.hold, execute: work)
    }

    private static func makePanel() -> NSPanel {
        let p = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        p.level = .statusBar
        p.isOpaque = false
        p.backgroundColor = .clear
        p.hasShadow = false
        p.ignoresMouseEvents = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        return p
    }
}

/// Grows from 0.95 with a strong ease-out (never from nothing), Ori pleased at its corner.
private struct Ring: View {
    let flavor: Flavor?
    let reduceMotion: Bool
    @State private var shown = false

    var body: some View {
        let tint = flavor?.color ?? .white
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(tint.opacity(0.18))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(tint, lineWidth: 3))
                .padding(20)
            Ori(flavor: flavor, mood: .done, size: 26)
                .offset(x: 4, y: 2)
        }
        .scaleEffect(shown || reduceMotion ? 1 : 0.95)
        .opacity(shown ? 1 : 0)
        .onAppear {
            withAnimation(.timingCurve(0.23, 1, 0.32, 1, duration: 0.22)) { shown = true }
        }
    }
}
