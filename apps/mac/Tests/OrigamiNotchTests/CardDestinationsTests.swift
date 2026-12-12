import AppKit
import AppIntents
import MapKit
import PDFKit
import Testing
import OpenUIApple
import OpenUIAppleWidgets
@testable import OrigamiNotch

@MainActor struct CardDestinationsTests {
    @Test func preservesProgressAcrossExports() throws {
        let card = try DesktopCard.checklist("[x] Arrays\n[ ] Graphs", title: "Prep / Week:1")
        let doc = try CardDocument(card, done: card.initiallyDone)
        #expect(String(decoding: try doc.csv(), as: UTF8.self) == "\"Item\",\"Completed\"\r\n\"Arrays\",\"Yes\"\r\n\"Graphs\",\"No\"\r\n")
        let answer = try doc.answerPDF()
        #expect(answer.filename == "Prep Week 1.pdf")
        #expect(answer.intentFile.filename == answer.filename)
        #expect(answer.intentFile.data == answer.data)
        let url = URL.temporaryDirectory.appending(path: UUID().uuidString + ".pdf")
        let saved = try answer.write(to: url)
        #expect(saved.url == url)
        #expect(try Data(contentsOf: url) == answer.data)
        let fields = try #require(PDFDocument(url: url)?.page(at: 0)?.annotations)
        #expect(fields.map(\.buttonWidgetState) == [.onState, .offState])
        try FileManager.default.removeItem(at: url)

        let summary = try doc.snapshot(row: nil)
        let date = Date(timeIntervalSince1970: 1000)
        let entry = try summary.entry(primary: "Completed", secondary: "Remaining", date: date)
        #expect(entry == AnswerEntry(date: date, title: card.title, primary: .init(label: "Completed", value: "1 of 2"),
                                     secondary: .init(label: "Remaining", value: "1")))
        #expect(doc.selected == [0])
        #expect(doc.card == card)
    }

    @Test func eventUsesLocalMinuteAndEscapesImportedNames() throws {
        let card = DesktopCard(title: "Internal", kind: .plan, rows: [
            .init(name: "Call, Pune; team\nATTENDEE:hello", details: [.init(label: "Source", value: "Private.pdf")])
        ])
        let doc = try CardDocument(card, done: [])
        let zone = try #require(TimeZone(identifier: "Asia/Kolkata"))
        let start = try #require(ISO8601DateFormatter().date(from: "2026-12-14T10:45:00+05:30"))
        let data = try doc.calendarData(row: 0, start: start, minutes: 40, zone: zone)
        let lines = String(decoding: data, as: UTF8.self).components(separatedBy: "\r\n")
        #expect(lines.contains("DTSTART:20261214T051500Z"))
        #expect(lines.contains("DTEND:20261214T055500Z"))
        #expect(lines.contains("SUMMARY:Call\\, Pune\\; team\\nATTENDEE:hello"))
        #expect(!lines.contains { $0.hasPrefix("ATTENDEE:") || $0.contains("Private") || $0.contains("Internal") })
        #expect(throws: CardDocument.DocumentError.self) { try doc.calendarData(row: 0, start: start, minutes: 0) }
        #expect(throws: CardDocument.DocumentError.self) { try doc.calendarData(row: 0, start: start, minutes: Int.max) }
        #expect(doc.selected.isEmpty && doc.card == card)
    }

    @Test func mapsUseOnlyUnambiguousPins() throws {
        let card = try WidgetDraft(text: "Stop|Lat|Lng\nCubbon Park|12.976|77.592\nInvalid|90.1|50\nMissing||20\nInfinite|inf|2").card()
        let doc = try CardDocument(card, done: [])
        let places = try #require(try doc.places())
        let items = try places.mapItems()
        #expect(items.map(\.name) == ["Cubbon Park"])
        let pin = try #require(items.first).placemark.coordinate
        #expect(pin.latitude == 12.976 && pin.longitude == 77.592)
        let duplicate = try WidgetDraft(text: "Stop|lat|Latitude|Longitude\nMumbai|19|19|72").card()
        #expect(try CardDocument(duplicate, done: []).places() == nil)
        let view = AnswerView()
        view.display(doc.preview)
        func find(_ v: NSView) -> NSButton? {
            if let b = v as? NSButton, b.title == "Cubbon Park" { return b }
            return v.subviews.lazy.compactMap { find($0) }.first
        }
        try #require(find(view)).performClick(nil)
        #expect(doc.reviewedIndices == [1, 2, 3])
        #expect(try doc.places() == nil)
        #expect(doc.card == card)
    }

    @Test func approvesOnlySelectedMetrics() throws {
        let file = try FileSource.parse(Data("Flat,Rent,Metro,Deposit\nIndiranagar,₹32000,6 min,₹90000".utf8), name: "private.csv", ext: "csv")
        let card = try WidgetDraft(file: file).card()
        let doc = try CardDocument(card, done: [])
        let snapshot = try doc.snapshot(row: 0)
        #expect(snapshot.labels == ["Rent", "Metro", "Deposit"])
        let date = Date(timeIntervalSinceReferenceDate: 1000)
        let entry = try snapshot.entry(primary: "Metro", secondary: "Rent", date: date)
        let data = try MetricTransfer.encode(entry)
        #expect(try MetricTransfer.decode(data) == AnswerEntry(date: date, title: "Indiranagar",
            primary: .init(label: "Metro", value: "6 min"), secondary: .init(label: "Rent", value: "₹32000")))
        let board = NSPasteboard.withUniqueName()
        defer { board.releaseGlobally() }
        board.setString("Unrelated text", forType: .string)
        let duplicate = try snapshot.entry(primary: "Rent", secondary: "Rent")
        #expect(throws: MetricTransfer.Invalid.self) { try MetricTransfer.copy(duplicate, to: board) }
        #expect(board.string(forType: .string) == "Unrelated text")
        try MetricTransfer.copy(entry, to: board)
        #expect(board.types == [.init(MetricTransfer.pasteboardType)])
        #expect(try MetricTransfer.decode(board.data(forType: .init(MetricTransfer.pasteboardType))) == entry)
        #expect(board.string(forType: .string) == nil)
        let json = String(decoding: data, as: UTF8.self)
        for privateText in ["private.csv", "Row 2", "Deposit", "90000"] { #expect(!json.contains(privateText)) }
        #expect(throws: AppleDocument.ExportError.self) { try snapshot.entry(primary: "Source", secondary: nil) }
        #expect(throws: MetricTransfer.Invalid.self) { try MetricTransfer.encode(snapshot.entry(primary: "Rent", secondary: "Rent")) }
        #expect(throws: MetricTransfer.Invalid.self) { try MetricTransfer.decode(nil) }
        #expect(throws: MetricTransfer.Invalid.self) { try MetricTransfer.decode(Data(count: 8193)) }
        #expect(throws: DecodingError.self) { try MetricTransfer.decode(Data("hello".utf8)) }
        #expect(doc.card == card)
    }
}
