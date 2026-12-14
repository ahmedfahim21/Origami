import Foundation
import Testing
@testable import OrigamiNotch

@MainActor struct BrowserPageTests {
    func tab(_ url: String = "https://example.org/rates?private=123#details", window: String = "1", id: String = "") -> ScreenReader.Tab {
        .init(app: "Safari", bundle: nil, url: url, title: "Member rates", active: false, browserID: "com.apple.Safari", windowID: window, tabID: id, index: 2)
    }

    @Test func exactIdentityAndPrivateRegistry() throws {
        let suite = UUID().uuidString
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let first = try #require(BrowserPage(tab: tab()))
        #expect(first.label == "Member rates · example.org")
        #expect(first.register(in: defaults) == first.label)
        for changed in [tab(window: "2"), tab(id: "3"), tab("https://example.org/rates?private=4")] {
            let other = try #require(BrowserPage(tab: changed))
            #expect(other.key != first.key)
            #expect(other.register(in: defaults) != first.label)
        }
        #expect(BrowserPage.registered(first.bundle, first.label, in: defaults) == first.key)
        #expect(first.register(in: defaults) == first.label)
        #expect(!String(describing: defaults.persistentDomain(forName: suite)).contains("private="))
        #expect(BrowserPage(tab: tab("https://person:password@example.org/")) == nil)
        #expect(BrowserPage(tab: tab("file:///private")) == nil)
    }

    @Test func selectedOnlyAndLateReadCannotRestoreRemovedSource() async throws {
        let model = NotchModel()
        var reads = 0
        model.tabReader = { _ in reads += 1; return .local(["Amber Lodge ₹4100"], "Browser") }
        model.screenRead(.init(tabs: (0..<15).map { tab(window: String($0)) }))
        #expect(model.sources.count == 15)
        #expect(reads == 0)
        model.toggle("b14")
        model.toggle("b14")
        for _ in 0..<50 where reads == 0 { await Task.yield() }
        #expect(model.included.isEmpty)
        #expect(model.sources[14].tabState == .pending)
        model.toggle("b14")
        for _ in 0..<50 where model.included.first?.needsRead == true { await Task.yield() }
        let source = try #require(model.included.first)
        #expect(source.tabState == .ready(["Amber Lodge ₹4100"], "Browser"))
        let body = source.payload
        #expect(Set(body.keys) == ["id","kind","title","app","lines"])
        #expect(body["id"] as? String == "b14")
        #expect(body["kind"] as? String == "window")
        #expect(body["app"] as? String == "Safari")
        #expect(body["lines"] as? [String] == ["Amber Lodge ₹4100"])
        #expect(!String(describing: body).contains("private="))
    }

    @Test func blockedNeverFallsBackToAnAddressAutomatically() async {
        let model = NotchModel()
        model.tabReader = { _ in .blocked("Retry") }
        model.screenRead(.init(tabs: [tab()]))
        model.toggle("b0")
        for _ in 0..<50 where model.included.first?.tabState != .blocked("Retry") { await Task.yield() }
        #expect(model.included.first?.tabState == .blocked("Retry"))
        #expect(model.included.first?.payload.isEmpty == true)
        model.usePublicPage("b0")
        #expect(model.included.first?.payload as? [String:String] == ["id":"b0", "kind":"tab", "app":"Safari", "title":"https://example.org/rates", "url":"https://example.org/rates"])
        #expect(BrowserPage.lines("   first\n\n  second  ") == ["first","second"])
        #expect(BrowserPage.lines(String(repeating: "a", count: 40000)).first?.count == ScreenReader.maxCharsPerWindow)
    }
}
