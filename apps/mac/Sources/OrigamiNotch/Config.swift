import Foundation

enum Config {
    /// Origami's site. ORIGAMI_URL in the environment wins, then the OrigamiURL the build put in Info.plist.
    static let origin = site(
        environment: ProcessInfo.processInfo.environment["ORIGAMI_URL"],
        bundled: Bundle.main.object(forInfoDictionaryKey: "OrigamiURL") as? String
    )

    static func site(environment: String?, bundled: String?) -> URL {
        for raw in [environment, bundled].compactMap({ $0 }) where !raw.isEmpty {
            if let url = URL(string: raw) { return url }
            log("Origami: Invalid site URL in configuration.")
        }
        return URL(string: "https://origami.ahmedfahim.dev")!
    }

    static func connectionHint(for site: URL) -> String {
        switch site.host {
        case "127.0.0.1", "localhost", "[::1]": "Start the local server with pnpm dev, then try again."
        default: "Check your internet connection and try again. Collect and local cards work offline."
        }
    }

    /// Opens the panel: Control-Option-Space.
    static let widgetLabel = "⌃⌥W"
    static let collectLabel = "⌃⌥C"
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
