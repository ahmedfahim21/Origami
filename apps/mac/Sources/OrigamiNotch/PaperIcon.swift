import SwiftUI

/// Folded silhouettes for Origami actions. Facets share a 32-point grid so the
/// large forms also read at 16 points on either side of the camera.
struct PaperIcon: View {
    enum Mark: CaseIterable { case create, collect, amounts, dates, links, widget }
    let mark: Mark
    let size: CGFloat

    init(_ mark: Mark, size: CGFloat = 32) {
        self.mark = mark
        self.size = size
    }

    @MainActor static let menuImages: [Mark: NSImage] = {
        var images: [Mark: NSImage] = [:]
        for mark in [Mark.create, .collect, .widget] {
            let renderer = ImageRenderer(content: PaperIcon(mark, size: 16))
            renderer.scale = 2
            if let image = renderer.nsImage { images[mark] = image }
            else { log("Origami: couldn't draw menu icon \(mark)") }
        }
        return images
    }()

    var body: some View {
        Canvas { context, canvas in
            context.scaleBy(x: canvas.width / 32, y: canvas.height / 32)
            func fold(_ ink: UInt32, _ vertices: (CGFloat, CGFloat)...) {
                var path = Path()
                path.addLines(vertices.map { CGPoint(x: $0.0, y: $0.1) })
                path.closeSubpath()
                context.fill(path, with: .color(Color(hex: ink)))
            }
            switch mark {
            case .create:
                // Paper dart, with the narrow lower wing tucked under the nose.
                fold(0xDC4B1A, (10,15), (31,2), (12,27))
                fold(0xFFAD36, (12,27), (14,17), (20,21))
                fold(0xFFE5AE, (0,11), (31,2), (10,16))
                fold(0xFF7733, (13,18), (31,2), (24,30))
                fold(0xFFB743, (13,18), (31,2), (18,23))
            case .collect:
                // A masu box with two open flaps.
                fold(0x237980, (4,10), (16,5), (28,10), (16,16))
                fold(0xFFF0BA, (1,4), (13,1), (16,6), (4,11))
                fold(0xFFAD34, (16,6), (20,1), (31,5), (28,11))
                fold(0x4FD5C2, (4,10), (16,15), (16,31), (4,25))
                fold(0x179799, (16,15), (28,10), (28,25), (16,31))
                fold(0xADFAE2, (4,10), (16,15), (12,21), (0,16))
                fold(0x62DCC7, (16,15), (28,10), (32,16), (20,21))
            case .amounts:
                // Accordion-folded comparison chart.
                for i in 0..<3 {
                    let x = CGFloat(2 + i * 10), y = CGFloat(20 - i * 7)
                    fold(0x379C89, (x,y), (x+8,y-4), (x+8,27), (x,31))
                    fold(0x97F0CA, (x,y), (x+8,y-4), (x,31))
                    fold(0x5BD5AD, (x,y), (x+8,y-4), (x+8,y+3))
                }
            case .dates:
                fold(0xDD542B, (6,7), (26,7), (32,27), (10,27))
                fold(0xFFEDD0, (6,6), (26,6), (21,30), (1,30))
                fold(0xFF794F, (6,6), (26,6), (25,12), (5,12))
                fold(0xFFB340, (14,30), (23,22), (21,30))
                for x in [CGFloat(10), 19] {
                    fold(0xFFCE7B, (x,2), (x+3,2), (x+2,8), (x-1,8))
                }
                fold(0xB23620, (8,19), (10,17), (12,20), (18,14), (20,16), (12,24))
            case .links:
                // Two interlocked ribbons.
                fold(0x8673DF, (1,20), (12,9), (23,20), (19,24), (12,17), (5,24))
                fold(0xCEB8FF, (1,20), (12,31), (23,20), (19,16), (12,23), (5,16))
                fold(0x76B6FF, (9,12), (20,1), (31,12), (27,16), (20,9), (13,16))
                fold(0xBCEAFF, (9,12), (20,23), (31,12), (27,8), (20,15), (13,8))
                fold(0x8970D5, (9,12), (12,9), (17,14), (13,18))
            case .widget:
                fold(0x297D9A, (1,9), (24,2), (31,24), (8,31))
                fold(0xFFAF34, (3,5), (25,2), (29,26), (6,29))
                fold(0xFFE7B8, (7,4), (22,4), (30,12), (30,29), (7,29))
                fold(0xFF6325, (22,4), (30,12), (22,12))
                for y in [CGFloat(13), 20] {
                    fold(0x086D7E, (11,y), (14,y), (14,y+3), (11,y+3))
                    fold(0x9A6543, (17,y), (25,y), (25,y+2), (17,y+2))
                }
            }
        }.frame(width: size, height: size).accessibilityHidden(true)
    }
}
