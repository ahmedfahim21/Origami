import SwiftUI
import WidgetKit
import OpenUIAppleWidgets

enum SlotSize: String, CaseIterable {
    case small = "Small", medium = "Medium", large = "Large", wide = "Extra large"
    // Keep publications tied to the same slot numbers when WidgetKit kinds change.
    var slot: Int {
        switch self {
        case .medium: 1
        case .small: 2
        case .large: 3
        case .wide: 4
        }
    }
    var name: String { "\(rawValue) · Slot \(slot)" }
    var family: WidgetFamily {
        switch self {
        case .small: .systemSmall
        case .medium: .systemMedium
        case .large: .systemLarge
        case .wide: .systemExtraLarge
        }
    }
    var dimensions: CGSize {
        CGSize(width: self == .small ? 158 : self == .wide ? 698 : 338, height: tall ? 338 : 158)
    }
    var tall: Bool { self == .large || self == .wide }
}

/// WidgetKit fixes the canvas. Give larger type space by reducing decoration
/// before shortening the label or shrinking the number.
struct WidgetSpacing {
    let scale: CGFloat

    init(scale: CGFloat, category: DynamicTypeSize = .large) {
        // AppKit may report an accessibility category with an unscaled metric.
        // Use the larger signal once so we never compound the two adjustments.
        let minimum: CGFloat = switch category {
        case .xLarge: 1.1
        case .xxLarge: 1.2
        case .xxxLarge: 1.3
        default: category.isAccessibilitySize ? 1.5 : 0.9
        }
        self.scale = max(minimum, scale)
    }

    func gap(_ points: CGFloat) -> CGFloat {
        max(2, (points / min(2, max(0.9, scale))).rounded())
    }

    var checklistRows: Int { scale > 1.2 ? 2 : 3 }
    var artworkWidth: CGFloat { max(60, min(94, gap(94))) }
}

struct WidgetTypography: DynamicProperty {
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1
    @Environment(\.dynamicTypeSize) private var category

    var spacing: WidgetSpacing { WidgetSpacing(scale: scale, category: category) }
    var caption: Font { category.isAccessibilitySize ? .body : .caption }
}

/// Keep the numerator exact. Only compress the decorative marks for long plans.
struct ProgressMarks {
    let current: Int
    let total: Int
    var count: Int { min(total, 28) }
    var fraction: Double { total > 0 ? Double(current) / Double(total) : 0 }
    var percent: String {
        if current == total { return "100%" }
        if current > 0 && fraction < 0.01 { return "<1%" }
        return "\(min(99, Int((fraction * 100).rounded())))%"
    }
    func fill(_ index: Int) -> Double {
        min(1, max(0, fraction * Double(count) - Double(index)))
    }
}

private struct ProgressTicket: View {
    let marks: ProgressMarks
    let title: String
    let small: Bool
    private let mint = Color(red: 0.7, green: 1, blue: 0.83)

    var body: some View {
        let stack = small ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                          : AnyLayout(HStackLayout(spacing: 14))
        stack {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: title).font(.system(size: small ? 13 : 16)).lineLimit(small ? 1 : 2)
                Text(marks.percent).font(.system(size: small ? 32 : 38, design: .rounded))
                    .monospacedDigit().foregroundStyle(mint)
                Text("\(marks.current) of \(marks.total) complete").font(.system(size: small ? 11 : 13))
            }.lineLimit(1).minimumScaleFactor(0.72)
            if !small { Spacer(minLength: 0) }
            Canvas { context, bounds in
                let columns = min(marks.count, small ? 14 : (marks.count > 14 ? 7 : 5))
                guard columns > 0 else { return }
                let rows = (marks.count + columns - 1) / columns
                let width = bounds.width / CGFloat(columns)
                let height = bounds.height / CGFloat(rows)
                for i in 0..<marks.count {
                    let rect = CGRect(x: CGFloat(i % columns) * width, y: CGFloat(i / columns) * height,
                                      width: width, height: height).insetBy(dx: small ? 1 : 2, dy: small ? 1 : 2)
                    let tile = Path(roundedRect: rect, cornerRadius: small ? 3 : 5)
                    context.fill(tile, with: .color(.white.opacity(0.18)))
                    var ink = context
                    ink.clip(to: Path(CGRect(x: rect.minX, y: rect.minY, width: rect.width * marks.fill(i), height: rect.height)))
                    ink.fill(tile, with: .color(mint))
                }
            }
            .frame(width: small ? nil : 126, height: small ? 20 : 78)
            .accessibilityHidden(true)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: small ? .bottomLeading : .leading)
    }
}

/// The editor and extension use the same typography, spacing and family breakpoints.
struct WidgetFace: View {
    let entry: AnswerEntry
    let linked: Bool
    let size: SlotSize
    var now: Date = .now
    private var typography = WidgetTypography()

    // The compact face allows one line on small widgets. Keep the metric legible
    // while retaining the full plan title in the publication and editor.
    var displayEntry: AnswerEntry {
        guard size == .small, case .progress = entry.visual,
              entry.title.hasPrefix(entry.primary.label + " · ") else { return entry }
        return AnswerEntry(date: entry.date, title: entry.primary.label, primary: entry.primary,
                           secondary: entry.secondary, visual: entry.visual)
    }

    var body: some View {
        let spacing = typography.spacing
        let mode = linked ? "Linked" : "Snapshot"
        let symbol = linked ? "link" : "camera"
        VStack(alignment: .leading, spacing: spacing.gap(size.tall ? 15 : 6)) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: spacing.gap(4)) {
                    Text("Slot \(size.slot)").fixedSize()
                    Spacer(minLength: 2)
                    if size != .small { Image(systemName: symbol) }
                    Text(mode).fixedSize()
                }
                HStack {
                    Text("#\(size.slot)")
                    Spacer(minLength: 2)
                    Text(mode)
                }.minimumScaleFactor(0.8)
            }
            .font(typography.caption).lineLimit(1).foregroundStyle(.white.opacity(0.9))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Slot \(size.slot), \(mode)")
            if case .progress(let current, let total) = entry.visual, !size.tall, spacing.scale <= 1.2 {
                ProgressTicket(marks: ProgressMarks(current: current, total: total),
                               title: displayEntry.title, small: size == .small)
            } else {
                AnswerVisualView(entry: displayEntry, visual: entry.visual, family: size.family, now: now)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
    }
}

/// A vacant position in Edit Widgets. No sample values or inert controls.
struct VacantSlotFace: View {
    private var typography = WidgetTypography()
    let size: SlotSize

    var body: some View {
        VStack(spacing: typography.spacing.gap(size.tall ? 12 : 6)) {
            Image(systemName: "square.stack.3d.up")
                .font(.system(size: size.tall ? 38 : 24, weight: .light))
                .foregroundStyle(.secondary)
            Text("Slot \(size.slot)").font(size.tall ? .title2 : .body)
            Text("Available").font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay {
            RoundedRectangle(cornerRadius: size.tall ? 22 : 14, style: .continuous)
                .strokeBorder(.primary.opacity(0.22), style: StrokeStyle(lineWidth: 1, dash: [4, 5]))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(size.name), available. Publish from Origami.")
    }
}
