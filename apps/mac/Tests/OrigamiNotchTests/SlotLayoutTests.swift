import AppKit
import SwiftUI
import Testing
import OpenUIAppleWidgets
import OpenUIApple
@testable import OrigamiNotch

@MainActor struct SlotLayoutTests {
    @Test func linkedPlanUsesTaskCountsIndependentOfReviewedSourceRows() throws {
        var card = try DesktopCard.checklist((1...25).map { "Topic \($0)" }.joined(separator: "\n"), title: "Study")
        card.live = .init(appId: "study", itemIds: (1...25).map(String.init), sources: [],
                          progress: .init(current: 8, total: 117))
        let doc = try CardDocument(card, done: [])
        let link = try #require(doc.progressLink)
        let entry = try doc.slotContent(.progress, series: nil, event: nil, day: .now)
        #expect(entry.visual == .progress(current: 8, total: 117))
        #expect(entry.primary == .init(label: "Completed", value: "8 of 117"))
        #expect(entry.secondary == .init(label: "Remaining", value: "109"))
        #expect(entry.title == "Study" && doc.selected.isEmpty)
        card.live?.progress = .init(current: 9, total: 117)
        let next = try link.refreshed(card)
        #expect(next.visual == .progress(current: 9, total: 117))
        #expect(next.primary == .init(label: "Completed", value: "9 of 117"))
        #expect(next.secondary == .init(label: "Remaining", value: "108"))
        #expect(next.title == entry.title && entry.visual == .progress(current: 8, total: 117))
        card.live?.progress = .init(current: 118, total: 117)
        #expect(throws: CardDocument.DocumentError.self) { try link.refreshed(card) }
        card.live?.progress = nil
        #expect(throws: CardDocument.DocumentError.self) { try link.refreshed(card) }
        card.live = .init(appId: "other", itemIds: [], sources: [], progress: .init(current: 2, total: 5))
        #expect(throws: CardDocument.DocumentError.self) { try link.refreshed(card) }
    }

    @Test func independentPlannerMetricsRemainBoundAcrossSaves() throws {
        var card = try DesktopCard.checklist((1...17).map { "Input \($0)" }.joined(separator: "\n"), title: "Interview planner")
        card.live = .init(appId: "planner", itemIds: (1...17).map(String.init), sources: [])
        let unavailable = try CardDocument(card, done: [0])
        #expect(unavailable.slotLayouts == [.list, .countdown])
        #expect(throws: CardDocument.DocumentError.self) { try unavailable.snapshot(row: nil) }
        #expect(throws: CardDocument.DocumentError.self) {
            try unavailable.slotContent(.progress, series: nil, event: nil, day: .now)
        }

