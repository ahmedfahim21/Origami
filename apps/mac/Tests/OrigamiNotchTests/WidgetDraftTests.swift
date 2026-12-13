import Testing
@testable import OrigamiNotch

@Suite struct WidgetDraftTests {
    @MainActor @Test func desktopWidgetOpensTheEditorDirectlyWithoutFloatingOrChangingTheCard() throws {
        let model = NotchModel()
        let card = try DesktopCard.checklist("One\\nTwo")
        var seen: [DesktopCard] = []
        model.reviewCard = { value, account in
            #expect(account)
            seen.append(value)
            return true
        }
        model.showCard = { _ in Issue.record("Unexpected floating window"); return false }
        #expect(try model.deliver(card, to: "widget"))
        #expect(try model.deliver(card, to: "review"))
        var expected = card
        expected.openWidget = true
        #expect(seen == [expected, card])
        #expect(seen.map { CardActions.initialDestination(for: $0) } == [.widget, .review])
        expected.proposedDate = .now
        #expect(CardActions.initialDestination(for: expected) == .widget)
        expected.openWidget = false
        #expect(CardActions.initialDestination(for: expected) == .calendar)
    }

    @Test func studyCardsPreserveScriptAndAnswer() throws {
        let draft = WidgetDraft(text: "ನೀರು :: water\nಇದು ಎಷ್ಟು? :: How much is this?", title: " Kannada ")
        #expect(draft.format == .study)
        #expect(try draft.card() == DesktopCard(title: "Kannada", kind: .learn, rows: [
            .init(name: "ನೀರು", details: [.init(label: "Answer", value: "water")]),
            .init(name: "ಇದು ಎಷ್ಟು?", details: [.init(label: "Answer", value: "How much is this?")])
        ]))
    }

    @Test func firstPasteDetectsFormatAndEditsRespectUserChoice() {
        var draft = WidgetDraft()
        draft.editorText = "Area|Rent\nHSR|₹35,000"
        #expect(draft.format == .table)
        draft.format = .checklist
        draft.editorText += "\nIndiranagar|₹42,000"
        #expect(draft.format == .checklist)
        var cards = WidgetDraft()
        cards.editorText = "ನೀರು :: water"
        #expect(cards.format == .study)
        var explicit = WidgetDraft()
        explicit.format = .table
        explicit.editorText = "Hello :: world"
        #expect(explicit.format == .table)
    }

    @Test func reviewCanInvalidateTheLayoutWithoutChangingTheSlotOrSync() {
        let choice = WidgetChoice(size: .large, layout: .comparison, follow: false)
        #expect(choice.validLayout(in: [.list, .comparison], fallback: .list) == .comparison)
        #expect(choice.validLayout(in: [.spotlight, .list], fallback: .spotlight) == .spotlight)
        #expect(choice.size?.slot == 3)
        #expect(!choice.follow)
    }

    @Test func pastedMarkdownTableSkipsFormattingAndKeepsBlankValues() throws {
        let draft = WidgetDraft(text: """
        | Area | Rent | Metro |
        | :--- | ---: | :---: |
        | HSR | ₹35,000 | 30 min |
        | Bellandur | | 15 min |
        """)
        #expect(draft.format == .table)
        let expected = try WidgetDraft(text: "Area\tRent\tMetro\nHSR\t₹35,000\t30 min\nBellandur\t\t15 min").card()
        #expect(try draft.card() == expected)
        #expect(try WidgetDraft(text: "Area|Rent|Metro\n---|---|---\nHSR|₹35,000|30 min\nBellandur||15 min").card() == expected)
        #expect(throws: WidgetDraft.InputError.self) { try WidgetDraft(text: "| A | B |\n| --- | --- |").card() }
        #expect(throws: WidgetDraft.InputError.invalidRow(3)) {
            try WidgetDraft(text: "| A | B |\n| --- | --- |\n| HSR |").card()
        }
    }

    @Test func spreadsheetRowsKeepColumnOrderAndMissingValues() throws {
        let draft = WidgetDraft(text: "Area\tRent\tTime\nHSR\t₹35,000\t30 min\nBellandur\t\t15 min")
        #expect(draft.format == .table)
        #expect(try draft.card() == DesktopCard(title: "Table", kind: .decide, rows: [
            .init(name: "HSR", details: [.init(label: "Rent", value: "₹35,000"), .init(label: "Time", value: "30 min")]),
            .init(name: "Bellandur", details: [.init(label: "Time", value: "15 min")])
        ]))
        #expect(throws: WidgetDraft.InputError.self) { try WidgetDraft(text: "Name|Cost\nPhone|500|10").card() }
        #expect(throws: WidgetDraft.InputError.self) { try WidgetDraft(text: "Name|Cost|Cost\nPhone|500|10").card() }
        #expect(throws: WidgetDraft.InputError.self) { try WidgetDraft(text: "First :: ").card() }
    }

    @MainActor @Test func addWithoutAnAccountNeverContactsTheWebPage() throws {
        let m = NotchModel()
        m.callPage = { _, _ in Issue.record("A direct widget cannot require a web call") }
        var added: [DesktopCard] = []
        m.addLocalWidget = { added.append($0); return true }
        m.account = .unreachable("Offline")
        m.beginWidget()
        #expect(m.widgetDraft != nil && !m.canMake && !m.canCollect)
        m.addWidget(WidgetDraft(text: "Plan :: "))
        #expect(added.isEmpty && m.widgetDraft != nil)
        m.addWidget(WidgetDraft(text: "[x] Tea\nMilk"))
        let expected = try DesktopCard.checklist("[x] Tea\nMilk")
        #expect(added == [expected])
        #expect(m.widgetDraft == nil && m.canCollect)
    }

    @MainActor @Test func readingListUsesTitlesAndKeepsDraftIfSavingFails() throws {
        let m = NotchModel()
        var ctx = ScreenReader.Context()
        ctx.windows = [.init(app: "Preview", bundle: nil, title: "Reading.pdf", lines: ["Document"], front: true)]
        ctx.tabs = [.init(app: "Safari", bundle: nil, url: "https://example.org/?token=private", title: "", active: false)]
        m.screenRead(ctx)
        m.toggle("b0")
        m.beginWidget()
        let draft = try #require(m.widgetDraft)
        #expect(draft.text == "Reading.pdf\nexample.org")
        #expect(draft.title == "Reading list")
        m.addLocalWidget = { _ in false }
        m.addWidget(draft)
        #expect(m.widgetDraft == draft)
    }

    @MainActor @Test func reminderWindowIsEligibleButOrdinaryWindowsNeedReview() throws {
        let m = NotchModel()
        var ctx = ScreenReader.Context()
        ctx.windows = [.init(app: "Reminders", bundle: nil, title: "Home", lines: ["☐ Groceries", "☑ Laundry"], front: true)]
        m.screenRead(ctx)
        #expect(try m.selectedWidget?.card().initiallyDone == [1])
        ctx.windows = [.init(app: "Notes", bundle: nil, title: "Home", lines: ["Tea", "Milk"], front: true)]
        m.screenRead(ctx)
        #expect(m.selectedWidget == nil)
        m.beginWidget()
        #expect(m.widgetDraft?.title == "Home" && m.widgetDraft?.text == "Tea\nMilk")
    }
}
