import AppKit
import ScreenCaptureKit
import Vision

/// The explicit menu command can request access before a person takes their first capture.
enum ScreenAccess {
    static func request(check: () -> Bool = CGPreflightScreenCaptureAccess,
                        prompt: () -> Bool = CGRequestScreenCaptureAccess) -> Bool {
        check() || prompt() || check()
    }

    @MainActor static func showSetup() {
        let bundle = Bundle.main.bundleURL
        log("Origami: Screen Recording is unavailable for \(bundle.path)")
        let alert = NSAlert()
        alert.messageText = "Allow screen capture for Origami"
        alert.informativeText = """
        In Privacy & Security → Screen & System Audio Recording, turn on Origami. If it’s missing, click + and select this copy of Origami.app.

        \(bundle.path)

        Quit and reopen Origami if macOS asks. Origami captures the area you select without system audio.
        """
        alert.addButton(withTitle: "Open Settings")
        alert.addButton(withTitle: "Show in Finder")
        alert.addButton(withTitle: "Cancel")
        switch alert.runModal() {
        case .alertFirstButtonReturn:
            if !NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")!) {
                log("Origami: unable to open Screen Recording settings")
                NSWorkspace.shared.activateFileViewerSelecting([bundle])
            }
        case .alertSecondButtonReturn:
            NSWorkspace.shared.activateFileViewerSelecting([bundle])
        default: break
        }
    }
}

/// Something the person boxed on screen: a picture of it, and its text read on this Mac.
struct Shot {
    let id = UUID()
    /// The app whose window was under the box's centre.
    let app: String
    let image: CGImage
    /// PNG, at most `maxSide` pixels on its longest side, for sending.
    let png: Data
    /// Recognised text, top to bottom.
    let lines: [String]

    var needsPicture: Bool { lines.joined(separator: " ").utf16.count < 60 }

    static let maxSide: CGFloat = 1568

    var title: String { lines.first.map { String($0.prefix(60)) } ?? "Picture from \(app)" }
}

/// Lets the person drag a box over anything on any screen, then captures and reads it.
final class RegionPicker {
    enum Failure: Error, CustomStringConvertible {
        case notAllowed
        case capture(Error)
        case noDisplay

        var description: String {
            switch self {
            case .notAllowed: return "Origami needs Screen Recording to see what you select. Allow it in System Settings ▸ Privacy & Security ▸ Screen & System Audio Recording, then try again."
            case .capture(let e): return "Couldn't capture the selection: \(e.localizedDescription)"
            case .noDisplay: return "Couldn't find the screen you selected on."
            }
        }
    }

    private var overlays: [SelectionWindow] = []
    private var done: ((Result<Shot, Failure>?) -> Void)?

    /// Shows the crosshair on every screen. `done` gets nil when the person cancels with Esc or a click.
    func pick(done: @escaping (Result<Shot, Failure>?) -> Void) {
        // Let ScreenCaptureKit authorize the actual selection. A stale Core Graphics
        // preflight must not block a working capture or prompt when the picker is cancelled.
        self.done = done
        overlays = NSScreen.screens.map { screen in
            let w = SelectionWindow(screen: screen) { [weak self] rect in self?.finish(rect: rect, on: screen) }
            w.makeKeyAndOrderFront(nil)
            return w
        }
        NSApp.activate()
        NSCursor.crosshair.push()
    }

    private func finish(rect: NSRect?, on screen: NSScreen) {
        guard self.done != nil else { return }
        NSCursor.pop()
        let windowNumbers = overlays.map { CGWindowID($0.windowNumber) }
        overlays.forEach { $0.orderOut(nil) }
        overlays = []
        let done = self.done
        self.done = nil
        guard let rect, rect.width >= 8, rect.height >= 8 else { return done?(nil) ?? () }
        Task {
            let result = await Self.capture(rect: rect, on: screen, hiding: windowNumbers)
            await MainActor.run { done?(result) }
        }
    }

