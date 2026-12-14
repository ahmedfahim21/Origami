import AppKit
import OpenUIAppleWidgets
import Testing
@testable import OrigamiNotch

@MainActor struct LiveUpdateTests {
    @Test func followsOnlyTheReviewedRowAndLabels() throws {
        var card = try WidgetDraft(text: "Name|Price|Storage|Other\nGalaxy S25|₹49000|128 GB|secret\nPixel 9|₹42000|256 GB|hidden").card()
        card.live = LiveContext(appId: "phones", itemIds: ["i2","i1"], sources: [])
        let link = WidgetLink(appId: "phones", rowId: "i1", title: "Pixel 9", primary: "Price", secondary: "Storage")
        let initial = try link.resolve(card)
        #expect(initial.title == "Pixel 9" && initial.primary == .init(label: "Price", value: "₹42000"))
        #expect(initial.secondary == .init(label: "Storage", value: "256 GB"))
        var next = try WidgetDraft(text: "Name|Price|Storage|Other\nPixel 9|₹39000|256 GB|hidden\nGalaxy S25|₹48000|128 GB|secret").card()
        next.live = .init(appId: "phones", itemIds: ["i1","i2"], sources: [])
        let updated = try link.resolve(next)
        #expect(updated.title == initial.title && updated.secondary == initial.secondary)
        #expect(updated.primary == .init(label: "Price", value: "₹39000"))
        next.live = card.live
        #expect(throws: CardDocument.DocumentError.self) { try link.resolve(next) }
        next.live = .init(appId: "other", itemIds: ["i1","i2"], sources: [])
        #expect(throws: CardDocument.DocumentError.self) { try link.resolve(next) }
        next.live = .init(appId: "phones", itemIds: ["i3","i2"], sources: [])
        #expect(throws: CardDocument.DocumentError.self) { try link.resolve(next) }
    }

    @Test func metricRecommendationFavorsComparableFields() throws {
        let card = try WidgetDraft(text: "Area|Type|Monthly rent|Metro\nBandra|2BHK||\nAndheri|2BHK|₹45,000|5 min").card()
        let doc = try CardDocument(card, done: [])
        #expect(doc.suggestedMetricRow == 1)
        #expect(doc.preferredLabels(["Type","Metro","Monthly rent"]) == ["Monthly rent","Metro","Type"])
        #expect(doc.reviewedIndices == [0,1])
    }

    @Test func interleavedEditorsRejectStaleReplaceAndClearOnlyOnTheChangedSlot() throws {
        var slots = LiveUpdates.Slots()
        let empty = slots
        slots.changed(1)
        let firstEditor = slots
        try slots.check(firstEditor, slot: 1)
        #expect(throws: CardDocument.DocumentError.self) { try slots.check(empty, slot: 1) }
        slots.changed(2)
        try slots.check(firstEditor, slot: 1)
        let secondEditor = slots
        slots.changed(1)
        #expect(throws: CardDocument.DocumentError.self) { try slots.check(firstEditor, slot: 1) }
        #expect(throws: CardDocument.DocumentError.self) { try slots.check(secondEditor, slot: 1) }
        try slots.check(secondEditor, slot: 2)
        try slots.check(empty, slot: 3)
        try slots.check(empty, slot: 4)
    }

    @Test func atomicSlotChangesAreIsolatedAndReversible() throws {
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        let one = AnswerEntry(date: .now, title: "Flat", primary: .init(label: "Rent", value: "₹21,000"))
        let two = AnswerEntry(date: .now, title: "Gym", primary: .init(label: "Sets", value: "3"))
        #expect(try SnapshotFiles.read(1, in: folder) == nil)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let oldSlot = try SnapshotFiles.file(1, in: folder)
        try MetricTransfer.encode(one).write(to: oldSlot)
        #expect(try SnapshotFiles.read(1, in: folder) == one)
        #expect(try SnapshotFiles.publication(1, in: folder)?.linked == false)
        try Data("{}".utf8).write(to: oldSlot)
        #expect(throws: DecodingError.self) { try SnapshotFiles.read(1, in: folder) }
        try SnapshotFiles.publish(one, slot: 1, in: folder)
        try SnapshotFiles.publish(two, slot: 2, in: folder, linked: true)
        #expect(Set(SnapshotFiles.slots.map(SnapshotFiles.kind)).count == 4)
        #expect(try SnapshotFiles.publication(1, in: folder)?.linked == false)
        #expect(try SnapshotFiles.publication(2, in: folder)?.linked == true)
        #expect(try SnapshotFiles.read(1, in: folder) == one)
        #expect(throws: MetricTransfer.Invalid.self) { try SnapshotFiles.publish(one, slot: 5, in: folder) }
        #expect(throws: MetricTransfer.Invalid.self) {
            try SnapshotFiles.publish(.init(date: .now, title: "", primary: one.primary), slot: 1, in: folder)
        }
        #expect(try SnapshotFiles.read(1, in: folder) == one)
        try SnapshotFiles.publish(nil, slot: 1, in: folder)
        #expect(try SnapshotFiles.read(1, in: folder) == nil)
        #expect(try SnapshotFiles.read(2, in: folder) == two)
        try FileManager.default.removeItem(at: folder)
    }

    @Test func noImplicitMonitoringOfSelectionsFilesOrScreenshots() {
        for title in ["Selected text", "Selection in Notes", "Picture from Notes", "Notes", ""] {
            #expect(LiveContext.Source(id: "t1", title: title, app: "Notes", url: "origami-window://app/Notes/x").approved() == nil)
        }
        #expect(LiveContext.Source(id: "t1", title: "report.pdf", app: FileSource.label, url: "origami-window://app/file/test").approved() == nil)
        #expect(LiveContext.Source(id: "t1", title: "Local", app: "", url: "file:///test").approved() == nil)
        let web = LiveContext.Source(id: "t1", title: "Page", app: "", url: "https://example.org")
        #expect(web.approved() == web)
    }
}

extension LiveUpdateTests {
    @Test func refreshPreservesReviewedRowsAndNormalizesNightlyRates() throws {
        var before = try WidgetDraft(text: "Hotel|Rate\nAmber Lodge|₹4100 per night\nLotus Inn|₹3700 per night").card()
        before.live = LiveContext(appId: "rates", itemIds: ["amber", "lotus"], sources: [])
        let reviewed = try CardDocument(before, done: [1], restoring: true)
        var after = try WidgetDraft(text: "Hotel|Rate\nLotus Inn|₹3700 per night\nPink Palace|₹5200 per night\nAmber Lodge|₹4600 per night").card()
        after.live = LiveContext(appId: "rates", itemIds: ["lotus", "pink", "amber"], sources: [])
        let updated = try #require(try reviewed.refreshed(with: after))
        #expect(updated.card.rows == [after.rows[2], before.rows[1]])
        #expect(updated.card.live == before.live)
        #expect(updated.card.title == before.title)
        #expect(updated.selected == [1])
        #expect(ComparisonSeries.make(updated.card).first?.points.map(\.value) == [4600,3700])
        #expect(try updated.refreshed(with: after) == nil)
        after.live = .init(appId: "other", itemIds: [], sources: [])
        #expect(try reviewed.refreshed(with: after) == nil)
        after.live = .init(appId: "rates", itemIds: ["amber","pink","lotus"], sources: [])
        #expect(throws: CardDocument.DocumentError.self) { try reviewed.refreshed(with: after) }
        let mixed = try WidgetDraft(text: "Hotel|Rate\nAmber Lodge|₹4100 per night\nLotus Inn|₹3700 per month").card()
        #expect(ComparisonSeries.make(mixed).isEmpty)
    }
}
