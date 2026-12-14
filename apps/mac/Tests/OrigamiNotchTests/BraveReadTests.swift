import Foundation
import Testing
@testable import OrigamiNotch

struct BraveReadTests {
    private func tab(_ previous: String = "8") -> ScreenReader.Tab {
        .init(app: "Brave Browser", bundle: nil, url: "https://example.org/members", title: "Rates",
              active: previous == "5", browserID: BraveRead.bundle, windowID: "11", tabID: "5", index: 1, activeID: previous)
    }

    @Test func validatesIdentity() {
        #expect(BraveRead(tab("")) == nil)
        #expect(BraveRead(tab("0")) == nil)
        #expect(BraveRead(tab("8\"")) == nil)
        var wrong = tab()
        wrong.browserID = "com.apple.Safari"
        #expect(BraveRead(wrong) == nil)
    }

    @Test func restoresByIdentityEvenWhenReadFailsOrOrderChanges() throws {
        let read = try #require(BraveRead(tab()))
        for result in [BrowserPage.Read.local(["₹4200"], "Accessibility"), .blocked("unavailable")] {
            var active = 8
            var order = [5, 8, 10]
            var changes = [Int]()
            let output = read.read(automatic: false, browserActive: true, select: { from, to in
                guard from == active, order.contains(to) else { return false }
                changes.append(to)
                active = to
                return true
            }) {
                #expect(active == 5)
                order.reverse()
                return result
            }
            #expect(output == result)
            #expect(changes == [5, 8])
            #expect(active == 8)
        }
    }

    @Test func failedSelectionNeverRestoresOverTheUser() throws {
        let read = try #require(BraveRead(tab()))
        var actions = [Int]()
        let result = read.read(automatic: false, browserActive: true, select: { _, to in
            actions.append(to)
            return false
        }) {
            Issue.record("Read without selecting the verified tab")
            return .blocked("unexpected")
        }
        #expect(result == .blocked("Brave changed tabs. Select the page again."))
        #expect(actions == [5])
    }

    @Test func respectsUserSwitchAndSkipsScheduledInterruption() throws {
        let read = try #require(BraveRead(tab()))
        var active = 8
        let result = read.read(automatic: true, browserActive: false, select: { from, to in
            guard active == from else { return false }
            active = to
            return true
        }) {
            active = 19
            return .blocked("changed")
        }
        #expect(result == .blocked("changed"))
        #expect(active == 19)
        var actions = 0
        let paused = read.read(automatic: true, browserActive: true, select: { _, _ in actions += 1; return false }) {
            actions += 1
            return .blocked("unexpected")
        }
        #expect(actions == 0)
        #expect(paused == .blocked("Brave is in use. Choose Check now when you’re ready."))
        let already = try #require(BraveRead(tab("5")))
        let current = already.read(automatic: true, browserActive: true, select: { _, _ in actions += 1; return false }) {
            .local(["page"], "Accessibility")
        }
        #expect(current == .local(["page"], "Accessibility"))
        #expect(actions == 0)
    }
}