    /// `rect` is in global AppKit coordinates (origin bottom-left of the main screen).
    static func capture(rect: NSRect, on screen: NSScreen, hiding: [CGWindowID]) async -> Result<Shot, Failure> {
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            let displayID = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID
            guard let display = content.displays.first(where: { $0.displayID == displayID }) else { return .failure(.noDisplay) }
            let mine = content.windows.filter { hiding.contains($0.windowID) || $0.owningApplication?.processID == ProcessInfo.processInfo.processIdentifier }
            let filter = SCContentFilter(display: display, excludingWindows: mine)
            let config = SCStreamConfiguration()
            // ScreenCaptureKit wants the box relative to the display, with y growing downward.
            let local = NSRect(x: rect.minX - screen.frame.minX, y: screen.frame.maxY - rect.maxY, width: rect.width, height: rect.height)
            config.sourceRect = local
            let scale = screen.backingScaleFactor
            config.width = Int(rect.width * scale)
            config.height = Int(rect.height * scale)
            config.showsCursor = false
            config.capturesAudio = false
            let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
            let app = appUnder(point: NSPoint(x: rect.midX, y: rect.midY)) ?? "Screen"
            return .success(Shot(app: app, image: image, png: png(of: image, maxSide: Shot.maxSide), lines: recognise(image)))
        } catch {
            let failure = error as NSError
            log("Origami: ScreenCaptureKit domain=\(failure.domain) code=\(failure.code) preflight=\(CGPreflightScreenCaptureAccess())")
            if failure.domain == SCStreamErrorDomain && failure.code == SCStreamError.Code.userDeclined.rawValue {
                return .failure(.notAllowed)
            }
            return .failure(.capture(error))
        }
    }

    /// Text in the picture, read with Apple's on-device recogniser, in reading order.
    static func recognise(_ image: CGImage) -> [String] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.automaticallyDetectsLanguage = true
        do {
            try VNImageRequestHandler(cgImage: image).perform([request])
        } catch {
            log("Origami: text recognition failed: \(error)")
            return []
        }
        let found = (request.results ?? []).compactMap { o -> (CGRect, String)? in
            guard let text = o.topCandidates(1).first?.string else { return nil }
            return (o.boundingBox, text)
        }
        return readingOrder(found)
    }

    /// Lines top to bottom, and left to right within a line. Vision's boxes have y growing upward.
    static func readingOrder(_ boxes: [(CGRect, String)]) -> [String] {
        // A pairwise "same row" tolerance isn't transitive, so group before sorting by x.
        var rows: [[(CGRect, String)]] = []
        for box in boxes.sorted(by: { $0.0.midY > $1.0.midY }) {
            if let first = rows.last?.first,
               abs(first.0.midY - box.0.midY) < min(first.0.height, box.0.height) / 2 {
                rows[rows.count - 1].append(box)
            } else {
                rows.append([box])
            }
        }
        return rows.map { row in
            row.sorted { $0.0.minX < $1.0.minX }.map(\.1).joined(separator: " | ")
        }
    }

    static func png(of image: CGImage, maxSide: CGFloat) -> Data {
        let longest = CGFloat(max(image.width, image.height))
        let scale = min(1, maxSide / longest)
        let size = NSSize(width: (CGFloat(image.width) * scale).rounded(), height: (CGFloat(image.height) * scale).rounded())
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSGraphicsContext.current?.imageInterpolation = .high
        NSImage(cgImage: image, size: .zero).draw(in: NSRect(origin: .zero, size: size))
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])!
    }

    /// The app owning the frontmost normal window at a point (global AppKit coordinates).
    static func appUnder(point: NSPoint) -> String? {
        let me = ProcessInfo.processInfo.processIdentifier
        let mainHeight = NSScreen.screens.first?.frame.maxY ?? 0
        let flipped = CGPoint(x: point.x, y: mainHeight - point.y) // window bounds use y downward from the top of the main screen
        let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for w in info where (w[kCGWindowLayer as String] as? Int) == 0 {
            guard (w[kCGWindowOwnerPID as String] as? pid_t) != me,
                  let b = w[kCGWindowBounds as String] as? [String: CGFloat],
                  CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0).contains(flipped) else { continue }
            return w[kCGWindowOwnerName as String] as? String
        }
        return nil
    }
}

enum SelectionBounds {
    static func rect(from start: CGPoint, to end: CGPoint, inside bounds: CGRect) -> CGRect {
        let x = min(bounds.maxX, max(bounds.minX, end.x))
        let y = min(bounds.maxY, max(bounds.minY, end.y))
        return CGRect(x: min(start.x, x), y: min(start.y, y), width: abs(x - start.x), height: abs(y - start.y))
    }
}

/// A clear window over one screen that draws the box being dragged.
private final class SelectionWindow: NSWindow {
    private let onDone: (NSRect?) -> Void

    init(screen: NSScreen, onDone: @escaping (NSRect?) -> Void) {
        self.onDone = onDone
        super.init(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        level = .screenSaver
        isOpaque = false
        backgroundColor = .clear
        ignoresMouseEvents = false
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        contentView = SelectionView(frame: NSRect(origin: .zero, size: screen.frame.size)) { [weak self] local in
            guard let self else { return }
            self.onDone(local.map { NSRect(x: $0.minX + self.frame.minX, y: $0.minY + self.frame.minY, width: $0.width, height: $0.height) })
        }
    }

    override var canBecomeKey: Bool { true }
}

private final class SelectionView: NSView {
    private var start: NSPoint?
    private var box: NSRect?
    private let onDone: (NSRect?) -> Void

    init(frame: NSRect, onDone: @escaping (NSRect?) -> Void) {
        self.onDone = onDone
        super.init(frame: frame)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override var acceptsFirstResponder: Bool { true }
    override func viewDidMoveToWindow() { window?.makeFirstResponder(self) }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { onDone(nil) } // Esc
    }

    override func mouseDown(with event: NSEvent) {
        start = convert(event.locationInWindow, from: nil)
        box = nil
    }

    override func mouseDragged(with event: NSEvent) {
        guard let start else { return }
        let p = convert(event.locationInWindow, from: nil)
        box = SelectionBounds.rect(from: start, to: p, inside: bounds)
        needsDisplay = true
    }

    override func mouseUp(with event: NSEvent) {
        guard let start else { return }
        self.start = nil
        let end = convert(event.locationInWindow, from: nil)
        onDone(SelectionBounds.rect(from: start, to: end, inside: bounds))
    }

    override func draw(_ dirtyRect: NSRect) {
        NSColor.black.withAlphaComponent(0.28).setFill()
        bounds.fill()
        guard let box else {
            let hint = "Drag over anything to use it. Esc cancels." as NSString
            let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 15), .foregroundColor: NSColor.white]
            let size = hint.size(withAttributes: attrs)
            hint.draw(at: NSPoint(x: bounds.midX - size.width / 2, y: bounds.maxY - 120), withAttributes: attrs)
            return
        }
        NSColor.clear.setFill()
        box.fill(using: .copy)
        let path = NSBezierPath(roundedRect: box, xRadius: 6, yRadius: 6)
        path.lineWidth = 2
        NSColor.white.setStroke()
        path.stroke()
    }
}
