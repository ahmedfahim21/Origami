import SwiftUI

/// Render the same folded-paper mark as the menu item at each native Finder resolution.
private struct AppIcon: View {
    var body: some View {
        let tile = RoundedRectangle(cornerRadius: 187, style: .continuous)
        ZStack {
            tile.fill(LinearGradient(colors: [Color(hex: 0x64C9FF), Color(hex: 0x2276ED), Color(hex: 0x3343BF)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .overlay(tile.strokeBorder(.white.opacity(0.34), lineWidth: 4))
                .frame(width: 824, height: 824)
                .shadow(color: .black.opacity(0.22), radius: 19, y: 14)
            Canvas { ctx, _ in
                ctx.scaleBy(x: 6.5, y: 6.5)
                ctx.fill(Ori.sheet, with: .linearGradient(Gradient(colors: [.white, Color(hex: 0xE2EFFF)]),
                                                         startPoint: CGPoint(x: 50, y: 23), endPoint: CGPoint(x: 65, y: 99)))
                ctx.drawLayer { flap in
                    flap.addFilter(.shadow(color: Color(hex: 0x16387C).opacity(0.28), radius: 10, x: -7, y: 9))
                    flap.fill(Ori.flap, with: .linearGradient(Gradient(colors: [Color(hex: 0x79ADFF), Color(hex: 0xC7E3FF)]),
                                                             startPoint: CGPoint(x: 78, y: 18), endPoint: CGPoint(x: 67, y: 34)))
                }
                for x in [32, 56] {
                    ctx.fill(Path(ellipseIn: CGRect(x: x, y: 47, width: 12, height: 17)), with: .color(Color(hex: 0x122253)))
                }
            }
            .frame(width: 650, height: 650)
            .shadow(color: Color(hex: 0x0B2666).opacity(0.38), radius: 22, y: 22)
        }.frame(width: 1024, height: 1024)
    }
}

@main
struct IconExport {
    @MainActor static func main() throws {
        let directory = URL(fileURLWithPath: CommandLine.arguments[1])
        let renderer = ImageRenderer(content: AppIcon())
        for size in [16, 32, 128, 256, 512] {
            for scale in [1, 2] {
                renderer.scale = CGFloat(size * scale) / 1024
                guard let image = renderer.cgImage,
                      let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
                else { throw CocoaError(.fileWriteUnknown) }
                let suffix = scale == 2 ? "@2x" : ""
                try png.write(to: directory.appendingPathComponent("icon_\(size)x\(size)\(suffix).png"))
            }
        }
    }
}
