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

    var matches: [Match] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard needle.count >= 2 else { return [] }
        return windows.enumerated().compactMap { index, window in
            for line in window.lines {
                guard let range = TextMatch.range(in: line, needles: [needle]) else { continue }
                return Match(id: index, window: window, before: String(line[..<range.lowerBound].suffix(26)),
                             hit: String(line[range]), after: String(line[range.upperBound...].prefix(55)))
            }
            return nil
        }
    }
}
