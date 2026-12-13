// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OrigamiNotch",
    platforms: [.macOS("14.4")],
    dependencies: [.package(url: "https://github.com/ahmedfahim21/OpenUIApple.git", revision: "c09be2bb93b92fc8bd0729405919a7a69cd0bfc4")],
    targets: [
        .executableTarget(
            name: "OrigamiNotch",
            dependencies: [
                .product(name: "OpenUIApple", package: "OpenUIApple"),
                .product(name: "OpenUIAppleWidgets", package: "OpenUIApple")
            ],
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
