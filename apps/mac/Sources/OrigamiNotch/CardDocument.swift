import AppKit
import OpenUIApple
import PDFKit

/// Each preview owns a local copy. Only explicitly exported rows reach the PDF.
@MainActor
struct CardDocument {
    let card: DesktopCard
    let preview: AppleDocument

    init(_ card: DesktopCard, done: Set<Int>, restoring: Bool = false) throws {
        self.card = card
        preview = try Self.render(card, done: done, selected: nil, restoring: restoring)
    }

    /// Retain the reviewed subset and order. Never expand a shortlist on a refresh.
    func refreshed(with updated: DesktopCard) throws -> CardDocument? {
        guard let old = card.live, let fresh = updated.live, old.appId == fresh.appId,
              card.kind == updated.kind else { return nil }
        guard old.itemIds.count == card.rows.count, fresh.itemIds.count == updated.rows.count,
              Set(fresh.itemIds).count == fresh.itemIds.count else { throw Self.changed }
        let rows = try old.itemIds.enumerated().map { index, id in
            guard let i = fresh.itemIds.firstIndex(of: id), updated.rows[i].name == card.rows[index].name
            else { throw Self.changed }
            return updated.rows[i]
        }
        var next = DesktopCard(title: card.title, kind: card.kind, rows: rows)
        var live = old
        if old.progress != nil { live.progress = fresh.progress }
        next.live = live
        next.openWidget = card.openWidget
        next.proposedDate = card.proposedDate
        guard rows != card.rows || live != old else { return nil }
        return try CardDocument(next, done: selected, restoring: true)
    }

    private static var changed: DocumentError { .init(message: "The rows changed. Reopen this tool to review them.") }

    var selected: Set<Int> {
        let state = preview.state
        return Set(card.rows.indices.filter { state["$row\($0)"] == "true" })
    }

    func pdf() throws -> PDFDocument {
        guard card.kind == .decide else { return try preview.pdf() }
        guard !selected.isEmpty else { throw DocumentError(message: "Select at least one row.") }
        return try Self.render(card, done: [], selected: selected).pdf()
    }

    struct DocumentError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    static func literal<T: Encodable>(_ value: T) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    static func settled(_ source: String) throws -> AppleDocument {
        let document = try AppleDocument()
        document.push(source)
        document.finish()
        guard document.errors.isEmpty else { throw DocumentError(message: document.errors.joined(separator: "\n")) }
        return document
    }

    private static func render(_ card: DesktopCard, done: Set<Int>, selected: Set<Int>?, restoring: Bool = false) throws -> AppleDocument {
        var defaults: [String] = []
        var children = ["Heading(\(try literal(card.title)))"]
        if card.kind == .decide && selected == nil {
            let (headers, values) = columns(card.rows)
            children.append("Table(\(try literal(headers)), \(try literal(values)))")
            children.append("Text(\"Include in the shortlist\")")
        }
        for (index, row) in card.rows.enumerated() {
            if let selected, !selected.contains(index) { continue }
            let name = try literal(row.name)
            if selected == nil && card.kind != .learn {
                defaults.append("$row\(index) = \((card.kind == .decide && !restoring) || done.contains(index))")
                children.append("Checkbox(\(name), $row\(index))")
            } else {
                children.append("Text(\(name))")
            }
            if !row.details.isEmpty && (card.kind != .decide || selected != nil) {
                let lines = row.details.map { $0.label + "   " + $0.value }
                children.append("List(\(try literal(lines)))")
            }
        }
        return try settled((defaults + ["root = Card([" + children.joined(separator: ", ") + "])"]).joined(separator: "\n"))
    }
}
