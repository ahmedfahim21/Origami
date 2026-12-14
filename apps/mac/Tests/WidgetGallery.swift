import AppKit
import OpenUIAppleWidgets
import SwiftUI
import WidgetKit

/// Build each actual configuration. A SwiftUI content preview never evaluates
/// the gallery metadata that WidgetKit reads when discovering the extension.
@main struct WidgetGallery {
    @MainActor static func main() throws {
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
        let kinds = sizes.map { SnapshotFiles.kind($0.slot) }
        precondition(kinds == ["OrigamiSlot1Medium", "OrigamiSnapshot2", "OrigamiSnapshot3", "OrigamiSnapshot4"])
        precondition(OrigamiWidget.kind == "OrigamiChecklistMedium" && FocusWidget.kind == "OrigamiFocusSmall")

        // Read through the extension, including a replacement at the same slot.
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        let first = AnswerEntry(date: .now, title: "Old", primary: .init(label: "Days", value: "0"))
        let next = AnswerEntry(date: .now, title: "Plan", primary: .init(label: "Problems done", value: "12 of 150"),
                               visual: .progress(current: 12, total: 150))
        try SnapshotFiles.publish(first, slot: 1, in: folder)
        try SnapshotFiles.publish(first, slot: 2, in: folder)
        let before = SnapshotItem.load(1, folder: folder)
        precondition(before.value == first && before.published && !before.failed && !before.linked)
        try SnapshotFiles.publish(next, slot: 1, in: folder, linked: true)
        let after = SnapshotItem.load(1, folder: folder)
        precondition(after.value == next && after.published && !after.failed && after.linked && after.slot == 1)
        let other = SnapshotItem.load(2, folder: folder)
        precondition(other.value == first && other.published && !other.failed && !other.linked && other.slot == 2)
        try FileManager.default.removeItem(at: folder)
        var vacant = SnapshotItem(slot: 2, value: nil, failed: false)
        precondition(!vacant.vacantPreview)
        vacant.gallery = true
        precondition(vacant.vacantPreview)
        precondition(!SnapshotItem(slot: 2, value: nil, failed: true, gallery: true).vacantPreview)
        if let path = ProcessInfo.processInfo.environment["ORIGAMI_FOCUS_PREVIEW"] {
            let face = FocusFace(entry: FocusEntry("Hash maps", 25), hasBackground: true)
                .padding(16).frame(width: 158, height: 158)
                .background(FocusBackground())
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            let renderer = ImageRenderer(content: face)
            renderer.scale = 3
            guard let image = renderer.cgImage,
                  let bytes = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
                fatalError("Could not render Focus")
            }
            try bytes.write(to: URL(filePath: path))
        }
        print("Verified four fixed widget sizes, vacant gallery state, Checklist and Focus")
    }
}
