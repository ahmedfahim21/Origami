import Foundation
import CryptoKit

/// A checklist explicitly exported to WidgetKit or entered in Edit Widget.
struct WidgetList: Equatable {
    static let pasteboardType = "app.origami.checklist"
    static func imported(_ raw: String) -> WidgetList? {
        guard raw.utf16.count <= 32_000 else { return nil }
        let list = WidgetList(text: raw)
        return (1...96).contains(list.items.count) ? list : nil
    }

    let title: String
    let items: [String]

    init(title: String, items: [String]) {
        self.title = title
        self.items = items
    }

    init(text: String) {
        let parts = text.components(separatedBy: " :: ")
        let hasTitle = parts.count > 1
        let title = hasTitle ? parts[0].trimmingCharacters(in: .whitespacesAndNewlines) : ""
        self.title = title.isEmpty ? "Checklist" : title
        let body = parts.dropFirst(hasTitle ? 1 : 0).joined(separator: " :: ")
        items = body.split { $0 == "|" || $0.isNewline }
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    var text: String {
        func clean(_ value: String) -> String {
            value.replacingOccurrences(of: "|", with: "｜").replacingOccurrences(of: " :: ", with: " ∷ ")
                .split(whereSeparator: \.isNewline).joined(separator: " ")
        }
        return clean(title) + " :: " + items.map(clean).joined(separator: " | ")
    }

    /// Independent progress for different lists. No source text in extension defaults.
    var key: String { SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined() }

    func visible(done: Set<Int>, limit: Int, page: Int = 0) -> [Int] {
        guard !items.isEmpty, limit > 0 else { return [] }
        let order = items.indices.filter { !done.contains($0) } + items.indices.filter { done.contains($0) }
        let pages = (items.count + limit - 1) / limit
        return Array(order.dropFirst((max(0, page) % pages) * limit).prefix(limit))
    }
}
