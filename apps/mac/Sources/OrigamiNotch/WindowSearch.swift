import Foundation

/// A snapshot used only inside the native panel. Never a Make source or a page message.
struct WindowSearch {
    struct Match: Identifiable {
        let id: Int
        let window: ScreenReader.Window
        let before: String
        let hit: String
        let after: String
    }

    let id = UUID()
    var query = ""
    var loading = true
    var windows: [ScreenReader.Window] = []
    var problem: String?

    mutating func receive(_ context: ScreenReader.Context) {
        windows = context.windows
        problem = context.problems.first
        loading = false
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

    var matches: [Match] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard needle.count >= 2 else { return [] }
        return windows.enumerated().compactMap { index, window in
            for line in window.lines {
                guard let range = TextMatch.range(in: line, needles: [needle]) else { continue }
                return Match(id: index, window: window, before: Self.context(before: line[..<range.lowerBound]),
                             hit: String(line[range]), after: Self.context(after: line[range.upperBound...]))
            }
            return nil
        }
    }
}
