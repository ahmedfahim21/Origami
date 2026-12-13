import Foundation
import Testing
@testable import OrigamiNotch

struct SelectionBoundsTests {
    private let display = CGRect(x: 0, y: 0, width: 1440, height: 900)

    @Test func reverseDragClampsAtDisplayEdge() {
        let rect = SelectionBounds.rect(from: CGPoint(x: 200, y: 120), to: CGPoint(x: -50, y: 40), inside: display)
        #expect(rect == CGRect(x: 0, y: 40, width: 200, height: 80))
    }

    @Test func forwardDragAndClick() {
        let start = CGPoint(x: 400, y: 740)
        #expect(SelectionBounds.rect(from: start, to: start, inside: display).isEmpty)
        #expect(SelectionBounds.rect(from: start, to: CGPoint(x: 1500, y: 980), inside: display)
            == CGRect(x: 400, y: 740, width: 1040, height: 160))
    }
}
