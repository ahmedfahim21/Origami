import SwiftUI
import WidgetKit
import OpenUIAppleWidgets

enum SlotSize: String, CaseIterable {
    case small = "Small", medium = "Medium", large = "Large", wide = "Extra large"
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

/// The editor and extension use the same typography, spacing and family breakpoints.
struct WidgetFace: View {
    let entry: AnswerEntry
    let visual: AnswerVisual?
    let slot: Int
    let linked: Bool
    let size: SlotSize
    var now: Date = .now

    var body: some View {
        VStack(alignment: .leading, spacing: size.tall ? 15 : 6) {
            HStack(spacing: 4) {
                Text("Slot \(slot)")
                Spacer(minLength: 2)
                if size != .small { Image(systemName: linked ? "link" : "camera").accessibilityHidden(true) }
                Text(linked ? "Linked" : "Snapshot")
            }.font(.caption).lineLimit(1).minimumScaleFactor(0.8).foregroundStyle(.white.opacity(0.85))
            AnswerVisualView(entry: entry, visual: visual, family: size.family, now: now)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
    }
}
