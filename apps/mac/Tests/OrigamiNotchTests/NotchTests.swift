import AppKit
import SwiftUI
import Testing
@testable import OrigamiNotch

@Suite struct SiteTests {
    @Test func hostedByDefaultWithExplicitDevelopmentOverrides() {
        let hosted = Config.site(environment: nil, bundled: nil)
        #expect(hosted.absoluteString == "https://origami.ahmedfahim.dev")
        #expect(!Config.connectionHint(for: hosted).contains("pnpm"))
        let local = "http://127.0.0.1:4747"
        let dev = Config.site(environment: "", bundled: local)
        #expect(dev.absoluteString == local)
        #expect(Config.connectionHint(for: dev).contains("pnpm dev"))
        #expect(Config.site(environment: local, bundled: hosted.absoluteString) == dev)
        #expect(Config.site(environment: hosted.absoluteString, bundled: local) == hosted)
    }
}

@Suite struct GeometryTests {
    // A 14" MacBook Pro at its default scale: 1512 × 982 points, a 32-point notch 185 points wide.
    let frame = NSRect(x: 0, y: 0, width: 1512, height: 982)
    let visible = NSRect(x: 0, y: 0, width: 1512, height: 950)

    @Test func findsTheNotchBetweenTheMenuBarAreas() {
        let g = NotchGeometry.compute(screenFrame: frame, visibleFrame: visible, topInset: 32, leftArea: NSRect(x: 0, y: 950, width: 663.5, height: 32), rightArea: NSRect(x: 848.5, y: 950, width: 663.5, height: 32))
        #expect(g.notch == NSRect(x: 663.5, y: 950, width: 185, height: 32))
        #expect(g.headerHeight == 42)
        for width in [NotchLayout.compactWidth, g.open.width] {
            let frame = g.frame(for: NSSize(width: width, height: g.headerHeight))
            let side = g.headerSideWidth(panelWidth: width)
            #expect(frame.minX + side == g.notch.minX - 8)
            #expect(frame.maxX - side == g.notch.maxX + 8)
        }
        #expect(g.open == NSRect(x: 366, y: 362, width: 780, height: 620))
    }

    @Test func usesAStripUnderTheMenuBarWithoutANotch() {
        let g = NotchGeometry.compute(screenFrame: NSRect(x: 0, y: 0, width: 2560, height: 1440), visibleFrame: NSRect(x: 0, y: 0, width: 2560, height: 1415), topInset: 0, leftArea: nil, rightArea: nil)
        #expect(g.notch == NSRect(x: 1180, y: 1415, width: 200, height: 25))
        #expect(g.headerSideWidth(panelWidth: 560) == 278)
        #expect(g.headerHeight == 42)
        #expect(g.open.maxY == 1440)
        #expect(g.open.midX == 1280)
    }

    @Test func shrinksToFitASmallScreen() {
        let g = NotchGeometry.compute(screenFrame: NSRect(x: 0, y: 0, width: 700, height: 500), visibleFrame: NSRect(x: 0, y: 0, width: 700, height: 476), topInset: 0, leftArea: nil, rightArea: nil)
        #expect(g.open.width == 660)
        #expect(g.open.height == 400)
    }
}

@Suite struct SignInTests {
    let state = "abcdefghijklmnopqrstuvwx"

    @Test func takesTheSessionWhenTheStateMatches() throws {
        let url = URL(string: "origami://session#state=\(state)&access_token=a.b.c&refresh_token=r1")!
        let tokens = try SignIn.tokens(from: url, state: state).get()
        #expect(tokens.access == "a.b.c")
        #expect(tokens.refresh == "r1")
    }

    @Test(arguments: [
        "origami://session#state=someoneelse0000000000000&access_token=a&refresh_token=r",
        "origami://other#state=abcdefghijklmnopqrstuvwx&access_token=a&refresh_token=r",
        "https://session#state=abcdefghijklmnopqrstuvwx&access_token=a&refresh_token=r",
        "origami://session#state=abcdefghijklmnopqrstuvwx&access_token=a",
        "origami://session",
    ])
    func refusesAnyOtherAnswer(raw: String) {
        if case .success = SignIn.tokens(from: URL(string: raw)!, state: state) { Issue.record("accepted \(raw)") }
    }

