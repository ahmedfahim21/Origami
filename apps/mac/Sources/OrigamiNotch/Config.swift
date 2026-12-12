import Foundation

enum Config {
    /// Origami's site. ORIGAMI_URL in the environment wins, then the OrigamiURL the build put in Info.plist.
    static let origin: URL = {
        if let env = ProcessInfo.processInfo.environment["ORIGAMI_URL"], let url = URL(string: env) { return url }
        if let plist = Bundle.main.object(forInfoDictionaryKey: "OrigamiURL") as? String, let url = URL(string: plist) { return url }
        return URL(string: "http://127.0.0.1:4747")!
    }()

    /// Opens the panel: Control-Option-Space.
    static let widgetLabel = "⌃⌥W"
    static let pointLabel = "⌃⌥F"
    static let shortcutLabel = "⌃⌥Space"
    /// Drag over anything on screen to use it: Control-Option-X.
    static let selectShortcutLabel = "⌃⌥X"
    /// Hold Control and Option alone to talk.
    static let talkLabel = "⌃⌥"
}

/// Logs to the system log and to stderr (NSLog alone doesn't reach stderr on recent macOS).
func log(_ message: String) {
    NSLog("%@", message)
    FileHandle.standardError.write(Data((message + "\n").utf8))
}
