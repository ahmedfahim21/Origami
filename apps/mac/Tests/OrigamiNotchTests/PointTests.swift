import Foundation
import Testing
@testable import OrigamiNotch

@Suite struct PointTests {
    @MainActor @Test func closingPointListCannotReviveOrReplaceADraft() {
        let model = NotchModel()
        model.point = WindowSearch(collected: ["Buy tickets"])
        let draft = WidgetDraft(text: "Buy tickets", title: "Weekend")
        model.widgetDraft = draft
        let editor = model.editorBinding(for: draft)
        editor.title.wrappedValue = "Jaipur"
        #expect(model.widgetDraft?.title == "Jaipur")
        #expect(editor.text.wrappedValue == "Buy tickets")
        model.widgetDraft = nil
        #expect(editor.text.wrappedValue == "Buy tickets")
        editor.text.wrappedValue = "Late edit"
        #expect(model.widgetDraft == nil && model.point?.collected == ["Buy tickets"])
        let next = WidgetDraft(text: "Pack", title: "Trip")
        model.widgetDraft = next
        editor.title.wrappedValue = "Old focus"
        #expect(model.widgetDraft == next)
    }

    @MainActor @Test func pointOffersLocalReviewsAcrossAppsWithoutATypedQuery() throws {
        let model = NotchModel()
        model.callPage = { _,_ in Issue.record("Point must stay local") }
        model.point = WindowSearch()
        model.point?.receive(.init(windows: [
            .init(app: "Mail", bundle: nil, title: "Booking", lines: [
                "Train ₹1,250", "Board on 22 Dec 2026 at 14:00", "https://example.org/train", "Unrelated sentence"
            ], front: true),
            .init(app: "Preview", bundle: nil, title: "Fares.pdf", lines: [
                "Flight INR 4,800", "https://example.org/train", "https://username@example.org/secret"
            ], front: false)
        ]))
        let point = try #require(model.point)
        #expect(point.query.isEmpty && point.matches.isEmpty && point.collected.isEmpty)
        #expect(point.reviews.map(\.id) == [.amounts, .dates, .links])
        #expect(point.reviews.map(\.action) == ["Compare 2 amounts", "Review a reminder", "Review a link"])
        let amounts = point.reviews[0]
        #expect(amounts.apps == "Mail, Preview")
        #expect(amounts.card.kind == .decide && amounts.card.live == nil)
        #expect(amounts.card.rows == [
            .init(name: "Train", details: [.init(label: "Amount", value: "₹1,250"), .init(label: "Source", value: "Mail · Booking")]),
            .init(name: "Flight", details: [.init(label: "Amount", value: "INR 4,800"), .init(label: "Source", value: "Preview · Fares.pdf")])
        ])
        let doc = try CardDocument(amounts.card, done: [])
        #expect(doc.widgetSeries.first?.points.map(\.value) == [1250, 4800])
        #expect(point.reviews[1].card.kind == .plan && point.reviews[1].card.rows.map(\.name) == ["Board on 22 Dec 2026 at 14:00"])
        #expect(point.reviews[2].card.rows == [.init(name: "example.org", details: [
            .init(label: "Link", value: "https://example.org/train"), .init(label: "Source", value: "Mail · Booking")
        ])])
        model.point?.receive(.init(windows: [.init(app: "Notes", bundle: nil, title: "Prices", lines: ["US $6", "India ₹599"], front: true)]))
        #expect(model.point?.reviews.map(\.action) == ["Review 2 amounts"])
        model.point?.receive(.init())
        #expect(model.point?.reviews.isEmpty == true && model.sources.isEmpty)
    }

    @Test func localFiltersAndCollection() {
        var search = WindowSearch(loading: false, windows: [
            .init(app: "Mail", bundle: nil, title: "Tickets", lines: [
                "Train ₹1,200.50, seat INR 450", "Train ₹1,200.50, seat INR 450",
                "Hotel Rs. 2,000 on 12 Dec 2026 at 15:30", "See https://example.in/trip."
            ], front: true)
        ])
        search.filter = .amounts
        #expect(search.matches.map(\.hit) == ["₹1,200.50", "INR 450", "Rs. 2,000"])
        search.toggle(search.matches[0].line)
        search.query = "hotel"
        #expect(search.matches.map(\.hit) == ["Rs. 2,000"])
        search.filter = .dates
        #expect(search.matches.map(\.hit) == ["12 Dec 2026", "15:30"])
        search.toggle(search.matches[0].line)
        #expect(search.collected == ["Train ₹1,200.50, seat INR 450", "Hotel Rs. 2,000 on 12 Dec 2026 at 15:30"])
        search.toggle(search.matches[1].line)
        #expect(search.collected == ["Train ₹1,200.50, seat INR 450"])
        search.query = ""
        search.filter = .links
        #expect(search.matches.map(\.hit) == ["https://example.in/trip"])
    }

    @Test func matchesTheRightLineAndBoundsResultsPerWindow() throws {
        let note = "First ₹500\nSecond ₹500"
        let range = try #require(TextMatch.anchored(in: note, needles: ["₹500"], anchor: "Second ₹500"))
        #expect(String(note[..<range.lowerBound]) == "First ₹500\nSecond ")
        let search = WindowSearch(query: "task", windows: ["Notes","Mail"].map {
            .init(app: $0, bundle: nil, title: "Plan", lines: (0..<20).map { "Task \($0)" }, front: false)
        })
        #expect(search.matches.map(\.id) == Array(0..<12))
        #expect(search.matches[6].window.app == "Mail")
    }

    @MainActor @Test func explicitSelectionWinsOverAnUnrelatedTitle() {
        let sources: [NotchModel.Source] = [
            .init(id: "1", app: "Mail", kind: .window(title: "Sprint agenda", lines: []), icon: nil, included: true),
            .init(id: "2", app: "Music", kind: .selection(text: "playlist for rehearsal"), icon: nil, included: true),
            .init(id: "3", app: "Notes", kind: .window(title: "Songs", lines: []), icon: nil, included: false)
        ]
        let result = Suggestions.match(sources, excluding: [], vague: false)
        #expect(result.actions.first?.label == "Order a setlist")
        #expect(result.related == ["3"])
        #expect(!sources[2].included)
    }
}