    @Test func makesUnguessableURLSafeStates() {
        let a = SignIn.randomState(), b = SignIn.randomState()
        #expect(a != b)
        #expect(a.count == 32)
        #expect(a.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" })
    }
}

@Suite struct ShapeTests {
    @Test func putsThePageBetweenTheHeaderAndTheChangeBox() {
        let r = NotchShape.pageFrame(in: NSRect(x: 0, y: 0, width: 780, height: 620), top: 42)
        #expect(r == NSRect(x: 0, y: NotchLayout.changeBar, width: 780, height: 620 - 42 - NotchLayout.changeBar))
    }

    @Test func neverGivesThePageANegativeHeight() {
        #expect(NotchShape.pageFrame(in: NSRect(x: 0, y: 0, width: 185, height: 32), top: 42).height == 0)
    }

    @Test func laysOutBothLayersWhenResized() {
        let host = NSView(), page = NSView()
        let shape = NotchShape(host: host, page: page)
        shape.top = 42
        shape.setFrameSize(NSSize(width: 780, height: 620))
        #expect(host.frame == NSRect(x: 0, y: 0, width: 780, height: 620))
        #expect(page.frame == NotchShape.pageFrame(in: shape.bounds, top: 42))
        shape.top = 48
        #expect(page.frame == NotchShape.pageFrame(in: shape.bounds, top: 48))
    }

    @MainActor @Test func openingAndReversingKeepsThePageAtItsFinalSize() async throws {
        _ = NSApplication.shared
        let panel = NotchPanel()
        let shape = NotchShape(host: NSView(), page: NSView())
        panel.contentView = shape
        shape.top = 42
        let full = NSRect(x: 100, y: 100, width: 780, height: 620)
        let compact = NSRect(x: 210, y: 420, width: 560, height: 300)
        let camera = NSSize(width: 185, height: 32)
        shape.transition(to: full, from: camera, style: .grow, duration: 0.1)
        #expect(shape.host.frame.size == full.size)
        #expect(!panel.hasShadow)
        #expect(panel.frame.maxY == full.maxY + 1)
        #expect(panel.frame.midX == full.midX)
        #expect(shape.page.frame.size == CGSize(width: 780, height: 498))
        #expect(shape.layer?.mask?.position == CGPoint(x: 390, y: 620))
        shape.transition(to: compact, from: full.size, style: .grow, duration: 0.1)
        #expect(shape.host.frame.size == compact.size)
        #expect(shape.host.frame.maxY == shape.bounds.maxY)
        #expect(shape.host.frame.midX == shape.bounds.midX)
        var closed = false
        shape.transition(to: compact, from: camera, style: .grow, duration: 0.05, closing: true) { closed = true }
        shape.transition(to: full, from: camera, style: .instant, duration: 0)
        try await Task.sleep(for: .milliseconds(150))
        #expect(!closed)
        #expect(shape.destination == full)
        #expect(shape.layer?.mask == nil)
        #expect(shape.host.frame.size == full.size)
    }

    @Test func hangsAPanelOfAnySizeFromTheNotch() {
        let g = NotchGeometry.compute(screenFrame: NSRect(x: 0, y: 0, width: 1512, height: 982), visibleFrame: NSRect(x: 0, y: 0, width: 1512, height: 950), topInset: 32, leftArea: NSRect(x: 0, y: 950, width: 663.5, height: 32), rightArea: NSRect(x: 848.5, y: 950, width: 663.5, height: 32))
        let f = g.frame(for: NSSize(width: 560, height: 180))
        #expect(f == NSRect(x: 476, y: 802, width: 560, height: 180))
        #expect(f.maxY == 982)
    }
}

@Suite struct ScreenAccessTests {
    @Test func grantedAccessSkipsTheSystemDialog() {
        #expect(ScreenAccess.request(check: { true }, prompt: { Issue.record("Unexpected prompt"); return false }))
    }

