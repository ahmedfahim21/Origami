import AppKit
import SwiftUI
import Testing
import OpenUIAppleWidgets
import OpenUIApple
@testable import OrigamiNotch

@MainActor struct SlotLayoutTests {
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
        let (entry, visual) = try document.slotContent(.comparison, series: series, event: nil, day: .now)
        #expect(entry.title == card.title && entry.primary == .init(label: "Price", value: "2 options") && entry.secondary == nil)
        #expect(visual == .comparison(label: "Price", bars: [
            .init(name: "iPhone 16", display: "₹60,000", fraction: 1),
            .init(name: "Galaxy S25", display: "₹45,000", fraction: 0.75)]))
        let link = try #require(document.chartLink(series))
        #expect(link.chartRows?.map(\.id) == ["i","g"])
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        try SnapshotFiles.publish(entry, slot: 6, in: folder, linked: true, visual: visual)
        let saved = try #require(try SnapshotFiles.publication(6, in: folder))
        #expect(saved.entry == entry && saved.linked && saved.visual == visual)
        let raw = try String(contentsOf: SnapshotFiles.file(6, in: folder), encoding: .utf8)
        #expect(!raw.contains("Excluded") && !raw.contains(".pdf") && !raw.contains("rowId"))
        try FileManager.default.removeItem(at: folder)
        var next = try WidgetDraft(text: "Phone|Price\nNew|₹1\nGalaxy S25|₹40,000\niPhone 16|₹50,000").card()
        next.live = .init(appId: "phones", itemIds: ["new","g","i"], sources: [])
        let (updated, chart) = try link.refreshed(next)
        #expect(updated.title == entry.title && updated.primary == entry.primary && updated.secondary == nil)
        #expect(chart == .comparison(label: "Price", bars: [
            .init(name: "iPhone 16", display: "₹50,000", fraction: 1),
            .init(name: "Galaxy S25", display: "₹40,000", fraction: 0.8)]))
        next.live = card.live
        #expect(throws: CardDocument.DocumentError.self) { try link.refreshed(next) }
        #expect(throws: CardDocument.DocumentError.self) { try document.slotContent(.countdown, series: nil, event: 2, day: .now) }
    }

    @Test func progressAndListUseActualReviewState() throws {
        let card = try DesktopCard.checklist("[x] Arrays\nGraphs\nTrees\nHeaps\nMath\nDP\nLists\nSorting", title: "Interview prep")
        let doc = try CardDocument(card, done: card.initiallyDone)
        #expect(doc.slotLayouts == [.progress, .spotlight, .list, .countdown])
        let (summary, ring) = try doc.slotContent(.progress, series: nil, event: nil, day: .now)
        #expect(summary.primary.value == "1 of 8" && summary.secondary?.value == "7")
        #expect(ring == .progress(current: 1, total: 8))
        let (_, list) = try doc.slotContent(.list, series: nil, event: nil, day: .now)
        #expect(list == .list(names: ["Graphs","Trees","Heaps","Math","DP","Lists"], total: 7))
        let day = Date(timeIntervalSince1970: 1800000000)
        let (event, date) = try doc.slotContent(.countdown, series: nil, event: 1, day: day)
        #expect(event.title == "Graphs" && date == .countdown(day: day))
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
        let ring = AnswerVisual.progress(current: 9, total: 12)
        let list = AnswerVisual.list(names: ["Arrays","Maps","Graphs","Sorting","Heaps","Revision"], total: 7)
        func face(_ size: SlotSize, _ slot: Int, _ visual: AnswerVisual?, title: String) -> some View {
            let value = AnswerEntry(date: now, title: title, primary: entry.primary, secondary: entry.secondary)
            return WidgetFace(entry: value, visual: visual, slot: slot, linked: slot < 3, size: size, now: now)
                .padding(16).frame(width: size.dimensions.width, height: size.dimensions.height)
                .background(SnapshotBackground(entry: value, dense: visual != nil))
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        for size in SlotSize.allCases {
            for visual: AnswerVisual? in [nil, chart, ring, trip, list] {
                let rendered = ImageRenderer(content: face(size, 1, visual, title: entry.title))
                let image = try #require(rendered.cgImage)
                #expect(image.width == Int(size.dimensions.width) && image.height == Int(size.dimensions.height))
            }
        }
        if let path = ProcessInfo.processInfo.environment["ORIGAMI_WIDGET_PREVIEW"] {
            let sheet = HStack(spacing: 22) {
                face(.large, 1, chart, title: "Bengaluru flats")
                VStack(spacing: 22) {
                    face(.medium, 2, nil, title: "Indiranagar")
                    HStack(spacing: 22) {
                        face(.small, 3, ring, title: "Interview prep")
                        face(.small, 4, trip, title: "Jaipur trip")
                    }
                }
            }.padding(24).background(Color(red: 0.92, green: 0.91, blue: 0.89))
            let renderer = ImageRenderer(content: sheet)
            renderer.scale = 2
            let image = try #require(renderer.cgImage)
            let bytes = try #require(NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]))
            try bytes.write(to: URL(filePath: path))
        }
    }
}