@MainActor struct ActionTests {
    @Test func multiplePricesStayDistinctAndTextIsEscaped() throws {
        let note = "Train ₹1,200.50, seat INR 450"
        var search = WindowSearch(loading: false, windows: [
            .init(app: "Mail", bundle: nil, title: "Trips", lines: [note, "Visit https://example.org/rail"], front: true)
        ])
        search.filter = .amounts
        #expect(search.matches.map { PointAction($0).amount } == ["₹1,200.50","INR 450"])
        search.filter = .links
        let link = try #require(search.matches.first)
        #expect(PointAction(link).link?.absoluteString == "https://example.org/rail")
        #expect(MacActions.noteBody("<A&B>\nnext") == "&lt;A&amp;B&gt;<br>next")
        let card = try DesktopCard.checklist("[x] Pack\nBook train", title: "Trip")
        let doc = try CardDocument(card, done: card.initiallyDone)
        #expect(doc.reviewedText == "Trip\n\n☑ Pack\n\n☐ Book train")
        #expect(doc.reminderTitles == ["Book train"])
    }

    @Test func continuesAnExplicitDraftWithoutSendingIt() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.callPage = { _, _ in Issue.record("Nothing should be sent on resume") }
        model.screenRead(.init(selection: .init(app: "Notes", bundle: nil, text: "Study graph theory")))
        model.rememberDraft()
        #expect(!model.hasDraft)
        model.goal = "Study"
        model.rememberDraft()
        #expect(model.hasDraft && model.sources.isEmpty && model.goal.isEmpty)
        model.continueDraft()
        #expect(!model.hasDraft && model.reviewing && model.goal == "Study")
        #expect(model.included.map(\.id) == ["sel"])
        model.rememberDraft()
        model.handle(["type": "signedOut"])
        #expect(!model.hasDraft && model.included.isEmpty)
    }
}
