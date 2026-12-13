import Foundation

/// A snapshot used only inside the native panel. Never a Make source or a page message.
struct WindowSearch {
    struct Match: Identifiable {
        let id: Int
        let window: ScreenReader.Window
        let line: String
        let before: String
        let hit: String
        let after: String
    }

    let id = UUID()
    var query = ""
    enum Filter: String, CaseIterable { case text = "Text", amounts = "Amounts", dates = "Dates", links = "Links" }
    var filter: Filter = .text
    var collected: [String] = []
    var loading = true
    var windows: [ScreenReader.Window] = []
    var problem: String?
    private(set) var reviews: [Review] = []

    struct Review: Identifiable {
        let id: Filter
        let action: String
        let icon: String
        let apps: String
        let card: DesktopCard
    }

    mutating func receive(_ context: ScreenReader.Context) {
        windows = context.windows
        problem = context.problems.first
        loading = false
        // Build the action list once per user-initiated read. Typing only filters
        // the current window snapshot and never starts another capture.
        var snapshot = WindowSearch(loading: false, windows: windows)
        reviews = [Filter.amounts, .dates, .links].compactMap { kind in
            snapshot.filter = kind
            return snapshot.review(snapshot.matches)
        }
    }

    func review(_ results: [Match]) -> Review? {
        guard filter != .text, !results.isEmpty else { return nil }
        var seen = Set<String>()
        var apps: [String] = []
        var rows: [DesktopCard.Row] = []
        for result in results {
            let source = result.window.app + " · " + result.window.title
            let value = result.hit
            let label: String
            let name: String
            switch filter {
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
                let context = result.before.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
                name = context.isEmpty ? String(result.window.title.prefix(100)) : context
            case .text: return nil
            }
            if !apps.contains(result.window.app) { apps.append(result.window.app) }
            rows.append(.init(name: name.isEmpty ? result.window.app : name, details: [
                .init(label: label, value: value), .init(label: "Source", value: source)
            ]))
        }
        guard !rows.isEmpty else { return nil }
        let count = rows.count
        let description = apps.joined(separator: ", ")
        let card = DesktopCard(title: filter.rawValue + " from my Mac", kind: filter == .dates ? .plan : .decide, rows: rows)
        let action: String
        let icon: String
        switch filter {
        case .amounts:
            let canCompare = !ComparisonSeries.make(card).isEmpty
            action = (canCompare ? "Compare " : "Review ") + (count == 1 ? "1 amount" : "\(count) amounts")
            icon = "chart.bar.xaxis"
        case .dates:
            action = count == 1 ? "Review a reminder" : "Review \(count) reminders"
            icon = "checklist"
        case .links:
            action = count == 1 ? "Review a link" : "Collect \(count) links"
            icon = "link"
        case .text: return nil
        }
        return Review(id: filter, action: action, icon: icon, apps: description, card: card)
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

    // Fixed, locally compiled expressions. The query is always treated as literal text.
    private static let expressions: [Filter: NSRegularExpression] = [
        .amounts: try! NSRegularExpression(pattern: #"(?i)(?:₹|\bRs\.?|\bINR|\$|£|€)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:lakhs?|crores?|k)\b)?"#),
        .links: try! NSRegularExpression(pattern: #"(?i)\bhttps?://[^\s<>"]*[^\s<>".,;!?)\]]"#),
        .dates: try! NSRegularExpression(pattern: #"(?i)\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?|\d{1,2}:\d{2}(?:\s?[ap]m)?)\b"#)
    ]

    mutating func toggle(_ line: String) {
        if let index = collected.firstIndex(of: line) { collected.remove(at: index) }
        else if collected.count < 96 { collected.append(line) }
    }

    var matches: [Match] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard filter != .text || needle.count >= 2 else { return [] }
        var results: [Match] = []
        for window in windows {
            let start = results.count
            var seen = Set<String>()
            for line in window.lines where seen.insert(line).inserted {
                let ranges: [Range<String.Index>]
                if let expression = Self.expressions[filter] {
                    guard needle.isEmpty || line.localizedCaseInsensitiveContains(needle) else { continue }
                    ranges = expression.matches(in: line, range: NSRange(line.startIndex..., in: line))
                        .compactMap { Range($0.range, in: line) }
                } else if let found = TextMatch.range(in: line, needles: [needle]) {
                    ranges = [found]
                } else { continue }
                var values = Set<String>()
                for range in ranges where values.insert(String(line[range])).inserted {
                    results.append(Match(id: results.count, window: window, line: line,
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
