import Foundation
import Testing
@testable import OrigamiNotch

@Suite struct PointTests {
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
