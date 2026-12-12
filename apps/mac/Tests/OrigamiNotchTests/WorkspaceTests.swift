import AppKit
import Testing
@testable import OrigamiNotch

struct WorkspaceTests {
    @Test func onlyAppRoutesAtTheConfiguredOriginStayInTheWorkspace() throws {
        let id = UUID()
        let saved = WorkspaceDestination.saved(id).url
        #expect(WorkspaceDestination.appID(saved) == id)
        #expect(WorkspaceDestination.allows(saved))
        #expect(WorkspaceDestination.allows(WorkspaceDestination.library.url))
        #expect(WorkspaceDestination.allows(Config.origin.appendingPathComponent("app/settings")))
        #expect(WorkspaceDestination.allows(WorkspaceDestination.build([:]).url))
        for path in ["login", "auth/signout", "api/me", "app/apps/no", "app/apps/\(id)/edit", "s/\(id)"] {
            #expect(!WorkspaceDestination.allows(Config.origin.appendingPathComponent(path)))
        }
        for raw in ["https://outside.example/app", "file:///app", "javascript:alert(1)", "origami-widget://add/\(id)"] {
            #expect(!WorkspaceDestination.allows(try #require(URL(string: raw))))
        }
    }

    @Test func onlyOneAuthenticatedWindowCanClaimTheSelection() throws {
        let ask: [String: Any] = ["sources": [["text": "Private selection"]], "goal": "Plan", "question": ""]
        let build = WorkspaceDestination.build(ask)
        var box = WorkspaceInput(owner: "A", destination: build)
        #expect(build.url.query == nil && build.url.fragment == nil)
        #expect(throws: CocoaError.self) { try box.take(owner: "B", url: build.url) }
        #expect(throws: CocoaError.self) { try box.take(owner: "A", url: WorkspaceDestination.library.url) }
        #expect(throws: CocoaError.self) { try box.take(owner: "A", url: URL(string: "https://outside.example/app/from-mac")!) }
        #expect(box.hasSelection)
        let result = try box.take(owner: "A", url: build.url)
        #expect(!box.hasSelection)
        #expect(NSDictionary(dictionary: result).isEqual(to: ask))
        #expect(throws: CocoaError.self) { try box.take(owner: "A", url: build.url) }
        var library = WorkspaceInput(owner: "A", destination: .library)
        #expect(throws: CocoaError.self) { try library.take(owner: "A", url: build.url) }
    }

    @MainActor @Test(arguments: [true, false]) func savedAndPendingAppsOpenOnMac(pending: Bool) {
        let model = NotchModel()
        let id = UUID()
        var opened: [URL] = []
        var closes = 0
        model.presentWorkspace = { opened.append($0.url); return true }
        model.closeForWorkspace = { closes += 1 }
        model.openURL = { _ in Issue.record("Opened browser"); return false }
        model.callPage = { _, _ in Issue.record("Unexpected notch preview request") }
        let recent = NotchModel.Recent(id: id.uuidString, title: "India", pending: pending)
        model.resume(recent)
        #expect(opened.isEmpty && closes == 0)
        model.account = .signedIn
        model.resume(.init(id: "https://outside.example", title: "Bad ID"))
        #expect(opened.isEmpty && closes == 0)
        model.resume(recent)
        #expect(opened == [WorkspaceDestination.saved(id).url])
        #expect(closes == 1 && model.phase == .asking)
    }
}
