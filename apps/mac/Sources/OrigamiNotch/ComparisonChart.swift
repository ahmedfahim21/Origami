import SwiftUI

struct ComparisonSeries: Equatable {
    struct Point: Equatable, Identifiable {
        let id: Int
        let name: String
        let display: String
        let value: Double
    }

    let label: String
    let points: [Point]
    let maximum: Double

    // Cards may come from plain TSV. Require a complete, unambiguous value in one unit.
    private static func parse(_ raw: String) -> (Double, String)? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let match = text.wholeMatch(of: #/([₹$£€]|INR|USD|EUR|GBP|Rs\.?)?\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|/\d+|per (?:night|month|day|hour|year)|[a-zA-Z]+)?/#),
              let number = Double(match.2.replacingOccurrences(of: ",", with: "")), number.isFinite else { return nil }
        let currency = String(match.1 ?? "")
        let unit = ["Rs", "Rs.", "INR"].contains(currency) ? "₹" : currency
        return (number, unit + String(match.3 ?? ""))
    }

    static func make(_ card: DesktopCard, including indices: Set<Int>? = nil, limit: Int = .max) -> [Self] {
        guard card.kind == .decide, card.rows.count >= 2 else { return [] }
        let rows = card.rows.enumerated().map { i, row in indices?.contains(i) == false ? [] : row.widgetValues }
        var seen = Set<String>()
        return rows.flatMap { $0.map(\.label) }.filter { seen.insert($0).inserted }.compactMap { label in
            if label.lowercased().contains(#/\b(id|pin|pincode|postcode|zip|phone|year|latitude|longitude|serial|model|sku)\b/#) { return nil }
            var points: [Point] = []
            var unit: String?
            for (i, details) in rows.enumerated() {
                guard let cell = details.first(where: { $0.label == label }) else { continue }
                guard let (n, suffix) = parse(cell.value), unit == nil || unit == suffix else { return nil }
                unit = suffix
                points.append(Point(id: i, name: card.rows[i].name, display: cell.value, value: n))
                if points.count == limit { break }
            }
            guard points.count >= 2, let high = points.map(\.value).max(), high > 0, let unit else { return nil }
            let maximum = unit == "%" ? 100 : unit.hasPrefix("/") ? Double(unit.dropFirst()) ?? 0 : high
            guard maximum.isFinite, maximum >= high else { return nil }
            return Self(label: label, points: points, maximum: maximum)
        }
    }
}

struct ComparisonChart: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let series: [ComparisonSeries]
    let total: Int
    let selected: Set<Int>
    @State private var metric = 0
    @State private var ascending = true
    @State private var second = 1
    @Environment(\.colorScheme) private var scheme

    private var primaryInk: Color { scheme == .dark ? Color(red: 0.70, green: 0.62, blue: 1) : .indigo }
    private var secondaryInk: Color { scheme == .dark ? Color(red: 0.42, green: 0.84, blue: 0.73) : .teal }

    private func chooser(_ index: Int, tint: Color, change: @escaping (Int) -> Void) -> some View {
        HStack(spacing: 7) {
            Circle().fill(tint).frame(width: 9, height: 9)
            if series.count > 1 {
                Picker(index == metric ? "Sort and compare by" : "Second comparison", selection: Binding(get: { index }, set: change)) {
                    ForEach(series.indices, id: \.self) { i in Text(series[i].label).tag(i) }
                }.labelsHidden().pickerStyle(.menu)
            } else { Text(series[index].label) }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func bar(_ point: ComparisonSeries.Point?, axis: ComparisonSeries, ink: Color) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            if let point {
                Text(point.display).font(.system(size: 20, design: .rounded).monospacedDigit())
                    .lineLimit(1).minimumScaleFactor(0.65).help(point.display)
                GeometryReader { geo in
                    Capsule().fill(.quaternary).overlay(alignment: .leading) {
                        Capsule().fill(ink).frame(width: geo.size.width * (point.value / axis.maximum))
                    }
                }.frame(height: 10)
            } else {
                Text("Unavailable").foregroundStyle(.secondary)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(axis.label + ", " + (point?.display ?? "Unavailable"))
    }

    var body: some View {
        let axis = series[metric]
        let points = axis.points.sorted { ascending ? $0.value < $1.value : $0.value > $1.value }
        let other = series.indices.contains(second) ? series[second] : nil
        let paired = Dictionary(uniqueKeysWithValues: (other?.points ?? []).map { ($0.id, $0) })
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 24) {
                Button { ascending.toggle() } label: {
                    Label(ascending ? "Low to high" : "High to low", systemImage: ascending ? "arrow.up" : "arrow.down")
                }.accessibilityValue("Sorted by " + axis.label).frame(width: 128, alignment: .leading).help("Reverse the order by " + axis.label)
                chooser(metric, tint: primaryInk) { next in
                    if next == second { second = metric }
                    metric = next
                }
                if other != nil {
                    chooser(second, tint: secondaryInk) { next in
                        if next == metric { metric = second }
                        second = next
                    }
                }
            }
            Divider()
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(points) { point in
                        HStack(spacing: 24) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(point.name).font(.title3).lineLimit(2).help(point.name)
                                if !selected.contains(point.id) { Text("Excluded").font(.caption).foregroundStyle(.secondary) }
                            }.frame(width: 128, alignment: .leading)
                            bar(point, axis: axis, ink: primaryInk)
                            if let other { bar(paired[point.id], axis: other, ink: secondaryInk) }
                        }.padding(.vertical, 15).accessibilityElement(children: .combine)
                        if point.id != points.last?.id { Divider() }
                    }
                }
            }
            HStack {
                Text("Sorted by \(axis.label.lowercased()) · \(points.count) of \(total) options")
                Spacer()
                Text(points.count < total ? "Review missing values in Table" : "Each scale starts at zero")
            }.foregroundStyle(.secondary).font(.callout)
        }.animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: other)
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.22), value: points)
    }
}
