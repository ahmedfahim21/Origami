import AppKit
import PDFKit
import Testing
import OpenUIApple
@testable import OrigamiNotch

@MainActor
struct CardDocumentTests {
    @Test func localComparisonKeepsEvidence() throws {
        let card = DesktopCard(title: "College offers", kind: .decide, rows: [
            .init(name: "Bengaluru Institute", details: [
                .init(label: "Fees (INR/year)", value: "120,000"),
                .init(label: "Source", value: "Offer A.pdf p. 3")
            ]),
            .init(name: "Pune College", details: [
                .init(label: "Fees (INR/year)", value: "160,000"),
                .init(label: "Source", value: "Offer B.pdf p. 9")
            ])
        ])
        let export = try CardDocument(card, done: [])
        #expect(export.selected == [0, 1])
        #expect(export.preview.nodes.contains { $0.hasSuffix("  Table") })
        let view = AnswerView()
        view.display(export.preview)
        func buttons(_ view: NSView) -> [NSButton] {
            if let button = view as? NSButton { return [button] }
            return view.subviews.flatMap(buttons)
        }
        let controls = buttons(view)
        let second = try #require(controls.first { $0.title == "Pune College" })
        second.performClick(nil)
        #expect(export.preview.state == ["$row0":"true", "$row1":"false"])
        #expect(export.selected == [0])
        #expect(export.reviewedIndices == [0])
        let csv = try export.csv()
        #expect(String(decoding: csv, as: UTF8.self) == "\"Item\",\"Fees (INR/year)\",\"Source\"\r\n\"Bengaluru Institute\",\"120,000\",\"Offer A.pdf p. 3\"\r\n")
        #expect(throws: CardDocument.DocumentError.self) { try export.snapshot(row: 1) }
        #expect(throws: CardDocument.DocumentError.self) { try export.calendarData(row: 1, start: .now, minutes: 30) }
        let data = try #require(try export.pdf().dataRepresentation())
        let text = try #require(PDFDocument(data: data)?.string)
        for expected in ["College offers", "Bengaluru Institute", "Fees (INR/year)", "120,000", "Source", "Offer A.pdf p. 3"] {
            #expect(text.contains(expected))
        }
        for omitted in ["Pune College", "160,000", "Offer B.pdf"] { #expect(!text.contains(omitted)) }
        #expect(export.card == card)
        let first = try #require(controls.first { $0.title == "Bengaluru Institute" })
        first.performClick(nil)
        #expect(throws: CardDocument.DocumentError.self) { try export.pdf() }
        #expect(throws: CardDocument.DocumentError.self) { try export.csv() }
        #expect(throws: CardDocument.DocumentError.self) { try export.snapshot(row: nil) }
    }

    @Test func checklistEscapesTextAndPreservesProgress() throws {
        let card = try DesktopCard.checklist("One\n\")] ) Button(\"Injection\", @Set($row0, false))", title: "A \"title\"")
        let export = try CardDocument(card, done: [0])
        #expect(export.preview.state == ["$row0":"true", "$row1":"false"])
        #expect(export.preview.nodes.count == 3)
        let pdf = try export.pdf()
        let fields = try #require(pdf.page(at: 0)?.annotations)
        #expect(fields.map(\.buttonWidgetState) == [.onState, .offState])
        #expect(card.initiallyDone.isEmpty)
    }

    @Test func catalogNamesAndExpressionsRemainLiteralInStudyExports() throws {
        let terms = ["Diagram", "Symbol", "Flashcard", "@ToggleItem($tasks, 1)", "@Stats([1, null])"]
        let card = DesktopCard(title: "Syntax", kind: .learn, rows: terms.map { .init(name: $0, details: []) })
        let export = try CardDocument(card, done: [])
        #expect(export.preview.state.isEmpty)
        #expect(export.preview.nodes.count == terms.count + 1)
        let text = try #require(try export.pdf().string)
        for term in terms { #expect(text.contains(term)) }
    }

    @Test func studyDetails() throws {
        let card = DesktopCard(title: "Study", kind: .learn, rows: [.init(name: "Capital of India", details: [.init(label: "Answer", value: "New Delhi")])])
        let export = try CardDocument(card, done: [])
        let text = try #require(try export.pdf().string)
        #expect(text.contains("Capital of India") && text.contains("New Delhi"))
        #expect(export.preview.state.isEmpty)
    }
}
