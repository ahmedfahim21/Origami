import EventKit
import Foundation
import OpenUIApple
import OpenUIAppleWidgets

extension CardDocument {
    /// The preview owns its checkboxes. Comparison selection limits *every* destination.
    var reviewedIndices: [Int] {
        guard card.kind == .decide else { return Array(card.rows.indices) }
        let included = selected
        return card.rows.indices.filter(included.contains)
    }

    var suggestedName: String {
        let invalid = CharacterSet(charactersIn: "/:\\").union(.controlCharacters)
        let text = card.title.components(separatedBy: invalid).joined(separator: " ")
            .split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let name = String(text.unicodeScalars.prefix(55)).trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        return name.isEmpty ? "Origami" : name
    }

    func answerPDF() throws -> AnswerPDF {
        try AnswerPDF(pdf(), filename: suggestedName + ".pdf")
    }

    /// Reuse OpenUI's parsed table and CSV encoder, including its formula protection.
    func csv() throws -> Data {
        let indices = reviewedIndices
        guard !indices.isEmpty else { throw DocumentError(message: "Select a row to export.") }
        if card.kind == .decide {
            let rows = try preview.tableRows(at: 0)
            guard let headers = preview.tableHeaders.first, rows.count == card.rows.count else {
                throw DocumentError(message: "The comparison no longer matches the preview.")
            }
            if indices.count == rows.count { return try preview.tableCSV(at: 0) }
            return try Self.table(headers, indices.map { rows[$0] }).tableCSV(at: 0)
        }
        let done = selected
        let (headers, values) = Self.columns(card.rows)
        let isPlan = card.kind == .plan
        let rows = values.enumerated().map { index, cells in
            isPlan ? cells + [done.contains(index) ? "Yes" : "No"] : cells
        }
        return try Self.table(headers + (isPlan ? ["Completed"] : []), rows).tableCSV(at: 0)
    }

    static func columns(_ rows: [DesktopCard.Row]) -> ([String], [[String]]) {
        var labels: [String] = []
        for detail in rows.flatMap(\.details) where !labels.contains(detail.label) { labels.append(detail.label) }
        let values = rows.map { row in
            [row.name] + labels.map { label in
                row.details.filter { $0.label == label }.map(\.value).joined(separator: " · ")
            }
        }
        return (["Item"] + labels, values)
    }

    private static func table(_ headers: [String], _ rows: [[String]]) throws -> AppleDocument {
        try settled("root = Table(\(try literal(headers)), \(try literal(rows)))")
    }

    /// Day and time come from the Mac's date picker. No calendar is read or written.
    func calendarData(row: Int, start: Date, minutes: Int, zone: TimeZone = .current) throws -> Data {
        guard reviewedIndices.contains(row) else { throw DocumentError(message: "Choose a current item.") }
        guard (1...1440).contains(minutes) else { throw DocumentError(message: "Choose a duration up to one day.") }
        // The native date picker supplies an exact instant, including minutes and DST.
        let store = EKEventStore()
        let event = EKEvent(eventStore: store)
        event.title = card.rows[row].name
        event.timeZone = zone
        event.startDate = start
        event.endDate = start.addingTimeInterval(TimeInterval(minutes * 60))
        return try CalendarExport.data(for: event)
    }

    /// Never geocode private text or turn ambiguous labels into destinations.
    func places() throws -> AppleDocument? {
        var pins: [String] = []
        for index in reviewedIndices {
            let row = card.rows[index]
            func coordinate(_ names: Set<String>) -> Double? {
                let values = row.details.filter { names.contains($0.label.lowercased().trimmingCharacters(in: .whitespaces)) }
                guard values.count == 1 else { return nil }
                return Double(values[0].value.trimmingCharacters(in: .whitespaces))
            }
            guard !row.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  let lat = coordinate(["latitude", "lat"]), let lon = coordinate(["longitude", "lon", "lng"]),
                  (-90...90).contains(lat), (-180...180).contains(lon) else { continue }
            pins.append("[\(try Self.literal(row.name)), \(lat), \(lon)]")
        }
        guard !pins.isEmpty else { return nil }
        return try Self.settled("root = Map([" + pins.joined(separator: ", ") + "])")
    }

