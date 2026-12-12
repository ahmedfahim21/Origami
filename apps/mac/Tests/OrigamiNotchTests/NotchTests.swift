import AppKit
import Testing
@testable import OrigamiNotch

@Suite struct GeometryTests {
    // A 14" MacBook Pro at its default scale: 1512 × 982 points, a 32-point notch 185 points wide.
    let frame = NSRect(x: 0, y: 0, width: 1512, height: 982)
    let visible = NSRect(x: 0, y: 0, width: 1512, height: 950)

    @Test func findsTheNotchBetweenTheMenuBarAreas() {
        let g = NotchGeometry.compute(screenFrame: frame, visibleFrame: visible, topInset: 32, leftArea: NSRect(x: 0, y: 950, width: 663.5, height: 32), rightArea: NSRect(x: 848.5, y: 950, width: 663.5, height: 32))
        #expect(g.notch == NSRect(x: 663.5, y: 950, width: 185, height: 32))
        #expect(g.open == NSRect(x: 366, y: 362, width: 780, height: 620))
    }

    @Test func usesAStripUnderTheMenuBarWithoutANotch() {
        let g = NotchGeometry.compute(screenFrame: NSRect(x: 0, y: 0, width: 2560, height: 1440), visibleFrame: NSRect(x: 0, y: 0, width: 2560, height: 1415), topInset: 0, leftArea: nil, rightArea: nil)
        #expect(g.notch == NSRect(x: 1180, y: 1415, width: 200, height: 25))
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
    @Test func pinsThePageToTheTopCentreWhileThePanelIsSmall() {
        // The panel starts as the notch: the page hangs below it, its top on the notch's top.
        let r = NotchShape.pinned(NSSize(width: 780, height: 620), in: NSRect(x: 0, y: 0, width: 185, height: 32))
        #expect(r == NSRect(x: -298, y: -588, width: 780, height: 620))
    }

    @Test func fillsThePanelOnceItIsOpen() {
        #expect(NotchShape.pinned(NSSize(width: 780, height: 620), in: NSRect(x: 0, y: 0, width: 780, height: 620)) == NSRect(x: 0, y: 0, width: 780, height: 620))
    }

    @Test func keepsThePagePinnedAsTheShapeResizes() {
        let shape = NotchShape(frame: .zero)
        let page = NSView()
        shape.contentSize = NSSize(width: 780, height: 620)
        shape.content = page
        shape.setFrameSize(NSSize(width: 780, height: 620))
        #expect(page.frame == NSRect(x: 0, y: 0, width: 780, height: 620))
        shape.setFrameSize(NSSize(width: 400, height: 300))
        #expect(page.frame == NSRect(x: -190, y: -320, width: 780, height: 620))
    }
}
