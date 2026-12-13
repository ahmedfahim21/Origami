// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OrigamiNotch",
    platforms: [.macOS("14.4")],
    dependencies: [.package(url: "https://github.com/ahmedfahim21/OpenUIApple.git", revision: "e96dab0a77629a85ed85c7630b023d720b8110ce")],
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
