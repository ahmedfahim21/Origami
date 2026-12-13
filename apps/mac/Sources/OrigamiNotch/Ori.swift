import SwiftUI

/// Ori, Origami's mascot, drawn the same way as the web's (packages/core/src/ui/kit/ori.tsx): a
/// square of paper with its top corner folded down and two eyes, on a 100-point grid.
///
/// Its mood says what the notch is doing. The moods are the only things in Origami that loop,
/// and under Reduce Motion they hold still.
enum Flavor: String, CaseIterable {
    case mint, strawberry, blueberry, lemon, lavender, peach

    var color: Color {
        switch self {
        case .mint: return Color(hex: 0xA8E6CF)
        case .strawberry: return Color(hex: 0xFFB5C2)
        case .blueberry: return Color(hex: 0xA7C7FF)
        case .lemon: return Color(hex: 0xFFE38A)
        case .lavender: return Color(hex: 0xCDB8FF)
        case .peach: return Color(hex: 0xFFC9A3)
        }
    }

    /// The back of the paper, showing where the corner folds: the flavour a step darker.
    var flap: Color {
        switch self {
        case .mint: return Color(hex: 0x89BAA8)
        case .strawberry: return Color(hex: 0xCD939D)
        case .blueberry: return Color(hex: 0x88A1CD)
        case .lemon: return Color(hex: 0xCDB772)
        case .lavender: return Color(hex: 0xA696CD)
        case .peach: return Color(hex: 0xCDA385)
        }
    }

    /// The same pick as the web's flavorOf, so an app keeps its colour in both places.
    static func of(_ seed: String) -> Flavor {
        var h: UInt32 = 0
        for unit in seed.utf16 { h = h &* 31 &+ UInt32(unit) }
        return allCases[Int(h % UInt32(allCases.count))]
    }
}

enum OriMood: Equatable { case still, reading, folding, done, stuck }

