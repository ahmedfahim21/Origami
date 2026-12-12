import SwiftUI

private struct AppIcon: View {
    let mark: NSImage
    var body: some View {
        let tile = RoundedRectangle(cornerRadius: 187, style: .continuous)
        ZStack {
            tile.fill(LinearGradient(colors: [Color(hex: 0x208F9D), Color(hex: 0x07576A), Color(hex: 0x083F54)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .overlay(tile.strokeBorder(.white.opacity(0.22), lineWidth: 3))
                .frame(width: 824, height: 824)
                .shadow(color: .black.opacity(0.22), radius: 19, y: 14)
            Image(nsImage: mark).resizable().interpolation(.high).scaledToFit()
                .frame(width: 704, height: 704)
                .offset(x: 4, y: -5)
                .shadow(color: Color(hex: 0x011D22).opacity(0.46), radius: 12, y: 18)
        }.frame(width: 1024, height: 1024)
    }
}

@main
struct IconExport {
    @MainActor static func main() throws {
        let directory = URL(fileURLWithPath: CommandLine.arguments[1])
        guard let mark = NSImage(contentsOfFile: CommandLine.arguments[2]) else { throw CocoaError(.fileReadCorruptFile) }
        let renderer = ImageRenderer(content: AppIcon(mark: mark))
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
