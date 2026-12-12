import Foundation
import SwiftUI
import CryptoKit
import OpenUIAppleWidgets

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

/// Shared with the sandboxed extension. Never persist arbitrary pasteboard bytes.
enum MetricTransfer {
    static let pasteboardType = "app.origami.snapshot"
    struct Invalid: LocalizedError {
        var errorDescription: String? { "Choose Copy Snapshot in Origami, then import again." }
    }

    static func encode(_ entry: AnswerEntry) throws -> Data {
        let data = try JSONEncoder().encode(entry)
        guard data.count <= 8192, valid(entry) else { throw Invalid() }
        return data
    }

    static func decode(_ data: Data?) throws -> AnswerEntry {
        guard let data, data.count <= 8192 else { throw Invalid() }
        let entry = try JSONDecoder().decode(AnswerEntry.self, from: data)
        guard valid(entry) else { throw Invalid() }
        return entry
    }

    @MainActor static func copy(_ entry: AnswerEntry, to pasteboard: NSPasteboard = .general) throws {
        let data = try encode(entry)
        pasteboard.clearContents()
        guard pasteboard.setData(data, forType: .init(pasteboardType)) else {
            throw CocoaError(.fileWriteUnknown)
        }
    }

    private static func valid(_ entry: AnswerEntry) -> Bool {
        func clean(_ text: String, _ limit: Int) -> Bool {
            text.count <= limit && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
                text.rangeOfCharacter(from: .controlCharacters) == nil
        }
        func validMetric(_ metric: AnswerEntry.Metric) -> Bool {
            clean(metric.label, 30) && clean(metric.value, 28)
        }
        return clean(entry.title, 500) && validMetric(entry.primary)
            && (entry.secondary.map(validMetric) ?? true) && entry.primary.label != entry.secondary?.label
    }
}

struct SnapshotBackground: View {
    var body: some View {
        LinearGradient(colors: [.teal.opacity(0.22), .indigo.opacity(0.1)], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}
