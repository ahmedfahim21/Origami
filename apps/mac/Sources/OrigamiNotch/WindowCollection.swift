import Foundation

/// A single user-initiated read. Keep only the actionable rows and explicit
/// selection. Collect never adds sources to Create or sends a page message.
struct WindowCollection {
    enum Kind: String, CaseIterable { case amounts = "Amounts", dates = "Dates", links = "Links" }

    let id = UUID()
    private(set) var loading = true
    private(set) var selection: ScreenReader.Selection?
    private(set) var problem: String?
    private(set) var reviews: [Review] = []

    struct Review: Identifiable {
        let id: Kind
        let action: String
        let apps: String
        let card: DesktopCard

        var copyText: String {
            card.rows.map { row in
                switch id {
                case .amounts: return row.name + "\t" + row.details[0].value
                case .dates: return row.name
                case .links: return row.details[0].value
                }
            }.joined(separator: "\n")
        }

        var preview: String {
            card.rows.prefix(3).map { id == .links ? $0.name : $0.details[0].value }.joined(separator: " · ")
        }
    }

    mutating func receive(_ context: ScreenReader.Context) {
        problem = context.problems.first
        loading = false
        selection = context.selection
        reviews = Kind.allCases.compactMap { kind in
            Self.review(kind, windows: context.windows)
        }
    }

    private struct Match {
        let window: ScreenReader.Window
        let line: String
        let before: String
        let hit: String
        let after: String
    }

    private static func review(_ kind: Kind, windows: [ScreenReader.Window]) -> Review? {
        let results = matches(kind, windows: windows)
        var seen = Set<String>()
        var apps: [String] = []
        var rows: [DesktopCard.Row] = []
        for result in results {
            let source = result.window.app + " · " + result.window.title
            let value = result.hit
            let label: String
            let name: String
            switch kind {
            case .links:
                guard let url = URL(string: value), let host = url.host, !host.isEmpty,
                      url.user == nil, url.password == nil, seen.insert(value).inserted else { continue }
                label = "Link"
                name = host
            case .dates:
                // A date and time on one line are one reminder. Preserve the
                // written text and let the user choose when to schedule it.
                guard seen.insert(source + "\n" + result.line).inserted else { continue }
                label = "Date or time"
                name = result.before + value + result.after
            case .amounts:
                label = "Amount"
                let context = (result.before.components(separatedBy: ", ").last ?? result.before).trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
                name = context.isEmpty ? String(result.window.title.prefix(100)) : context
            }
            if !apps.contains(result.window.app) { apps.append(result.window.app) }
            rows.append(.init(name: name.isEmpty ? result.window.app : name, details: [
                .init(label: label, value: value), .init(label: "Source", value: source)
            ]))
        }
        guard !rows.isEmpty else { return nil }
        let count = rows.count
        let description = apps.joined(separator: ", ")
        let card = DesktopCard(title: kind.rawValue + " from my Mac", kind: kind == .dates ? .plan : .decide, rows: rows)
        let action: String
        switch kind {
        case .amounts:
            let canCompare = !ComparisonSeries.make(card).isEmpty
            action = (canCompare ? "Compare " : "Review ") + (count == 1 ? "1 amount" : "\(count) amounts")
        case .dates:
            action = count == 1 ? "Review a reminder" : "Review \(count) reminders"
        case .links:
            action = count == 1 ? "Review a link" : "Collect \(count) links"
        }
        return Review(id: kind, action: action, apps: description, card: card)
    }

    // Keep short words intact at the edges of the snippet, and bound work on
    // long strings without spaces (for example URLs and OCR output).
    private static func context(before text: Substring) -> String {
        var start = text.suffix(26).startIndex
        for _ in 0..<10 {
            guard start > text.startIndex else { break }
            let previous = text.index(before: start)
            if text[previous].isWhitespace { break }
            start = previous
        }
        return (start > text.startIndex ? "…" : "") + text[start...]
    }

    private static func context(after text: Substring) -> String {
        var end = text.prefix(55).endIndex
        for _ in 0..<10 {
            guard end < text.endIndex, !text[end].isWhitespace else { break }
            end = text.index(after: end)
        }
        return text[..<end] + (end < text.endIndex ? "…" : "")
    }

    private static let expressions: [Kind: NSRegularExpression] = [
        .amounts: try! NSRegularExpression(pattern: #"(?i)(?:₹|\bRs\.?|\bINR|\$|£|€)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:lakhs?|crores?|k)\b)?"#),
        .links: try! NSRegularExpression(pattern: #"(?i)\bhttps?://[^\s<>"]*[^\s<>".,;!?)\]]"#),
        .dates: try! NSRegularExpression(pattern: #"(?i)\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?|(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?[ap]m)?)\b"#)
    ]

    private static func matches(_ kind: Kind, windows: [ScreenReader.Window]) -> [Match] {
        guard let expression = expressions[kind] else { return [] }
        var results: [Match] = []
        for window in windows {
            let start = results.count
            var seen = Set<String>()
            for line in window.lines where seen.insert(line).inserted {
                let ranges = expression.matches(in: line, range: NSRange(line.startIndex..., in: line))
                    .compactMap { Range($0.range, in: line) }
                var values = Set<String>()
                for range in ranges where values.insert(String(line[range])).inserted {
                    // Chat timelines expose each clock label as a separate AX line.
                    // Filter before the per-window limit so real events still fit.
                    if kind == .dates, line[range].contains(":"),
                       !line[..<range.lowerBound].contains(where: { $0.isLetter }),
                       !line[range.upperBound...].contains(where: { $0.isLetter }) { continue }
                    results.append(Match(window: window, line: line,
                        before: Self.context(before: line[..<range.lowerBound]), hit: String(line[range]),
                        after: Self.context(after: line[range.upperBound...])))
                    if results.count - start >= 6 { break }
                }
                if results.count - start >= 6 { break }
            }
        }
        return results
    }
}