    @MainActor struct Snapshot {
        let title: String
        let document: AppleDocument
        var labels: [String] { document.widgetMetricLabels }

        @MainActor func entry(primary: String, secondary: String?, date: Date = .now) throws -> AnswerEntry {
            try document.widgetEntry(title: title, primary: primary, secondary: secondary, date: date)
        }
    }

    /// Expose short display values only. Quotes, filenames and other evidence stay in the review.
    func snapshot(row: Int?) throws -> Snapshot {
        let indices = reviewedIndices
        guard !indices.isEmpty else { throw DocumentError(message: "Choose a row first.") }
        var title = card.title
        var metrics: [(String, String)] = []
        if let row {
            guard indices.contains(row) else { throw DocumentError(message: "Choose a current item.") }
            let item = card.rows[row]
            title = item.name
            metrics = item.widgetValues.map { ($0.label, $0.value) }
        } else if card.kind == .plan {
            guard card.live == nil else { throw DocumentError(message: "Use Progress to follow a plan metric.") }
            metrics = [("Completed", "\(selected.count) of \(indices.count)"), ("Remaining", String(indices.count - selected.count))]
        } else if card.kind == .learn {
            metrics = [("Study cards", String(indices.count))]
        } else {
            metrics = [("Shortlisted", String(indices.count)), ("Total options", String(card.rows.count))]
        }
        guard !metrics.isEmpty else { throw DocumentError(message: "This item has no short values to display.") }
        let code = try metrics.map { "Metric(\(try Self.literal($0.0)), \(try Self.literal($0.1)))" }
        let doc = try Self.settled("root = Column([" + code.joined(separator: ", ") + "])")
        return Snapshot(title: title, document: doc)
    }
}

extension DesktopCard.Row {
    var widgetValues: [DesktopCard.Detail] {
        let counts = Dictionary(grouping: details, by: \.label)
        return details.filter {
            let label = $0.label.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
            return counts[$0.label]?.count == 1 && !label.isEmpty && label.count <= 30 &&
                !["source", "quote", "from selection", "evidence", "reference"].contains(where: label.contains) &&
                !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.value.count <= 28 &&
                $0.label.rangeOfCharacter(from: .controlCharacters) == nil &&
                $0.value.rangeOfCharacter(from: .controlCharacters) == nil
        }
    }
}

