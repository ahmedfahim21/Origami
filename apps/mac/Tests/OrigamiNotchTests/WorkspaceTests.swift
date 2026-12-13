import AppKit
import Testing
import WebKit
@testable import OrigamiNotch

struct WorkspaceTests {
    @Test func sourceHandoffStartsWorkAndTitleChangesDoNotRestartTheClock() {
        let start = Date(timeIntervalSince1970: 100)
        let later = start.addingTimeInterval(14)
        let running = WorkspaceActivity.local.updated(busy: true, now: start)
        #expect(running == .building(start))
        #expect(running.updated(busy: true, now: later) == running)
        #expect(running.updated(busy: false, now: later) == .paused)
        #expect(WorkspaceActivity.paused.updated(busy: true, now: later) == .building(later))
    }

    @MainActor @Test func reviewedSourcesMatchTheWorkspacePayload() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.callPage = { _, _ in }
        var context = ScreenReader.Context(selection: .init(app: "Notes", bundle: nil, text: "private note"))
        context.windows.append(.init(app: "Preview", bundle: nil, title: "Offers.pdf (page 3 of 8)", lines: ["Page 8 of 8", "₹30,000"], front: true))
        model.screenRead(context)
        model.toggle("w0")
        #expect(model.included.map(\.sendLabel) == ["Notes selection", "Preview · p. 3"])
        let sidebar = model.included.map(WorkspaceSource.init)
        #expect(sidebar.map(\.id) == ["sel", "w0"])
        #expect(sidebar.map(\.label) == ["Notes selection", "Preview · p. 3"])
        #expect(sidebar.map(\.app) == ["Notes", "Preview"])
        #expect(sidebar.map(\.symbol) == ["text.cursor", "macwindow"])
        model.toggle("sel")
        #expect(model.included.map(WorkspaceSource.init).map(\.id) == ["w0"])
        var payload: [String: Any]?
        model.presentWorkspace = { destination in
            if case .build(let ask) = destination { payload = ask }
            return true
        }
        model.goal = "Compare offers"
        model.make()
        let ask = try #require(payload)
        let expected: [String: Any] = ["id": "w0", "kind": "window", "app": "Preview",
            "title": "Offers.pdf (page 3 of 8)", "lines": ["Page 8 of 8", "₹30,000"]]
        #expect(NSDictionary(dictionary: ask).isEqual(to: ["goal": "Compare offers", "question": "", "sources": [expected]]))
    }

    @MainActor @Test func buildToolbarCannotMutateAnOpenLibrary() {
        let library = WorkspaceWindow.makeToolbar()
        let build = WorkspaceWindow.makeToolbar()
        #expect(library.identifier != build.identifier)
        build.insertItem(withItemIdentifier: .flexibleSpace, at: 0)
        #expect(build.items.map(\.itemIdentifier) == [.flexibleSpace])
        #expect(library.items.isEmpty)
    }

    @Test func reopeningOnlyReusesHealthyLibraryWindows() throws {
        let library = WorkspaceDestination.library.url
        #expect(WorkspaceDestination.reusableLibrary(library, failed: false, closing: false))
        #expect(!WorkspaceDestination.reusableLibrary(library, failed: true, closing: false))
        #expect(!WorkspaceDestination.reusableLibrary(library, failed: false, closing: true))
        let foreign = try #require(URL(string: "https://outside.example/app"))
        for url in [foreign, WorkspaceDestination.saved(UUID()).url, WorkspaceDestination.build([:]).url] {
            #expect(!WorkspaceDestination.reusableLibrary(url, failed: false, closing: false))
        }
    }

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

    @Test(arguments: [WorkspaceDestination.library.url, WorkspaceDestination.saved(UUID()).url,
                      WorkspaceDestination.build([:]).url])
    func nativeLoadWithoutAMainSourceIsExactAndSingleUse(target: URL) {
        var policy = WorkspaceNavigation()
        func decide(_ url: URL, _ method: String = "GET", target: Bool? = true,
                    type: WKNavigationType = .other, source: Bool = false) -> WorkspaceNavigation.Decision {
            policy.decide(url, method: method, mainSource: source, mainTarget: target, type: type)
        }
        #expect(decide(target) == .reject)
        policy.begin(target)
        #expect(decide(target, "POST") == .reject)
        #expect(decide(target, target: nil) == .reject)
        #expect(decide(target, type: .linkActivated) == .reject)
        #expect(decide(target.appending(queryItems: [.init(name: "unexpected", value: "1")])) == .reject)
        #expect(decide(Config.origin.appendingPathComponent("app/settings")) == .reject)
        #expect(decide(target, target: false) == .allow)
        #expect(policy.pending == target)
        #expect(decide(target) == .allow)
        #expect(policy.pending == nil)
        #expect(decide(target) == .reject)
        policy.begin(target)
        #expect(decide(target, source: true) == .allow)
        #expect(policy.pending == nil)
        policy.begin(target)
        policy.finish()
        #expect(decide(target) == .reject)
    }

    @Test func mainFrameRedirectsStayScoped() throws {
        let outside = try #require(URL(string: "https://elsewhere.example/app/from-mac"))
        var policy = WorkspaceNavigation()
        policy.begin(outside)
        #expect(policy.decide(outside, method: "GET", mainSource: false, mainTarget: true, type: .other) == .reject)
        #expect(policy.decide(outside, method: "GET", mainSource: true, mainTarget: true, type: .linkActivated) == .browser)
        let login = Config.origin.appendingPathComponent("login")
        #expect(policy.decide(login, method: "GET", mainSource: true, mainTarget: true, type: .other) == .signIn)
        #expect(policy.decide(login, method: "GET", mainSource: false, mainTarget: true, type: .other) == .reject)
        #expect(policy.decide(WorkspaceDestination.build([:]).url, method: "GET", mainSource: true, mainTarget: nil, type: .other) == .reject)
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
