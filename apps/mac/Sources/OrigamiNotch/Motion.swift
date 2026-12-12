import AppKit
import SwiftUI

/// How the panel moves, in one place, so the controller and the views agree.
///
/// Opened from a keyboard shortcut the panel appears at once: something opened many times a day
/// shouldn't make you wait for it. Opened any other way it grows out of the notch, so you can see
/// where it came from, and it goes back the same way. With Reduce Motion on, nothing grows or
/// slides; it only fades.
enum Motion {
    enum Style: Equatable {
        /// Jump straight to the end.
        case instant
        /// Stay put, change opacity only.
        case fade
        /// Grow out of (or back into) the notch.
        case grow
    }

    static func style(byKeyboard: Bool, reduceMotion: Bool) -> Style {
        if byKeyboard { return .instant }
        return reduceMotion ? .fade : .grow
    }

    /// Strong ease-out, for the panel entering or leaving.
    static let easeOut = CAMediaTimingFunction(controlPoints: 0.23, 1, 0.32, 1)
    /// Strong ease-in-out, for the panel changing size while it stays on screen.
    static let easeInOut = CAMediaTimingFunction(controlPoints: 0.77, 0, 0.175, 1)

    static let openDuration: TimeInterval = 0.24
    static let closeDuration: TimeInterval = 0.18
    static let resizeDuration: TimeInterval = 0.26
    static let fadeDuration: TimeInterval = 0.15

    static var reduceMotion: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    /// The spring for changes inside the panel: critically damped, no overshoot.
    static let spring = Animation.spring(duration: 0.3, bounce: 0)
    /// Content arriving in the panel.
    static let contentIn = Animation.easeOut(duration: 0.18)
}

/// Feedback the moment a button is pressed, not when it is released.
struct PressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.96 : 1)
            .opacity(configuration.isPressed ? 0.8 : 1)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
    }
}