extension CardDocument {
    private func priority(_ label: String) -> Int {
        let label = label.lowercased()
        if label.contains(#/\b(price|rent|cost|fees?|total|amount|deadline|due|departure|balance)\b/#) { return 3 }
        if label.contains(#/\b(time|date|metro|duration|commute|distance|rate|storage|score|progress|discount)\b/#) { return 2 }
        return 1
    }

    func preferredLabels(_ labels: [String]) -> [String] {
        labels.sorted { priority($0) > priority($1) }
    }

    var suggestedMetricRow: Int? {
        guard card.kind != .learn else { return nil }
        var best = card.kind == .plan ? 2 : 0
        var suggestion: Int?
        let done = selected
        for index in reviewedIndices where card.kind != .plan || !done.contains(index) {
            let labels = card.rows[index].widgetValues.map(\.label)
            let score = preferredLabels(labels).prefix(2).map(priority).reduce(0, +)
            if score > best { suggestion = index; best = score }
        }
        return suggestion
    }

    var widgetSeries: [ComparisonSeries] {
        ComparisonSeries.make(card, including: Set(reviewedIndices), limit: AnswerVisual.limit)
    }

    var widgetNames: [String] {
        let done = card.kind == .plan ? selected : []
        return reviewedIndices.filter { !done.contains($0) }.map { card.rows[$0].name }
    }

    func chartLink(_ series: ComparisonSeries) -> WidgetLink? {
        guard let live = card.live, Set(live.itemIds).count == live.itemIds.count else { return nil }
        let points = series.points.prefix(AnswerVisual.limit)
        guard let start = points.first, points.allSatisfy({ live.itemIds.indices.contains($0.id) }) else { return nil }
        return WidgetLink(appId: live.appId, rowId: live.itemIds[start.id], title: card.title, primary: series.label, secondary: nil,
            chartRows: points.map { .init(id: live.itemIds[$0.id], name: $0.name) })
    }
}

extension ComparisonSeries {
    func summary(title: String) -> AnswerEntry {
        let bars = points.prefix(AnswerVisual.limit).map {
            AnswerVisual.Bar(name: $0.name, display: $0.display, fraction: $0.value / maximum)
        }
        return AnswerEntry(date: .now, title: title,
                           primary: .init(label: label, value: "\(bars.count) options"),
                           visual: .comparison(label: label, bars: bars))
    }
}

enum SlotLayout: String, CaseIterable {
    case spotlight = "Spotlight", comparison = "Compare", progress = "Progress", list = "List", countdown = "Countdown"
}

extension CardDocument {
    var slotLayouts: [SlotLayout] {
        var available: [SlotLayout] = []
        if !isWorkspacePlan || !metricRows.isEmpty { available.append(.spotlight) }
        if !widgetSeries.isEmpty { available.insert(.comparison, at: 0) }
        if card.kind == .plan && (!isWorkspacePlan || progressLink != nil) { available.insert(.progress, at: 0) }
        if !widgetNames.isEmpty {
            available.insert(.list, at: card.kind == .learn ? 0 : available.count)
        }
        available.append(.countdown)
        return available
    }

    var isWorkspacePlan: Bool { card.kind == .plan && card.live != nil }
    var metricRows: [Int] { reviewedIndices.filter { !card.rows[$0].widgetValues.isEmpty } }
    var progressLink: WidgetLink? { progressLink(for: nil) }

    func progressLink(for label: String?) -> WidgetLink? {
        guard card.kind == .plan, let live = card.live, let progress = live.progress,
              let metric = progress.metrics.first(where: { $0.label == (label ?? progress.label) }) else { return nil }
        return WidgetLink(appId: live.appId, rowId: "", title: card.title, primary: metric.label,
                          secondary: metric.unit == .daysPercent ? nil : "Remaining", followsPlan: true)
    }

    func slotContent(_ layout: SlotLayout, series: ComparisonSeries?, event: Int?, day: Date, metric: String? = nil) throws -> AnswerEntry {
        guard !reviewedIndices.isEmpty else { throw DocumentError(message: "Choose a row in Review first.") }
        switch layout {
        case .comparison:
            guard let series else { throw DocumentError(message: "Choose a comparable metric.") }
            return series.summary(title: card.title)
        case .progress:
            guard card.kind == .plan else { throw DocumentError(message: "Choose a checklist to show progress.") }
            if let live = card.live {
                guard let progress = live.progress else {
                    throw DocumentError(message: "This plan doesn’t report progress. Its source rows are not tasks.")
                }
                return try progress.metric(metric ?? progress.label).entry(title: card.title)
            }
            let summary = try snapshot(row: nil).entry(primary: "Completed", secondary: "Remaining")
            return AnswerEntry(date: summary.date, title: summary.title, primary: summary.primary,
                               secondary: summary.secondary, visual: .progress(current: selected.count, total: reviewedIndices.count))
        case .list:
            let names = widgetNames
            guard !names.isEmpty else { throw DocumentError(message: "No items left to show.") }
            let value = AnswerEntry.Metric(label: card.kind == .plan ? "Remaining" : "Items", value: String(names.count))
            return AnswerEntry(date: .now, title: card.title, primary: value,
                               visual: .list(names: Array(names.prefix(AnswerVisual.limit)), total: names.count))
        case .countdown:
            if let event, !reviewedIndices.contains(event) { throw DocumentError(message: "Choose a date for a reviewed item.") }
            let title = event.map { card.rows[$0].name } ?? card.title
            let value = AnswerEntry.Metric(label: "Date", value: day.formatted(date: .abbreviated, time: .omitted))
            return AnswerEntry(date: .now, title: title, primary: value, visual: .countdown(day: day))
        case .spotlight:
            throw DocumentError(message: "Choose a value to feature.")
        }
    }
}
