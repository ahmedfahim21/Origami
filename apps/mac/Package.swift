// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OrigamiNotch",
    platforms: [.macOS("14.4")],
    targets: [
        .executableTarget(
            name: "OrigamiNotch",
            path: "Sources/OrigamiNotch",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(
            name: "OrigamiNotchTests",
            dependencies: ["OrigamiNotch"],
            path: "Tests/OrigamiNotchTests",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
    ]
)
