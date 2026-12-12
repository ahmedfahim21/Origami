import AppKit
import SwiftUI
import Testing
@testable import OrigamiNotch

@Suite struct DesktopCardTests {
    @MainActor @Test func onlyARequestedMacWidgetCanOpenAMatchingCard() throws {
        let model = NotchModel()
        model.account = .signedIn
        let ticket = UUID().uuidString
        #expect(NotchModel.widgetTicket(URL(string: "origami-widget://add/" + ticket)!) == ticket)
        #expect(NotchModel.widgetTicket(URL(string: "origami-widget://add/other")!) == nil)
        #expect(NotchModel.widgetTicket(URL(string: "origami://session/" + ticket)!) == nil)
        #expect(NotchModel.widgetTicket(URL(string: "origami-widget://add/" + ticket + "?title=ignore")!) == nil)
        var cards: [DesktopCard] = []
        var delivered: [Bool] = []
        model.callPage = { js, args in
            #expect(args["ticket"] as? String == ticket)
            if js.contains("widgetResult") {
                #expect(args.count == 2)
                if let result = args["added"] as? Bool { delivered.append(result) }
            }
        }
        model.showCard = { cards.append($0); return true }
        let body: [String: Any] = ["type": "widget", "ticket": ticket, "destination": "floating",
            "card": ["title": "Prep", "kind": "plan", "rows": [["name": "Study graphs", "details": []]] as [[String:Any]]] as [String:Any]]
        model.handle(body)
        #expect(cards.isEmpty)
        model.requestWidget(ticket)
        model.handle(body)
        model.handle(body)
        #expect(cards == [try DesktopCard.checklist("Study graphs", title: "Prep")])
        #expect(model.card == nil && model.phase == .asking)
        #expect(delivered == [true])
        model.showCard = { _ in false }
        model.requestWidget(ticket)
        model.handle(body)
        #expect(delivered == [true, false])
        var copies: [WidgetList] = []
        model.confirmWidgetCopy = { copies.append($0); return true }
        model.showCard = { _ in Issue.record("Gallery transfer opened a window"); return false }
        var gallery = body
        gallery["destination"] = "checklist"
        model.handle(gallery)
        #expect(copies.isEmpty)
        model.requestWidget(ticket)
        model.handle(gallery)
        model.handle(gallery)
        #expect(copies == [WidgetList(title: "Prep", items: ["Study graphs"])])
        #expect(delivered == [true, false, true])
        var reviewed: [DesktopCard] = []
        model.reviewCard = { card, fromAccount in
            #expect(fromAccount)
            reviewed.append(card)
            return true
        }
        var request = body
        request["destination"] = "review"
        model.handle(request)
        #expect(reviewed.isEmpty)
        model.requestWidget(ticket)
        model.handle(request)
        model.handle(request)
        #expect(reviewed == cards)
        #expect(copies.count == 1 && model.card == nil)
        #expect(delivered == [true, false, true, true])
        request["destination"] = "checklist"
        model.requestWidget(ticket)
        model.handle(request)
        #expect(copies.count == 2 && reviewed == cards)
        #expect(delivered == [true, false, true, true, true])
    }

    @Test @MainActor func widgetImportIsExplicitAndNumbersRowsCannotInjectFormulas() throws {
        let list = WidgetList(title: "Today", items: ["Study", "Read"])
        #expect(WidgetList.imported(list.text) == list)
        #expect(WidgetList.imported("") == nil)
        #expect(WidgetList.imported(String(repeating: "A|", count: 97)) == nil)
        let card = try WidgetDraft(text: "Item|Price\nChai|₹20\n=1+2|@a").card()
        let csv = try CardDocument(card, done: []).csv()
        #expect(String(decoding: csv, as: UTF8.self) == "\"Item\",\"Price\"\r\n\"Chai\",\"₹20\"\r\n\"'=1+2\",\"'@a\"\r\n")
    }

