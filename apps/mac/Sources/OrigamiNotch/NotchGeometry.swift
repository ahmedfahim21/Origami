import AppKit

/// Where the notch is, and how big the panel grows from it.
struct NotchGeometry: Equatable {
    /// The notch itself (or, on a screen without one, a small strip under the menu bar's middle).
    let notch: NSRect
    /// The panel showing an app: centred under the notch, its top edge at the top of the screen.
    let open: NSRect
    /// On external displays the animation still has an anchor, but no hardware obscures the header.
    let hasCameraCutout: Bool

    var headerHeight: CGFloat { max(42, hasCameraCutout ? notch.height + 6 : 0) }

    /// Both halves have the same width because the panel is centred on the camera.
    func headerSideWidth(panelWidth: CGFloat) -> CGFloat {
        let gap = hasCameraCutout ? notch.width + 16 : 4
        return max(0, (panelWidth - gap) / 2)
    }

    static let openSize = NSSize(width: 780, height: 620)

    static func compute(screenFrame f: NSRect, visibleFrame: NSRect, topInset: CGFloat, leftArea: NSRect?, rightArea: NSRect?) -> NotchGeometry {
        let notch: NSRect
        if topInset > 0, let l = leftArea, let r = rightArea {
            notch = NSRect(x: f.minX + l.width, y: f.maxY - topInset, width: f.width - l.width - r.width, height: topInset)
        } else {
            let bar = max(f.maxY - visibleFrame.maxY, 24)
            notch = NSRect(x: f.midX - 100, y: f.maxY - bar, width: 200, height: bar)
        }
        let width = min(openSize.width, f.width - 40)
        let height = min(openSize.height, f.height * 0.8)
        let open = NSRect(x: (notch.midX - width / 2).rounded(), y: f.maxY - height, width: width, height: height)
        return NotchGeometry(notch: notch, open: open, hasCameraCutout: topInset > 0)
    }

    /// A panel of this size hanging from the notch: centred under it, its top at the top of the screen.
    func frame(for size: NSSize) -> NSRect {
        NSRect(x: (notch.midX - size.width / 2).rounded(), y: notch.maxY - size.height, width: size.width, height: size.height)
    }

    /// The built-in screen with a notch if there is one, else the main screen.
    static func current() -> NotchGeometry {
        let screen = NSScreen.screens.first { $0.safeAreaInsets.top > 0 } ?? NSScreen.main ?? NSScreen.screens[0]
        return compute(screenFrame: screen.frame, visibleFrame: screen.visibleFrame, topInset: screen.safeAreaInsets.top, leftArea: screen.auxiliaryTopLeftArea, rightArea: screen.auxiliaryTopRightArea)
    }
}
