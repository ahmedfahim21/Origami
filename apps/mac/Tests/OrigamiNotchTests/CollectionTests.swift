import Foundation
import Testing
@testable import OrigamiNotch

@Suite struct CollectionTests {
    @MainActor @Test func closingCollectionCannotReviveOrReplaceADraft() {
        let model = NotchModel()
        model.collection = WindowCollection()
        model.collection?.receive(.init(selection: .init(app: "Notes", bundle: nil, text: "Buy tickets")))
        let draft = WidgetDraft(text: "Buy tickets", title: "Weekend")
        model.widgetDraft = draft
        let editor = model.editorBinding(for: draft)
        editor.title.wrappedValue = "Jaipur"
        #expect(model.widgetDraft?.title == "Jaipur")
        #expect(editor.text.wrappedValue == "Buy tickets")
        model.widgetDraft = nil
        #expect(editor.text.wrappedValue == "Buy tickets")
        editor.text.wrappedValue = "Late edit"
        #expect(model.widgetDraft == nil && model.collection?.selection?.text == "Buy tickets")
        let next = WidgetDraft(text: "Pack", title: "Trip")
        model.widgetDraft = next
        editor.title.wrappedValue = "Old focus"
        #expect(model.widgetDraft == next)
    }

    @MainActor @Test func collectOffersLocalReviewsAcrossApps() throws {
        let model = NotchModel()
        model.callPage = { _,_ in Issue.record("Collect must stay local") }
        model.collection = WindowCollection()
        model.collection?.receive(.init(windows: [
            .init(app: "Mail", bundle: nil, title: "Booking", lines: [
                "Train ₹1,250", "Board on 22 Dec 2026 at 14:00", "https://example.org/train", "Unrelated sentence"
            ], front: true),
            .init(app: "Preview", bundle: nil, title: "Fares.pdf", lines: [
                "Flight INR 4,800", "https://example.org/train", "https://username@example.org/secret"
            ], front: false)
        ]))
        let snapshot = try #require(model.collection)
        #expect(snapshot.reviews.map(\.id) == [.amounts, .dates, .links])
        #expect(snapshot.reviews.map(\.action) == ["Compare 2 amounts", "Review a reminder", "Review a link"])
        let amounts = snapshot.reviews[0]
        #expect(amounts.apps == "Mail, Preview")
        #expect(amounts.card.kind == .decide && amounts.card.live == nil)
        #expect(amounts.card.rows == [
            .init(name: "Train", details: [.init(label: "Amount", value: "₹1,250"), .init(label: "Source", value: "Mail · Booking")]),
            .init(name: "Flight", details: [.init(label: "Amount", value: "INR 4,800"), .init(label: "Source", value: "Preview · Fares.pdf")])
        ])
        let doc = try CardDocument(amounts.card, done: [])
        #expect(doc.widgetSeries.first?.points.map(\.value) == [1250, 4800])
        #expect(snapshot.reviews[1].card.kind == .plan && snapshot.reviews[1].card.rows.map(\.name) == ["Board on 22 Dec 2026 at 14:00"])
        #expect(snapshot.reviews[2].card.rows == [.init(name: "example.org", details: [
            .init(label: "Link", value: "https://example.org/train"), .init(label: "Source", value: "Mail · Booking")
        ])])
        model.collection?.receive(.init(windows: [.init(app: "Notes", bundle: nil, title: "Prices", lines: ["US $6", "India ₹599"], front: true)]))
        #expect(model.collection?.reviews.map(\.action) == ["Review 2 amounts"])
        model.collection?.receive(.init())
        #expect(model.collection?.reviews.isEmpty == true && model.sources.isEmpty)
    }

    @Test func bareChatClocksDoNotCrowdOutEvents() throws {
        var snapshot = WindowCollection()
        snapshot.receive(.init(windows: [
            .init(app: "ChatGPT", bundle: nil, title: "Trip", lines: [
                "16:29", "16:30", "16:33", "5:03 PM", "· 11:05 ·", "09:40", "Bad 27:89",
                "Board at 16:45", "19:30 Dinner", "22 Dec 2026"
            ], front: true)
        ]))
        #expect(snapshot.reviews.map(\.id) == [.dates])
        let dates = try #require(snapshot.reviews.first)
        #expect(dates.card.rows.map(\.name) == ["Board at 16:45", "19:30 Dinner", "22 Dec 2026"])
        #expect(dates.action == "Review 3 reminders")
    }

    @Test func copyUsesOnlyReviewedValuesAndDropsDuplicateLines() {
        var snapshot = WindowCollection()
        snapshot.receive(.init(windows: [
            .init(app: "Mail", bundle: nil, title: "Tickets", lines: [
                "Train ₹1,200.50, seat INR 450", "Train ₹1,200.50, seat INR 450",
                "Hotel Rs. 2,000 on 12 Dec 2026 at 15:30", "See https://example.in/trip."
            ], front: true)
        ]))
        #expect(snapshot.reviews.map(\.copyText) == [
            "Train\t₹1,200.50\nseat\tINR 450\nHotel\tRs. 2,000",
            "Hotel Rs. 2,000 on 12 Dec 2026 at 15:30", "https://example.in/trip"
        ])
        #expect(snapshot.reviews.map(\.preview) == ["₹1,200.50 · INR 450 · Rs. 2,000", "12 Dec 2026", "example.in"])
    }

    @Test func matchesTheRightLineAndBoundsResultsPerWindow() throws {
        let note = "First ₹500\nSecond ₹500"
        let range = try #require(TextMatch.anchored(in: note, needles: ["₹500"], anchor: "Second ₹500"))
        #expect(String(note[..<range.lowerBound]) == "First ₹500\nSecond ")
        var snapshot = WindowCollection()
        snapshot.receive(.init(windows: ["Notes","Mail"].map {
            .init(app: $0, bundle: nil, title: "Plan", lines: (0..<20).map { "Task ₹\($0)" }, front: false)
        }))
        let rows = try #require(snapshot.reviews.first?.card.rows)
        #expect(rows.count == 12)
        #expect(rows.last?.details.last?.value == "Mail · Plan")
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
    @Test func textIsEscaped() throws {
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