struct Ori: View {
    /// The notch uses the original paper colours. Individual tools carry a flavour.
    var flavor: Flavor?
    var mood: OriMood = .still
    var size: CGFloat = 16

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hopped = false

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !moving)) { context in
            let t = context.date.timeIntervalSinceReferenceDate
            Canvas { ctx, canvas in
                let s = canvas.width / 100
                ctx.scaleBy(x: s, y: s)
                // Folding: the sheet tips and squashes a little, then settles, every 1.4 s.
                if mood == .folding && !reduceMotion {
                    let p = Self.foldCurve(t.truncatingRemainder(dividingBy: 1.4) / 1.4)
                    ctx.translateBy(x: 50, y: 50)
                    ctx.rotate(by: .degrees(-7 * p))
                    ctx.scaleBy(x: 1 - 0.06 * p, y: 1 - 0.03 * p)
                    ctx.translateBy(x: -50, y: -50)
                }
                if flavor == nil {
                    ctx.fill(Self.teal, with: .color(Color(hex: 0x14949A)))
                    ctx.fill(Self.saffron, with: .color(Color(hex: 0xFFB90B)))
                }
                ctx.fill(Self.sheet, with: .color(flavor?.color ?? Color(hex: 0xFFE6BB)))
                ctx.fill(Self.flap, with: .color(flavor?.flap ?? Color(hex: 0xC8380C)))
                ctx.fill(Self.crease, with: .color(flavor?.color.opacity(0.48) ?? Color(hex: 0xFF5816)))
                drawEyes(&ctx, t: t)
            }
        }
        .frame(width: size, height: size)
        .offset(y: hopped && !reduceMotion ? -size * 0.09 : 0)
        .task(id: mood == .done && !reduceMotion) {
            guard mood == .done, !reduceMotion else {
                hopped = false
                return
            }
            withAnimation(.easeOut(duration: 0.10)) { hopped = true }
            do { try await Task.sleep(for: .milliseconds(100)) }
            catch { return }
            withAnimation(.spring(duration: 0.18, bounce: 0)) { hopped = false }
        }
        .accessibilityHidden(true)
    }

    private var moving: Bool { !reduceMotion && [.reading, .folding].contains(mood) }

    private func drawEyes(_ ctx: inout GraphicsContext, t: TimeInterval) {
        let ink = Color(hex: 0x261C16)
        switch mood {
        case .done:
            for x in [36.0, 60.0] {
                var p = Path()
                p.move(to: CGPoint(x: x, y: 58))
                p.addQuadCurve(to: CGPoint(x: x + 14, y: 58), control: CGPoint(x: x + 7, y: 46))
                ctx.stroke(p, with: .color(ink), style: StrokeStyle(lineWidth: 6, lineCap: .round))
            }
        case .stuck:
            for x in [36.0, 60.0] {
                var p = Path()
                p.move(to: CGPoint(x: x, y: 56))
                p.addLine(to: CGPoint(x: x + 14, y: 56))
                ctx.stroke(p, with: .color(ink), style: StrokeStyle(lineWidth: 6, lineCap: .round))
            }
        default:
            let dx = mood == .reading && !reduceMotion ? 5 * sin(t * 2 * .pi / 1.8) : 0
            for cx in [43.0, 67.0] {
                ctx.fill(Path(ellipseIn: CGRect(x: cx - 5.5 + dx, y: 43, width: 11, height: 22)), with: .color(ink))
            }
        }
    }

    /// Rises quickly, settles slowly: the strong ease-out, out and back.
    static func foldCurve(_ x: Double) -> Double {
        let up = 0.45
        return x < up ? easeOut(x / up) : 1 - easeOut((x - up) / (1 - up))
    }
    private static func easeOut(_ x: Double) -> Double { 1 - pow(1 - x, 3) }

    // The 18-point drawing keeps Ori’s eyes animated without scaling the textured Dock artwork.
    private static func paper(_ points: [CGPoint]) -> Path {
        var path = Path()
        path.addLines(points)
        path.closeSubpath()
        return path
    }

    private static let teal = paper([.init(x: 2, y: 28), .init(x: 40, y: 13), .init(x: 25, y: 94)])
    private static let saffron = paper([.init(x: 9, y: 18), .init(x: 50, y: 7), .init(x: 25, y: 94)])
    static let sheet = paper([.init(x: 17, y: 12), .init(x: 62, y: 7), .init(x: 94, y: 40),
                              .init(x: 97, y: 87), .init(x: 23, y: 94)])
    static let flap = paper([.init(x: 37, y: 10), .init(x: 62, y: 7), .init(x: 94, y: 40), .init(x: 61, y: 35)])
    private static let crease = paper([.init(x: 62, y: 7), .init(x: 94, y: 40), .init(x: 61, y: 35)])
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

extension Ori {
    /// The menu-bar template uses transparent eyes so macOS can tint it in either appearance.
    static func menuIcon(status: String? = nil) -> NSImage {
        let image = NSImage(size: NSSize(width: 18, height: 18), flipped: true) { _ in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            ctx.saveGState()
            defer { ctx.restoreGState() }
            ctx.scaleBy(x: 0.18, y: 0.18)
            ctx.addPath(teal.cgPath)
            ctx.addPath(sheet.cgPath)
            ctx.setFillColor(NSColor.black.cgColor)
            ctx.fillPath()
            ctx.setBlendMode(.clear)
            ctx.move(to: CGPoint(x: 12, y: 8))
            ctx.addLine(to: CGPoint(x: 20, y: 95))
            ctx.setLineWidth(6)
            ctx.strokePath()
            ctx.addPath(flap.cgPath)
            ctx.setLineWidth(6)
            ctx.drawPath(using: .fillStroke)
            ctx.setBlendMode(.normal)
            ctx.setFillColor(NSColor.black.withAlphaComponent(0.55).cgColor)
            ctx.addPath(flap.cgPath)
            ctx.fillPath()
            ctx.setBlendMode(.clear)
            if let status, let badge = NSImage(systemSymbolName: status, accessibilityDescription: nil) {
                ctx.setBlendMode(.normal)
                badge.draw(in: NSRect(x: 28, y: 36, width: 54, height: 49), from: .zero,
                           operation: .destinationOut, fraction: 1, respectFlipped: true, hints: nil)
            } else {
                for x in [35, 61] {
                    ctx.fillEllipse(in: CGRect(x: x, y: 44, width: 14, height: 23))
                }
            }
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = "Origami"
        return image
    }
}
