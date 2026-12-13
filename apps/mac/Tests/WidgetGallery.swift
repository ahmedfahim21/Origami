import AppKit
import SwiftUI
import WidgetKit

/// Build each actual configuration. A SwiftUI content preview never evaluates
/// the gallery metadata that WidgetKit reads when discovering the extension.
@main struct WidgetGallery {
    @MainActor static func main() {
        _ = NSApplication.shared
        func check<W: Widget>(_ widget: W) {
            withExtendedLifetime(widget.body) {}
        }
        check(OrigamiWidget())
        check(FocusWidget())
        check(SnapshotWidget<Slot1>())
        check(SnapshotWidget<Slot2>())
        check(SnapshotWidget<Slot3>())
        check(SnapshotWidget<Slot4>())
        let sizes = [Slot1.size, Slot2.size, Slot3.size, Slot4.size]
        precondition(sizes.map(\.slot) == [1, 2, 3, 4])
        precondition(sizes.map(\.family) == [.systemMedium, .systemSmall, .systemLarge, .systemExtraLarge])
        var vacant = SnapshotItem(slot: 2, value: nil, failed: false)
        precondition(!vacant.vacantPreview)
        vacant.gallery = true
        precondition(vacant.vacantPreview)
        precondition(!SnapshotItem(slot: 2, value: nil, failed: true, gallery: true).vacantPreview)
        print("Verified four fixed widget sizes, vacant gallery state, Checklist and Focus")
    }
}