    @Test func selectedTextMakesAnOfflineChecklist() throws {
        let card = try DesktopCard.checklist("• Book train\r\n- [ ] Check in\n\n2. Pack\n₹1,200", title: " Travel ")
        #expect(card == DesktopCard(title: "Travel", kind: .plan, rows: ["Book train", "Check in", "Pack", "₹1,200"].map { .init(name: $0, details: []) }))
        #expect(card.summary([1]) == "Travel\n☐ Book train\n☑ Check in\n☐ Pack\n☐ ₹1,200")
        let list = card.remaining([1])
        #expect(list.text == "Travel :: Book train | Pack | ₹1,200")
        #expect(WidgetList(text: list.text) == list)
        #expect(list.visible(done: [0, 2], limit: 2) == [1, 0])
        #expect(list.visible(done: [0, 2], limit: 2, page: 1) == [2])
        #expect(list.visible(done: [0, 2], limit: 2, page: 2) == [1, 0])
        #expect(list.key != card.remaining([]).key)
        #expect(list.key == WidgetList(text: list.text).key)
    }

    @Test func preservesCheckedRowsAndCopiesOnlyRemainingTasks() throws {
        let card = try DesktopCard.checklist("- [x] Book train\n- [ ] Pack\n☑ Book hotel\n✓ Charge phone\n1. [X] Pack\n☐ Keys\n[Email] Sam\n1.2 kg", title: "Trip")
        #expect(card.rows.map(\.name) == ["Book train", "Pack", "Book hotel", "Charge phone", "Pack", "Keys", "[Email] Sam", "1.2 kg"])
        #expect(card.initiallyDone == [0, 2, 3, 4])
        #expect(card.remaining(card.initiallyDone).text == "Trip :: Pack | Keys | [Email] Sam | 1.2 kg")
        #expect(card.summary(card.initiallyDone) == "Trip\n☑ Book train\n☐ Pack\n☑ Book hotel\n☑ Charge phone\n☑ Pack\n☐ Keys\n☐ [Email] Sam\n☐ 1.2 kg")
        #expect(throws: DesktopCard.InputError.empty) { try DesktopCard.checklist("- [x]\n☐") }
    }

    @Test func handlesEmptyOversizedAndPastedLists() {
        #expect(throws: DesktopCard.InputError.empty) { try DesktopCard.checklist(" \n") }
        #expect(throws: DesktopCard.InputError.tooLong) { try DesktopCard.checklist(String(repeating: "x\n", count: 97)) }
        #expect(throws: DesktopCard.InputError.tooLong) { try DesktopCard.checklist(String(repeating: "a", count: 32_001)) }
        #expect(WidgetList(text: "tea | coffee\n milk ") == WidgetList(title: "Checklist", items: ["tea", "coffee", "milk"]))
        let escaped = WidgetList(title: "A :: B", items: ["one | two", "a\nb"])
        #expect(WidgetList(text: escaped.text) == WidgetList(title: "A ∷ B", items: ["one ｜ two", "a b"]))
    }

    @MainActor @Test func ignoresStaleCardMessagesAndClearsOnSignOut() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.handle(["type": "built", "appId": "saved", "title": "Languages"])
        let body: [String: Any] = ["title": "Languages", "kind": "learn", "rows": [
            ["name": "Hola", "details": [["label": "English", "value": "Hello"]]]
        ]]
        model.handle(["type": "card", "appId": "other", "card": body])
        #expect(model.card == nil)
        model.handle(["type": "card", "appId": "saved", "card": body])
        let card = try #require(model.card)
        #expect(card == DesktopCard(title: "Languages", kind: .learn, rows: [.init(name: "Hola", details: [.init(label: "English", value: "Hello")])]))
        #expect(card.summary([]) == "Languages\nHola · English Hello")
        #expect(model.phase == .showing && model.appId == "saved")
        model.handle(["type": "signedOut"])
        #expect(model.card == nil && model.appId == nil)
    }

    @MainActor @Test func desktopListIncludesOnlyExplicitText() throws {
        let model = NotchModel()
        model.callPage = { _, _ in Issue.record("Local checklist must stay on this Mac") }
        var context = ScreenReader.Context()
        context.selection = .init(app: "Notes", bundle: nil, text: "First\nSecond")
        context.windows = [.init(app: "Notes", bundle: nil, title: "Private", lines: ["Other"], front: true)]
        model.screenRead(context)
        #expect(try model.selectedWidget?.card().rows.map(\.name) == ["First", "Second"])
        model.toggle("w0")
        #expect(model.selectedWidget == nil)
        #expect(model.phase == .asking)
    }
}