    @Test func requestsBeforeOpeningSettingsAndAcceptsImmediateConsent() {
        var calls = [String]()
        let granted = ScreenAccess.request(check: { calls.append("check"); return false },
                                           prompt: { calls.append("prompt"); return true })
        #expect(granted)
        #expect(calls == ["check", "prompt"])
    }

    @Test(arguments: [true, false]) func rechecksAfterTheSystemPrompt(allowed: Bool) {
        var calls = [String]()
        let granted = ScreenAccess.request(check: { calls.append("check"); return calls.count > 1 && allowed },
                                           prompt: { calls.append("prompt"); return false })
        #expect(granted == allowed)
        #expect(calls == ["check", "prompt", "check"])
    }
}

@Suite struct ReadingOrderTests {
    @Test func readsTopToBottomThenLeftToRight() {
        // Vision's boxes: y grows upward, so the top line has the largest y.
        let boxes: [(CGRect, String)] = [
            (CGRect(x: 0.6, y: 0.80, width: 0.2, height: 0.05), "₹89,990"),
            (CGRect(x: 0.1, y: 0.50, width: 0.3, height: 0.05), "Aero 14"),
            (CGRect(x: 0.1, y: 0.81, width: 0.3, height: 0.05), "Zen 13"),
            (CGRect(x: 0.6, y: 0.49, width: 0.2, height: 0.05), "₹1,04,990"),
        ]
        #expect(RegionPicker.readingOrder(boxes) == ["Zen 13 | ₹89,990", "Aero 14 | ₹1,04,990"])
    }

    @Test func shrinksBigPicturesForSending() throws {
        let ctx = try #require(CGContext(data: nil, width: 3000, height: 1000, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        let image = try #require(ctx.makeImage())
        let png = RegionPicker.png(of: image, maxSide: 1568)
        let back = try #require(NSBitmapImageRep(data: png))
        #expect(back.pixelsWide == 1568)
        #expect(back.pixelsHigh == 523)
    }
}

@MainActor @Suite struct ModelTests {
    @Test func progressKeepsThePageTitleAndAvoidsRepeatingTheBrowser() {
        func label(_ kind: NotchModel.Source.Kind) -> String {
            NotchModel.Source(id: "t1", app: "Safari", kind: kind, icon: nil, included: true).progressTitle
        }
        #expect(label(.tab(url: "https://example.org", title: "Course guide")) == "Course guide")
        #expect(label(.tab(url: "https://example.org", title: "")) == "https://example.org")
        #expect(label(.window(title: "Shortlist", lines: [])) == "Safari · Shortlist")
        #expect(label(.window(title: "", lines: [])) == "Safari")
    }

    func context(selection: Bool = false, frontRead: Bool = true) -> ScreenReader.Context {
        var ctx = ScreenReader.Context()
        if frontRead { ctx.windows.append(.init(app: "Preview", bundle: nil, title: "specs.pdf", lines: ["Zen 13", "18 h"], front: true)) }
        ctx.windows.append(.init(app: "Notes", bundle: nil, title: "Shortlist", lines: ["Zen or Aero"], front: false))
        ctx.tabs = [
            .init(app: "Brave Browser", bundle: nil, url: "https://shop.test/aero", title: "Aero 14", active: true),
            .init(app: "Brave Browser", bundle: nil, url: "https://shop.test/forge", title: "Forge 16", active: false),
        ]
        if selection { ctx.selection = .init(app: "Preview", bundle: nil, text: "Battery 18 h") }
        return ctx
    }

    func shot(_ lines: [String] = ["Q3", "₹4.2M"]) throws -> Shot {
        let ctx = try #require(CGContext(data: nil, width: 4, height: 4, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        return Shot(app: "Numbers", image: try #require(ctx.makeImage()), png: Data([1, 2, 3]), lines: lines)
    }

    @Test func usesTheFrontWindowAndOffersTheRest() {
        let m = NotchModel()
        m.startReading()
        #expect(m.readingScreen)
        m.screenRead(context())
        #expect(!m.readingScreen)
        #expect(m.sources.map(\.id) == ["w0", "w1", "b0", "b1"])
        #expect(m.included.map(\.id) == ["w0"])
    }

