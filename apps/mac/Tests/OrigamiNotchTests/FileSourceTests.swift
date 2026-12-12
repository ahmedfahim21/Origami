import AppKit
import CoreText
import Testing
@testable import OrigamiNotch

@Suite struct FileSourceTests {
    @Test func csvPreservesQuotedValuesAndTheHeadingAfterAnEmptyCell() throws {
        let raw = "\u{feff}Campus,Fee (INR),Note,Seats\r\n\"IIT, Madras\",\"1,20,000\",,80\r\nNIT,95000,\"A \"\"quoted\"\"\nline\",90"
        let source = try FileSource.parse(Data(raw.utf8), name: "offers.csv", ext: "csv")
        #expect(source.lines == ["Row 2 · Campus = IIT, Madras · Fee (INR) = 1,20,000 · Seats = 80",
                                 "Row 3 · Campus = NIT · Fee (INR) = 95000 · Note = A \"quoted\" line · Seats = 90"])
        #expect(source.table == "Campus\tFee (INR)\tNote\tSeats\nIIT, Madras\t1,20,000\t\t80\nNIT\t95000\tA \"quoted\" line\t90")
    }

    @Test func rejectAmbiguousOrTruncatedContent() {
        for csv in ["A,A\n1,2", "A,B\n1", "A,B\n\"forgot,2", "A,B\n1,\"x\"oops"] {
            #expect(throws: FileSource.Problem.self) { try FileSource.parse(Data(csv.utf8), name: "test.csv", ext: "csv") }
        }
        for text in ["", "  ", "a\u{0}b", String(repeating: "x", count: 46_100)] {
            #expect(throws: FileSource.Problem.self) { try FileSource.parse(Data(text.utf8), name: "test.md", ext: "md") }
        }
    }

    @MainActor @Test func expenseColumnOutranksDestinationAndDuplicateImportIsVisible() throws {
        let csv = "Item,Cost (INR),Paid by\nTrain tickets,1480,Aditi\nHotel,450,Rahul"
        let source = try FileSource.parse(Data(csv.utf8), name: "Jaipur.csv", ext: "csv")
        let model = NotchModel()
        model.account = .signedIn
        model.receiveFile(.success(source))
        #expect(model.suggested.actions.map(\.label) == ["Track expenses", "Split costs"])
        model.receiveFile(.success(source))
        #expect(model.included.count == 1)
        #expect(model.notice == "This file is already in Sources.")
    }

    @Test func textPDFHasRealPageNumbers() throws {
        var box = CGRect(x: 0, y: 0, width: 300, height: 200)
        let data = NSMutableData()
        let consumer = try #require(CGDataConsumer(data: data))
        let context = try #require(CGContext(consumer: consumer, mediaBox: &box, nil))
        for text in ["Graphs", "Arrays"] {
            context.beginPDFPage(nil)
            context.textPosition = CGPoint(x: 20, y: 140)
            let line = NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: 14)])
            CTLineDraw(CTLineCreateWithAttributedString(line), context)
            context.endPDFPage()
        }
        context.closePDF()
        let pdf = try FileSource.parse(data as Data, name: "Practice.pdf", ext: "pdf")
        #expect(pdf.lines == ["Page 1 · Graphs", "Page 2 · Arrays"])
        #expect(pdf.table == nil)
    }

    @MainActor @Test func reviewOnlySendsChosenTextAndCanMakeAnOfflineTable() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".tsv")
        try "Item\tCost\nChai\t₹20".write(to: url, atomically: true, encoding: .utf8)
        let source = try FileSource.read(url)
        try FileManager.default.removeItem(at: url)
        let model = NotchModel()
        model.account = .signedIn
        var context = ScreenReader.Context()
        context.selection = .init(app: "Notes", bundle: nil, text: "Unrelated private selection")
        model.screenRead(context)
        model.callPage = { _, _ in Issue.record("Import and local preview should stay on the Mac") }
        model.receiveFile(.success(source))
        #expect(model.included.count == 1 && model.reviewing)
        let selected = try #require(model.included.first)
        let expected: [String: Any] = ["id": selected.id, "app": "Imported file", "title": url.lastPathComponent,
                                       "kind": "window", "lines": ["Row 2 · Item = Chai · Cost = ₹20"]]
        #expect(NSDictionary(dictionary: selected.payload).isEqual(to: expected))
        model.beginWidget()
        let draft = try #require(model.widgetDraft)
        #expect(draft.format == .table)
        let card = try draft.card()
        #expect(card.spreadsheet == "Item\tCost\nChai\t₹20")
    }
}
