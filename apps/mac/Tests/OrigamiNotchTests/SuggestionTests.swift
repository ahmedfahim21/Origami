import Testing
@testable import OrigamiNotch

@MainActor @Suite struct SuggestionTests {
    @Test func preservesReminderStateAndIgnoresControlLabels() throws {
        #expect(ScreenReader.reminderLine(" Mark as completed ", done: false) == nil)
        let lines = [ScreenReader.reminderLine("Book train", done: true), ScreenReader.reminderLine("Check in", done: false)]
        let list = try DesktopCard.checklist(lines.compactMap { $0 }.joined(separator: "\n"))
        #expect(list.initiallyDone == [0])
        #expect(list.remaining(list.initiallyDone).items == ["Check in"])
    }

    @Test func relatedDocumentsStayLocalUntilExplicitlySubmitted() throws {
        var ctx = ScreenReader.Context()
        ctx.selection = .init(app: "Notes", bundle: nil, text: "Coding interview topics for next week")
        ctx.windows = [
            .init(app: "Notes", bundle: nil, title: "Interview notes", lines: ["Unselected private lines"], front: true),
            .init(app: "Preview", bundle: nil, title: "Interview workbook.pdf", lines: ["Graphs"], front: false),
            .init(app: "Mail", bundle: nil, title: "Other", lines: ["Interview in an unrelated message"], front: false),
        ]
        ctx.tabs = [.init(app: "Safari", bundle: nil, url: "https://example.org", title: "LeetCode practice", active: false)]
        let m = NotchModel()
        m.account = .signedIn
        var requests: [[String: Any]] = []
        m.presentWorkspace = { destination in
            guard case .build(let ask) = destination else { return false }
            requests.append(ask)
            return true
        }
        m.screenRead(ctx)
        #expect(m.suggested.related == ["w1", "b0"])
        #expect(m.included.map(\.id) == ["sel"])
        m.choose(try #require(m.suggested.actions.first))
        #expect(m.reviewing && m.phase == .asking && requests.isEmpty)
        #expect(m.included.map(\.id) == ["sel", "w1", "b0"])
        m.toggle("b0")
        m.make()
        let request = try #require(requests.first)
        let sources = try #require(request["sources"] as? [[String: Any]])
        #expect(sources.compactMap { $0["id"] as? String } == ["sel", "w1"])
        #expect(requests.count == 1)
    }

    @Test func explicitExclusionsDoNotComeBack() {
        var ctx = ScreenReader.Context()
        ctx.windows = [
            .init(app: "Calendar", bundle: nil, title: "Design meeting", lines: [], front: true),
            .init(app: "Mail", bundle: nil, title: "Meeting follow-up", lines: [], front: false),
        ]
        let m = NotchModel()
        m.account = .signedIn
        m.screenRead(ctx)
        #expect(m.suggested.related == ["w1"])
        m.toggle("w1")
        m.toggle("w1")
        #expect(m.suggested.related.isEmpty)
        #expect(m.suggested.actions.first?.label == "Track follow-ups")
    }

    @Test(arguments: ["Calendar", "Mail", "Preview", "Notes", "Numbers", "Xcode", "Finder"])
    func nativeWindowUsesItsOwnContext(_ app: String) {
        var ctx = ScreenReader.Context()
        ctx.windows = [.init(app: app, bundle: nil, title: "Untitled", lines: ["Draft"], front: true)]
        let m = NotchModel()
        m.account = .signedIn
        m.screenRead(ctx)
        let expected = ["Finder": "Group files", "Calendar": "Plan my day", "Mail": "Track follow-ups", "Preview": "Extract key details",
                        "Notes": "Plan next steps", "Numbers": "Chart trends", "Xcode": "Triage errors"]
        #expect(m.suggested.actions.first?.label == expected[app])
    }
}

@MainActor struct AmbientTests {
    @Test func relatedTitlesRequireReviewAndNeverIncludeUnrelatedSelections() throws {
        let phone = Suggestions.Title(app: "Safari", name: "iPhone 16 on Amazon")
        let other = Suggestions.Title(app: "Safari", name: "Samsung Galaxy S25")
        let privateNote = Suggestions.Title(app: "Notes", name: "Diary")
        #expect(Suggestions.ambient([phone, phone, privateNote]) == nil)
        #expect(Suggestions.ambient([privateNote, phone, other]) == nil)
        let hint = try #require(Suggestions.ambient([phone, other, privateNote]))
        #expect(hint.action.label == "Compare phones")
        #expect(hint.titles == [phone,other])
        let m = NotchModel()
        m.account = .signedIn
        m.callPage = { _,_ in Issue.record("A suggestion submitted data") }
        m.screenRead(.init(windows: [.init(app: phone.app, bundle: nil, title: phone.name, lines: ["₹55,000"], front: true)],
                           tabs: [.init(app: other.app, bundle: nil, url: "https://example.org", title: other.name, active: false)],
                           selection: .init(app: "Notes", bundle: nil, text: "Diary")))
        m.prepare(hint)
        #expect(m.included.map(\.title) == [phone.name, other.name])
        #expect(m.reviewing && m.goal == hint.action.request)
        m.screenRead(.init())
        m.prepare(hint)
        #expect(m.included.isEmpty && !m.canMake && m.notice != nil)
    }
}