    @Test func usesTheSelectionInsteadOfItsWindow() {
        let m = NotchModel()
        m.screenRead(context(selection: true))
        #expect(m.included.map(\.id) == ["sel"])
        #expect(m.sources.first?.title == "“Battery 18 h”")
    }

    @Test func usesTheOpenTabWhenTheBrowserWindowHadNoText() {
        let m = NotchModel()
        m.screenRead(context(frontRead: false))
        #expect(m.included.map(\.title) == ["Aero 14"])
    }

    @Test func aBoxReplacesTheDefaultsAndKeepsOnRereading() throws {
        let m = NotchModel()
        m.screenRead(context())
        m.add(shot: try shot())
        #expect(m.included.count == 1)
        guard case .shot = m.included[0].kind else { Issue.record("expected the box to be used"); return }
        m.screenRead(context())
        // Still the box alone: what else is on screen is offered, not used.
        #expect(m.included.count == 1)
        #expect(m.sources.count == 5)
    }

    @Test func addsRegionsOnlyAfterConfirmationAndCanUndo() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.handle(["type": "built", "appId": "saved", "title": "Laptops"])
        var sent: [(String, [String: Any])] = []
        model.callPage = { sent.append(($0, $1)) }
        model.add(shot: try shot(["Aero"]))
        model.add(shot: try shot(["Zen"]))
        model.screenRead(context())
        #expect(model.adding && model.phase == .asking)
        #expect(model.included.map(\.app) == ["Numbers", "Numbers"])
        #expect(sent.isEmpty)
        model.make()
        model.make()
        #expect(sent.count == 1)
        #expect(sent[0].0 == "window.origami.append(sources)")
        let payload = try #require(sent[0].1["sources"] as? [[String: Any]])
        #expect(payload.map { $0["lines"] as? [String] } == [["Zen"], ["Aero"]])
        model.handle(["type": "updated", "count": 2])
        #expect(model.phase == .showing && model.canUndo && !model.adding)
        #expect(model.appId == "saved" && model.feedback == "Added 2 items")
        model.undo()
        #expect(sent.last?.0 == "window.origami.undo()")
        model.handle(["type": "undone"])
        #expect(!model.canUndo && !model.changing && model.appId == "saved")
    }

    @Test func failedAdditionCanBeCancelledWithoutLosingTheOpenApp() {
        let model = NotchModel()
        model.account = .signedIn
        model.handle(["type": "built", "appId": "saved", "title": "Shortlist"])
        model.beginAdding()
        model.screenRead(context(selection: true))
        model.make()
        model.handle(["type": "failed", "message": "Nothing found"])
        #expect(model.adding && !model.changing && model.notice == "Nothing found")
        model.cancelAdding()
        #expect(model.phase == .showing && model.appId == "saved")
        #expect(model.included.isEmpty && model.notice == nil)
    }

    @Test func reopensRecentWithoutSendingCurrentSources() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.screenRead(context())
        model.handle(["type": "recent", "apps": [["id": "saved", "title": "Dinner"]]])
        var request: [String: Any] = [:]
        model.callPage = { js, body in
            #expect(js == "window.origami.resume(id)")
            request = body
        }
        model.previewInNotch(try #require(model.recent.first))
        #expect(request.keys.count == 1 && request["id"] as? String == "saved")
        #expect(model.included.isEmpty && model.phase == .working)
        model.handle(["type": "built", "appId": "saved", "title": "Dinner"])
        #expect(model.phase == .showing && model.ideaTitle == "Dinner")
        model.handle(["type": "signedOut"])
        #expect(model.recent.isEmpty && model.appId == nil)
    }

    @Test func readableRegionNeverPassesPixelsToWebKit() throws {
        let m = NotchModel()
        let lines = [String(repeating: "A", count: 60)]
        m.add(shot: try shot(lines))
        let payload = try #require(m.included.first?.payload)
        #expect(Set(payload.keys) == ["id", "kind", "app", "title", "lines"])
        #expect(payload["id"] as? String == m.included.first?.id)
        #expect(payload["kind"] as? String == "window")
        #expect(payload["app"] as? String == "Numbers")
        #expect(payload["title"] as? String == "Selection in Numbers")
        #expect(payload["lines"] as? [String] == lines)
    }

    @Test func shortSelectionStaysLocalUntilClarified() throws {
        let m = NotchModel()
        m.account = .signedIn
        m.screenRead(context(selection: true))
        var sent: [[String: Any]] = []
        m.presentWorkspace = { destination in
            guard case .build(let ask) = destination else { return false }
            sent.append(ask)
            return true
        }
        m.make()
        #expect(sent.isEmpty && m.phase == .asking)
        #expect(m.question?.contains("Battery 18 h") == true)
        m.add(shot: try shot())
        #expect(m.included.count == 2)
        m.spoke("Compare runtimes")
        #expect(sent.count == 1 && m.phase == .asking)
        let ask = try #require(sent.first)
        #expect(ask["goal"] as? String == "Compare runtimes")
        #expect((ask["sources"] as? [[String: Any]])?.count == 2)
        #expect(m.question == nil && m.sources.isEmpty)
    }

    @Test func backRestoresTheRequestWithoutResending() {
        let m = NotchModel()
        m.account = .signedIn
        m.screenRead(context(selection: true))
        let ids = m.included.map(\.id)
        m.presentWorkspace = { _ in Issue.record("Unexpected submission"); return false }
        m.make()
        #expect(m.question != nil)
        m.dismissQuestion()
        #expect(m.goal.isEmpty && m.question == nil && m.phase == .asking)
        #expect(m.included.map(\.id) == ids)
    }

    @Test func collectIsLocalEvenWhenSignedOutAndIgnoresBackgroundTabs() {
        let model = NotchModel()
        model.callPage = { _, _ in Issue.record("Collect must stay local") }
        model.account = .signedOut
        model.collection = WindowCollection()
        #expect(model.collection?.loading == true)
        model.collection?.receive(context(selection: true))
        #expect(model.collection?.loading == false)
        #expect(model.collection?.selection?.text == "Battery 18 h")
        #expect(model.collection?.reviews.isEmpty == true)
        model.collection = nil
        #expect(model.phase == .asking && model.sources.isEmpty)
    }

    @Test func dateExcerptsPreserveNearbyWordsAndBoundLongLines() throws {
        var snapshot = WindowCollection()
        let prefix = "Shortest paths in weighted "
        let suffix = " " + String(repeating: "a", count: 52) + " example"
        let text = prefix + "12 Dec" + suffix
        snapshot.receive(.init(windows: [
            .init(app: "Notes", bundle: nil, title: "Study", lines: [text], front: true),
            .init(app: "Preview", bundle: nil, title: "Book", lines: ["Chapter 2 " + text + " today"], front: false),
            .init(app: "Mail", bundle: nil, title: "Exam", lines: [String(repeating: "x", count: 200) + " 12 Dec " + String(repeating: "y", count: 200)], front: false)
        ]))
        let dates = try #require(snapshot.reviews.first?.card.rows.map(\.name))
        #expect(dates == [text, "…" + text + "…", "…" + String(repeating: "x", count: 35) + " 12 Dec " + String(repeating: "y", count: 64) + "…"])
    }

    @Test func compactNotchFitsWithSeveralSources() throws {
        let model = NotchModel()
        model.account = .signedIn
        model.screenRead(context(selection: true))
        let actions = NotchActions(close: {}, closeByKey: {}, selectOnScreen: {}, addFromScreen: {}, newApp: {}, signIn: {}, reload: {}, toggleCollection: {}, refreshCollection: {})
        for snapshot in [nil, WindowCollection()] {
            model.collection = snapshot
            model.collection?.receive(context())
            let geometry = NotchGeometry(notch: NSRect(x: 0, y: 0, width: 185, height: 32), open: NSRect(origin: .zero, size: NotchGeometry.openSize), hasCameraCutout: true)
            let root = NotchRoot(model: model, geometry: geometry, actions: actions)
            let size = NSHostingView(rootView: root).fittingSize
            #expect(size.width == NotchLayout.compactWidth)
            #expect(size.height > 140 && size.height < 500)
        }
    }

    @Test func offlinePanelUsesOneHeaderRowWithOrWithoutACamera() {
        let model = NotchModel()
        model.account = .unreachable(Config.connectionHint(for: Config.origin))
        let actions = NotchActions(close: {}, closeByKey: {}, selectOnScreen: {}, addFromScreen: {}, newApp: {}, signIn: {}, reload: {}, toggleCollection: {}, refreshCollection: {})
        let sizes = [0, 185, 230].map { width in
            let geometry = NotchGeometry(
                notch: NSRect(x: 0, y: 0, width: CGFloat(width), height: width == 0 ? 25 : 32),
                open: NSRect(origin: .zero, size: NotchGeometry.openSize),
                hasCameraCutout: width > 0
            )
            let root = NotchRoot(model: model, geometry: geometry, actions: actions)
            return NSHostingView(rootView: root).fittingSize
        }
        #expect(sizes[0].width == NotchLayout.compactWidth)
        #expect(sizes[0] == sizes[1] && sizes[1] == sizes[2])
    }

    @Test func paperMarkKeepsEyesOnPaperAndOutsideTheFold() {
        for x in [43.0, 67.0] {
            for y in [43.0, 65.0] {
                let point = CGPoint(x: x, y: y)
                #expect(Ori.sheet.contains(point))
                #expect(!Ori.flap.contains(point))
            }
        }
        #expect(Ori.flap.contains(CGPoint(x: 65, y: 27)))
        #expect(!Ori.sheet.contains(CGPoint(x: 90, y: 10)))
    }

    @Test func paperMenuIconsAreDistinctAtMenuSize() throws {
        let icons = PaperIcon.menuImages
        #expect(Set(icons.keys) == [.create, .collect, .widget])
        let pixels = try icons.values.map { icon in
            #expect(icon.size == NSSize(width: 16, height: 16))
            return try #require(icon.tiffRepresentation)
        }
        #expect(Set(pixels).count == 3)
    }

    @Test func menuMarkIsAn18PointTemplate() {
        for status in [nil, "hourglass", "questionmark", "checkmark", "exclamationmark"] {
            let image = Ori.menuIcon(status: status)
            #expect(image.isTemplate)
            #expect(image.size == NSSize(width: 18, height: 18))
            #expect(image.accessibilityDescription == "Origami")
            #expect(image.tiffRepresentation != nil)
        }
    }

    @Test func loadingReservesTheSourceListHeight() {
        let model = NotchModel()
        model.account = .signedIn
        let actions = NotchActions(close: {}, closeByKey: {}, selectOnScreen: {}, addFromScreen: {}, newApp: {}, signIn: {}, reload: {}, toggleCollection: {}, refreshCollection: {})
        let geometry = NotchGeometry(notch: NSRect(x: 0, y: 0, width: 185, height: 32), open: NSRect(origin: .zero, size: NotchGeometry.openSize), hasCameraCutout: true)
        func size() -> NSSize {
            NSHostingView(rootView: NotchRoot(model: model, geometry: geometry, actions: actions)).fittingSize
        }
        model.startReading()
        let loading = size()
        model.screenRead(context())
        #expect(model.sources.count == 4)
        #expect(size() == loading)
        var smaller = context()
        smaller.tabs = []
        model.screenRead(smaller)
        let loaded = size()
        #expect(loaded.height < loading.height)
        model.startReading()
        #expect(size() == loaded)
    }

    @Test func togglesOnlyTheOneClicked() {
        let m = NotchModel()
        m.screenRead(context())
        m.toggle("b1")
        #expect(m.included.map(\.id) == ["w0", "b1"])
        m.toggle("w0")
        #expect(m.included.map(\.id) == ["b1"])
    }

    @Test func phoneOffersPreferComparisonOverGenericIdeas() {
        let model = NotchModel()
        model.account = .signedIn
        var ctx = ScreenReader.Context()
        ctx.tabs = [.init(app: "Safari", bundle: nil, url: "https://www.amazon.in/", title: "Apple iPhone 16", active: true)]
        model.screenRead(ctx)
        #expect(model.suggested.actions.map(\.label).first == "Compare phones")
        model.toggle("b0")
        #expect(model.suggested.actions.map(\.label).isEmpty)
    }

    @Test func suggestsFromSelectionAndOpensExactlyOneDesktopBuild() throws {
        let model = NotchModel()
        model.account = .signedIn
        var ctx = context()
        ctx.selection = .init(app: "Notes", bundle: nil, text: "IIT Madras, NIT Trichy and BITS Pilani")
        model.screenRead(ctx)
        #expect(model.suggested.actions.map(\.label) == ["Compare colleges", "Track deadlines"])
        model.goal = "Compare colleges"
        #expect(model.suggested.actions.map(\.label).isEmpty)
        var closes = 0
        var builds = 0
        model.openURL = { _ in Issue.record("Build opened a browser"); return false }
        model.callPage = { _,_ in Issue.record("Selection left through the notch page") }
        model.presentWorkspace = { destination in
            guard case .build(let ask) = destination else { return false }
            #expect(ask["goal"] as? String == "Compare colleges")
            #expect(destination.url.path == "/app/from-mac" && destination.url.query == nil)
            builds += 1
            return true
        }
        model.closeForWorkspace = { closes += 1 }
        model.make()
        model.make()
        #expect(builds == 1 && closes == 1 && model.phase == .asking && model.goal.isEmpty && model.included.isEmpty)
    }

    @Test func keepsSourcesWhenTheWorkspaceCannotOpen() {
        let m = NotchModel()
        m.account = .signedIn
        m.screenRead(context())
        m.goal = "Make a plan"
        let ids = m.included.map(\.id)
        m.openURL = { _ in false }
        m.closeForWorkspace = { Issue.record("The notch should stay open") }
        m.make()
        guard case .failed(let message) = m.phase else { Issue.record("Missing workspace error"); return }
        #expect(message.contains("workspace"))
        #expect(m.included.map(\.id) == ids && !ids.isEmpty)
        #expect(m.goal == "Make a plan")
    }

    @Test func sendsWhatIsUsedAndTheRequestToThePage() throws {
        let m = NotchModel()
        var sent: [[String: Any]] = []
        m.presentWorkspace = { destination in
            guard case .build(let ask) = destination else { return false }
            sent.append(ask)
            return true
        }
        m.account = .signedIn
        m.screenRead(context())
        m.toggle("b1")
        m.add(shot: try shot())
        m.toggle("w0")
        m.goal = "cheapest"
        #expect(m.canMake)
        m.make()
        #expect(m.phase == .asking)
        #expect(sent.count == 1)
        let ask = try #require(sent.first)
        #expect(Set(ask.keys) == ["goal", "question", "sources"])
        #expect(ask["goal"] as? String == "cheapest")
        let sources = try #require(ask["sources"] as? [[String: Any]])
        #expect(sources.map { $0["kind"] as? String } == ["shot", "window"])
        #expect(sources[0]["png"] as? String == Data([1, 2, 3]).base64EncodedString())
        #expect(sources[0]["lines"] as? [String] == ["Q3", "₹4.2M"])
        #expect(sources[1]["lines"] as? [String] == ["Zen 13", "18 h"])
        #expect(sources[1]["title"] as? String == "specs.pdf")
    }

    @Test func makesNothingWhenSignedOutOrWithNothingChosen() {
        let m = NotchModel()
        var calls = 0
        m.callPage = { _, _ in calls += 1 }
        m.screenRead(context())
        m.make()
        #expect(calls == 0) // still checking who's signed in
        m.account = .signedIn
        m.toggle("w0")
        #expect(!m.canMake)
        m.make()
        #expect(calls == 0)
        #expect(m.phase == .asking)
    }

    @Test func followsThePageFromWorkingToShowing() {
        let m = NotchModel()
        m.callPage = { _, _ in }
        m.handle(["type": "ready", "signedIn": true])
        #expect(m.account == .signedIn)
        m.previewInNotch(.init(id: "a1", title: "Laptops"))
        #expect(m.sources.isEmpty)
        m.handle(["type": "idea", "title": "Compare laptops"])
        m.handle(["type": "stage", "text": "Writing the app"])
        #expect(m.ideaTitle == "Compare laptops")
        #expect(m.stage == "Writing the app")
        #expect(m.phase == .working)
        m.handle(["type": "showing"])
        #expect(m.phase == .showing)
        m.handle(["type": "built", "appId": "a1", "title": "Compare laptops", "suggestions": ["Rank by price"]])
        #expect(m.appId == "a1")
        #expect(m.suggestions == ["Rank by price"])
        #expect(m.stage == nil)
    }

    @Test func aFailedChangeKeepsTheAppShowing() {
        let m = NotchModel()
        var sent: [String] = []
        m.callPage = { js, _ in sent.append(js) }
        m.handle(["type": "ready", "signedIn": true])
        m.screenRead(context())
        m.previewInNotch(.init(id: "a1", title: "T"))
        m.handle(["type": "built", "appId": "a1", "title": "T", "suggestions": []])
        m.change = "add a map"
        m.sendChange()
        #expect(sent.last == "window.origami.change(text)")
        m.handle(["type": "failed", "message": "Sarvam is down"])
        #expect(m.phase == .showing)
        #expect(m.notice == "Sarvam is down")
        m.handle(["type": "failed", "message": "x"])
        #expect(m.phase == .showing)
    }

    @Test func aFailedBuildSaysWhyAndStartOverClearsIt() {
        let m = NotchModel()
        var sent: [String] = []
        m.callPage = { js, _ in sent.append(js) }
        m.handle(["type": "ready", "signedIn": true])
        m.screenRead(context())
        m.make()
        if case .failed = m.phase {} else { Issue.record("Expected workspace failure") }
        m.startOver()
        #expect(m.phase == .asking)
        #expect(sent.last == "window.origami.reset()")
        #expect(m.included.map(\.id) == ["w0"]) // what's on screen stays
    }

    @Test func beingSignedOutStopsTheWork() {
        let m = NotchModel()
        m.callPage = { _, _ in }
        m.handle(["type": "ready", "signedIn": true])
        m.screenRead(context())
        m.make()
        m.handle(["type": "signedOut"])
        #expect(m.account == .signedOut)
        #expect(m.phase == .asking)
    }

    @Test func opensOnlyWebLinks() {
        let m = NotchModel()
        var opened: [URL] = []
        m.openURL = { opened.append($0); return true }
        m.handle(["type": "open", "url": "file:///etc/passwd"])
        m.handle(["type": "open", "url": "javascript:alert(1)"])
        m.handle(["type": "open", "url": "https://shop.test/aero#:~:text=18%20h"])
        #expect(opened == [URL(string: "https://shop.test/aero#:~:text=18%20h")!])
    }
}

