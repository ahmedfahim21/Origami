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
        check(SnapshotWidget<Slot5>())
        check(SnapshotWidget<Slot6>())
        print("Verified Checklist, Focus and all six widget configurations")
    }
}
