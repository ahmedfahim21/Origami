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

/// The editor and extension use the same typography, spacing and family breakpoints.
struct WidgetFace: View {
    let entry: AnswerEntry
    let linked: Bool
    let size: SlotSize
    var now: Date = .now
    private var typography = WidgetTypography()

    // The ring view allows one line on small widgets. Keep the metric legible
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
            AnswerVisualView(entry: displayEntry, visual: entry.visual, family: size.family, now: now)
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