@Suite struct MotionRules {
    @Test(arguments: [false, true])
    func `the shortcut never animates`(reduceMotion: Bool) {
        #expect(Motion.style(byKeyboard: true, reduceMotion: reduceMotion) == .instant)
    }

    @Test func `other ways grow out of the notch`() {
        #expect(Motion.style(byKeyboard: false, reduceMotion: false) == .grow)
    }

    @Test func `reduce motion only fades`() {
        #expect(Motion.style(byKeyboard: false, reduceMotion: true) == .fade)
    }

    @Test func `durations stay short enough for UI`() {
        for d in [Motion.openDuration, Motion.closeDuration, Motion.resizeDuration, Motion.fadeDuration] {
            #expect(d > 0 && d <= 0.3)
        }
        #expect(Motion.closeDuration < Motion.openDuration)
    }
}

@Suite struct OriTests {
    /// The web's flavorOf picks these (packages/core/src/ui/kit/ori.tsx); the notch must agree.
    @Test func picksTheSameFlavourAsTheWeb() {
        #expect(Flavor.of("Which laptop for college") == .strawberry)
        #expect(Flavor.of("Plan 3 days in Hampi") == .lemon)
        #expect(Flavor.of("app-123") == .lavender)
    }

    @Test func foldStartsAndEndsFlatAndPeaksOnce() {
        #expect(Ori.foldCurve(0) == 0)
        #expect(abs(Ori.foldCurve(1)) < 0.000_1)
        #expect(Ori.foldCurve(0.45) == 1)
        #expect(Ori.foldCurve(0.2) > 0 && Ori.foldCurve(0.2) < 1)
    }
}