        let json = #"{"current":12,"total":150,"unit":"problems","alternatives":[{"current":3,"total":16,"unit":"topics"},{"current":3,"total":100,"unit":"daysPercent"}]}"#
        card.live?.progress = try JSONDecoder().decode(LiveContext.Progress.self, from: Data(json.utf8))
        let doc = try CardDocument(card, done: [0])
        #expect(doc.slotLayouts == [.progress, .list, .countdown])
        #expect(throws: CardDocument.DocumentError.self) { try doc.snapshot(row: nil) }
        let problems = try #require(doc.progressLink)
        let topics = try #require(doc.progressLink(for: "Topics mastered"))
        let days = try #require(doc.progressLink(for: "Days done"))
        let stored = try JSONDecoder().decode(WidgetLink.self, from: JSONEncoder().encode(topics))
        #expect(stored == topics && stored != problems)
        let first = try doc.slotContent(.progress, series: nil, event: nil, day: .now)
        #expect(first.visual == .progress(current: 12, total: 150))
        #expect(first.primary == .init(label: "Problems done", value: "12 of 150"))
        #expect(first.secondary == .init(label: "Remaining", value: "138"))
        #expect(first.title == "Problems done · Interview planner")
        let before = try doc.slotContent(.progress, series: nil, event: nil, day: .now, metric: topics.primary)
        #expect(before.visual == .progress(current: 3, total: 16))
        let percent = try days.refreshed(card)
        #expect(percent.primary == .init(label: "Days done", value: "3%"))
        #expect(percent.visual == nil && percent.secondary == nil && percent.title == card.title)
        card.live?.progress?.alternatives = [.init(current: 3, total: 100, unit: .daysPercent),
                                             .init(current: 4, total: 16, unit: .topics)]
        let after = try stored.refreshed(card)
        #expect(after.visual == .progress(current: 4, total: 16))
        #expect(after.primary == .init(label: "Topics mastered", value: "4 of 16"))
        #expect(after.secondary == .init(label: "Remaining", value: "12"))
        #expect(after.title == before.title && after.title == "Topics mastered · Interview planner")
        let compact = WidgetFace(entry: after, linked: true, size: .small).displayEntry
        #expect(compact == AnswerEntry(date: after.date, title: "Topics mastered", primary: after.primary,
                                       secondary: after.secondary, visual: after.visual))
        #expect(WidgetFace(entry: after, linked: true, size: .medium).displayEntry == after)
        #expect(try problems.refreshed(card).visual == first.visual)
        #expect(try days.refreshed(card).primary == percent.primary)
        card.live?.progress?.alternatives = nil
        #expect(throws: CardDocument.DocumentError.self) { try stored.refreshed(card) }
        #expect(try problems.refreshed(card).visual == first.visual)
    }

    @Test func chartsAreBoundToReviewedRowsEvenAfterReorder() throws {
        var card = try WidgetDraft(text: "Phone|Price|Source\niPhone 16|₹60,000|private.pdf\nGalaxy S25|₹45,000|offer.pdf\nExcluded|$300|secret").card()
        card.live = .init(appId: "phones", itemIds: ["i","g","x"], sources: [])
        let document = try CardDocument(card, done: [])
        #expect(document.widgetSeries.isEmpty)
        let view = AnswerView()
        view.display(document.preview)
        func buttons(_ view: NSView) -> [NSButton] {
            if let button = view as? NSButton { return [button] }
            return view.subviews.flatMap(buttons)
        }
        try #require(buttons(view).first { $0.title == "Excluded" }).performClick(nil)
        #expect(document.widgetNames == ["iPhone 16", "Galaxy S25"])
        #expect(document.slotLayouts == [.comparison, .spotlight, .list, .countdown])
        let series = try #require(document.widgetSeries.first)
        let entry = try document.slotContent(.comparison, series: series, event: nil, day: .now)
        #expect(entry.title == card.title && entry.primary == .init(label: "Price", value: "2 options") && entry.secondary == nil)
        #expect(entry.visual == .comparison(label: "Price", bars: [
            .init(name: "iPhone 16", display: "₹60,000", fraction: 1),
            .init(name: "Galaxy S25", display: "₹45,000", fraction: 0.75)]))
        let link = try #require(document.chartLink(series))
        #expect(link.chartRows?.map(\.id) == ["i","g"])
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        try SnapshotFiles.publish(entry, slot: 4, in: folder, linked: true)
        let saved = try #require(try SnapshotFiles.publication(4, in: folder))
        #expect(saved.entry == entry && saved.linked)
        let export = try MetricTransfer.encode(entry)
        #expect(try JSONDecoder().decode(AnswerEntry.self, from: export) == entry)
        let file = try Data(contentsOf: SnapshotFiles.file(4, in: folder))
        let envelope = try #require(JSONSerialization.jsonObject(with: file) as? [String: Any])
        #expect(Set(envelope.keys) == ["entry", "linked"])
        let payload = try #require(envelope["entry"] as? [String: Any])
        #expect(Set(payload.keys) == ["date", "title", "primary", "visual"])
        let invalid = AnswerEntry(date: entry.date, title: entry.title, primary: entry.primary, visual: .progress(current: 3, total: 2))
        #expect(throws: AnswerVisual.ValidationError.self) { try SnapshotFiles.publish(invalid, slot: 4, in: folder) }
        #expect(throws: AnswerVisual.ValidationError.self) { try MetricTransfer.decode(JSONEncoder().encode(invalid)) }
        #expect(try Data(contentsOf: SnapshotFiles.file(4, in: folder)) == file)
        let raw = try String(contentsOf: SnapshotFiles.file(4, in: folder), encoding: .utf8)
        #expect(!raw.contains("Excluded") && !raw.contains(".pdf") && !raw.contains("rowId"))
        try FileManager.default.removeItem(at: folder)
        var next = try WidgetDraft(text: "Phone|Price\nNew|₹1\nGalaxy S25|₹40,000\niPhone 16|₹50,000").card()
        next.live = .init(appId: "phones", itemIds: ["new","g","i"], sources: [])
        let updated = try link.refreshed(next)
        #expect(updated.title == entry.title && updated.primary == entry.primary && updated.secondary == nil)
        #expect(updated.visual == .comparison(label: "Price", bars: [
            .init(name: "iPhone 16", display: "₹50,000", fraction: 1),
            .init(name: "Galaxy S25", display: "₹40,000", fraction: 0.8)]))
        next.live = card.live
        #expect(throws: CardDocument.DocumentError.self) { try link.refreshed(next) }
        #expect(throws: CardDocument.DocumentError.self) { try document.slotContent(.countdown, series: nil, event: 2, day: .now) }
    }

    @Test func previewSlotsRetainTheirVisualWhenReopened() throws {
        let entry = AnswerEntry(date: .now, title: "Revision", primary: .init(label: "Completed", value: "2 of 5"))
        let visual = AnswerVisual.progress(current: 2, total: 5)
        struct Draft: Encodable {
            let entry: AnswerEntry
            let linked: Bool
            let visual: AnswerVisual
        }
        let data = try JSONEncoder().encode(Draft(entry: entry, linked: false, visual: visual))
        let saved = try JSONDecoder().decode(SnapshotFiles.Publication.self, from: data)
        #expect(!saved.linked)
        #expect(saved.entry == AnswerEntry(date: entry.date, title: entry.title, primary: entry.primary, visual: visual))
        let rewritten = try JSONEncoder().encode(saved)
        let object = try #require(JSONSerialization.jsonObject(with: rewritten) as? [String: Any])
        #expect(Set(object.keys) == ["entry", "linked"])
        #expect(try JSONDecoder().decode(SnapshotFiles.Publication.self, from: rewritten).entry == saved.entry)
    }

    @Test func progressAndListUseActualReviewState() throws {
        let card = try DesktopCard.checklist("[x] Arrays\nGraphs\nTrees\nHeaps\nMath\nDP\nLists\nSorting", title: "Interview prep")
        let doc = try CardDocument(card, done: card.initiallyDone)
        #expect(doc.slotLayouts == [.progress, .spotlight, .list, .countdown])
        let summary = try doc.slotContent(.progress, series: nil, event: nil, day: .now)
        #expect(summary.primary.value == "1 of 8" && summary.secondary?.value == "7")
        #expect(summary.visual == .progress(current: 1, total: 8))
        let list = try doc.slotContent(.list, series: nil, event: nil, day: .now)
        #expect(list.visual == .list(names: ["Graphs","Trees","Heaps","Math","DP","Lists"], total: 7))
        let day = Date(timeIntervalSince1970: 1800000000)
        let event = try doc.slotContent(.countdown, series: nil, event: 1, day: day)
        #expect(event.title == "Graphs" && event.visual == .countdown(day: day))
        for snapshot in [summary, list, event] {
            #expect(try MetricTransfer.decode(MetricTransfer.encode(snapshot)) == snapshot)
        }
        #expect(doc.selected == [0] && doc.card == card)
        let complete = try CardDocument(card, done: Set(card.rows.indices))
        #expect(!complete.slotLayouts.contains(.list))
    }

    @Test func countdownTicksAtMidnightEvenWhenTheClockChanges() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try #require(TimeZone(identifier: "America/Los_Angeles"))
        let now = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 7, hour: 17)))
        let dates = SnapshotFiles.midnights(after: now, calendar: calendar)
        #expect(dates.count == 7)
        #expect(dates.map { calendar.component(.hour, from: $0) } == Array(repeating: 0, count: 7))
        #expect(dates.map { calendar.component(.day, from: $0) } == Array(8...14))
        #expect(dates[1].timeIntervalSince(dates[0]) == 23 * 3600)
    }

    @Test func largeTextMakesSpaceWithoutChangingTheSlotOrSkippingTasks() {
        let normal = WidgetSpacing(scale: 1)
        let large = WidgetSpacing(scale: 1, category: .accessibility3)
        #expect(large.scale == 1.5)
        #expect(WidgetSpacing(scale: 1.6, category: .accessibility3).scale == 1.6)
        #expect(WidgetSpacing(scale: 1, category: .xxxLarge).checklistRows == 2)
        #expect(normal.gap(6) == 6 && normal.gap(15) == 15)
        #expect(large.gap(6) == 4 && large.gap(15) == 10)
        #expect(normal.artworkWidth == 94 && large.artworkWidth == 63)
        #expect(WidgetSpacing(scale: 4).artworkWidth == 60)
        #expect(normal.checklistRows == 3 && large.checklistRows == 2)
        let list = WidgetList(text: "Study :: Arrays | Graphs | Maps | Sets | Stacks")
        let pages = (0..<3).flatMap { list.visible(done: [], limit: large.checklistRows, page: $0) }
        #expect(Set(pages) == Set(list.items.indices))
    }

    @Test func progressMarksKeepSmallCountsExactAndNeverRoundUpToDone() {
        let short = ProgressMarks(current: 1, total: 3)
        #expect(short.percent == "33%")
        #expect((0..<short.count).map(short.fill) == [1, 0, 0])
        let long = ProgressMarks(current: 149, total: 150)
        #expect(long.count == 28 && long.fill(27) > 0 && long.fill(27) < 1)
        #expect(ProgressMarks(current: 999, total: 1000).percent == "99%")
        #expect(ProgressMarks(current: 1, total: 1000).percent == "<1%")
        #expect(ProgressMarks(current: 0, total: 7).percent == "0%")
        #expect(ProgressMarks(current: 7, total: 7).percent == "100%")
    }

    @Test func slotFamilyPreviewsFitTheEditor() throws {
        let now = try #require(ISO8601DateFormatter().date(from: "2026-12-13T10:00:00Z"))
        let entry = AnswerEntry(date: now, title: "Indiranagar", primary: .init(label: "Rent", value: "₹32,000"), secondary: .init(label: "Metro", value: "6 min"))
        let chart = AnswerVisual.comparison(label: "Monthly rent", bars: [
            .init(name: "Indiranagar", display: "₹32,000", fraction: 0.8),
            .init(name: "Koramangala", display: "₹40,000", fraction: 1),
            .init(name: "HSR Layout", display: "₹28,000", fraction: 0.7),
            .init(name: "Jayanagar", display: "₹24,000", fraction: 0.6),
            .init(name: "Whitefield", display: "₹26,000", fraction: 0.65),
            .init(name: "Domlur", display: "₹30,000", fraction: 0.75)])
        let trip = AnswerVisual.countdown(day: now.addingTimeInterval(86400 * 9))
        let ring = AnswerVisual.progress(current: 9, total: 14)
        let list = AnswerVisual.list(names: ["Arrays","Maps","Graphs","Sorting","Heaps","Revision"], total: 7)
        func face(_ size: SlotSize, _ visual: AnswerVisual?, title: String) -> some View {
            let value = AnswerEntry(date: now, title: title, primary: entry.primary, secondary: entry.secondary, visual: visual)
            return WidgetFace(entry: value, linked: size == .medium, size: size, now: now)
                .padding(16).frame(width: size.dimensions.width, height: size.dimensions.height)
                .background(SnapshotBackground(entry: value))
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        #expect(SnapshotFiles.slots == [1, 2, 3, 4])
        #expect(SlotSize.allCases.map(\.slot) == [2, 1, 3, 4])
        for size in SlotSize.allCases {
            let vacant = VacantSlotFace(size: size).frame(width: size.dimensions.width, height: size.dimensions.height)
            let preview = try #require(ImageRenderer(content: vacant).cgImage)
            #expect(preview.width == Int(size.dimensions.width) && preview.height == Int(size.dimensions.height))
            for visual: AnswerVisual? in [nil, chart, ring, trip, list] {
                let rendered = ImageRenderer(content: face(size, visual, title: entry.title))
                let image = try #require(rendered.cgImage)
                #expect(image.width == Int(size.dimensions.width) && image.height == Int(size.dimensions.height))
            }
        }
        if let path = ProcessInfo.processInfo.environment["ORIGAMI_WIDGET_PREVIEW"] {
            let focusPath = try #require(ProcessInfo.processInfo.environment["ORIGAMI_FOCUS_PREVIEW"])
            let focus = try #require(NSImage(contentsOfFile: focusPath))
            let sheet = HStack(spacing: 22) {
                face(.large, chart, title: "Bengaluru flats")
                VStack(spacing: 22) {
                    face(.medium, ring, title: "Interview prep")
                    HStack(spacing: 22) {
                        face(.small, trip, title: "Jaipur trip")
                        Image(nsImage: focus).resizable().frame(width: 158, height: 158)
                    }
                }
            }.padding(24).background(Color(red: 0.91, green: 0.92, blue: 0.97))
            let renderer = ImageRenderer(content: sheet)
            renderer.scale = 2
            let image = try #require(renderer.cgImage)
            let bytes = try #require(NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]))
            try bytes.write(to: URL(filePath: path))
        }
    }
}
