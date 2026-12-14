import AppKit
import CryptoKit

/// Keep the address (including signed query parameters) off the web bridge.
/// A changed window or address requires the person to select the page again.
struct BrowserPage: Equatable, Sendable {
    let bundle: String
    let key: String
    let label: String

    static func digest(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    init?(tab: ScreenReader.Tab) {
        guard let bundle = tab.browserID, ScreenReader.browsers[bundle] != nil,
              let url = URL(string: tab.url), let host = url.host,
              ["http", "https"].contains(url.scheme), url.user == nil, url.password == nil,
              !tab.windowID.isEmpty else { return nil }
        self.bundle = bundle
        key = Self.digest([bundle, tab.windowID, tab.tabID, tab.url].joined(separator: "\n"))
        let title = tab.title.contains("://") || tab.title.isEmpty ? host : tab.title
        label = title == host ? host : String(title.prefix(140)) + " · " + host
    }

    // A local lookup keeps the existing origami-window handoff compatible.
    // Never repoint a previous document's label to another address.
    func register(in defaults: UserDefaults = .standard) -> String {
        var index = 1
        while true {
            let name = index == 1 ? label : "\(label) (\(index))"
            let storage = Self.storage(bundle, name)
            if let previous = defaults.string(forKey: storage) {
                if previous == key { return name }
                index += 1
            } else {
                defaults.set(key, forKey: storage)
                return name
            }
        }
    }

    private static func storage(_ bundle: String, _ name: String) -> String {
        "approvedTab." + digest(bundle + "\n" + name)
    }

    static func registered(_ bundle: String, _ name: String, in defaults: UserDefaults = .standard) -> String? {
        defaults.string(forKey: storage(bundle, name))
    }

    enum Read: Equatable {
        case local([String], String)
        case blocked(String)
    }

    static func lines(_ body: String) -> [String] {
        let bounded = String(decoding: body.utf16.prefix(ScreenReader.maxCharsPerWindow), as: UTF16.self)
        return Array(bounded.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }.prefix(1000))
    }
}
