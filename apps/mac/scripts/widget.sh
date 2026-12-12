#!/bin/bash
# Called from bundle.sh before the host app is signed.
set -euo pipefail
APP="$1"
IDENTITY="$2"
EXT="$APP/Contents/PlugIns/OrigamiChecklist.appex"
# Xcode supplies the XPC extension entry point and the widget's App Intents metadata.
mkdir -p "$APP/Contents/PlugIns"
xcodebuild -quiet -project Widget/OrigamiWidgets.xcodeproj -target OrigamiChecklist \
    -configuration Release ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO \
    SYMROOT="$PWD/build/widget-products" OBJROOT="$PWD/build/widget-objects" build
ditto build/widget-products/Release/OrigamiChecklist.appex "$EXT"
plutil -replace CFBundleShortVersionString -string "$ORIGAMI_VERSION" "$EXT/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$ORIGAMI_BUILD" "$EXT/Contents/Info.plist"
test -s "$EXT/Contents/Resources/Metadata.appintents/extract.actionsdata"
# A plain executable exits during gallery descriptor discovery on macOS 26.
nm "$EXT/Contents/MacOS/OrigamiChecklist" | grep ' _NSExtensionMain$' >/dev/null
for art in study work fitness; do
    sips -s format jpeg -s formatOptions 86 -Z 540 "../web/public/art/$art.webp" --out "$EXT/Contents/Resources/$art.jpg" >/dev/null
done
target="$(uname -m)-apple-macosx14.4"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
toolchain="$(dirname "$(dirname "$(dirname "$(xcrun -f swiftc)")")")"
version="$(xcodebuild -version | awk '/Build version/{print $3}')"
echo '["AppIntent","AppShortcutsProvider","WidgetConfigurationIntent"]' > build/intent-protocols.json
# The standalone metadata pass needs the same imported modules as the host.
# Swift Build puts them next to the binary, classic SwiftPM in Modules/.
modules="$PWD/.build/release"
if [[ -d "$modules/Modules" ]]; then modules="$modules/Modules"; fi
flags=(-target "$target" -sdk "$SDK" -swift-version 5 -whole-module-optimization -I "$modules"
       -Xfrontend -const-gather-protocols-file -Xfrontend build/intent-protocols.json)
# Emit the same metadata for Shortcuts that Xcode places in a target's Resources.
swiftc -typecheck -module-name OrigamiNotch "${flags[@]}" \
    -emit-const-values-path build/OrigamiNotch.swiftconstvalues Sources/OrigamiNotch/*.swift
extract_metadata() {
    local module="$1" dest="$2"
    shift 2
    printf '%s\n' "$@" > "build/$module.sources"
    echo "$PWD/build/$module.swiftconstvalues" > "build/$module.constants"
    xcrun appintentsmetadataprocessor --module-name "$module" --output "$dest/Contents/Resources" \
        --toolchain-dir "$toolchain" --sdk-root "$SDK" --xcode-version "$version" \
        --platform-family macOS --deployment-target 14.4 --target-triple "$target" \
        --source-file-list "build/$module.sources" --swift-const-vals-list "build/$module.constants"
    test -s "$dest/Contents/Resources/Metadata.appintents/extract.actionsdata"
}
extract_metadata OrigamiNotch "$APP" Sources/OrigamiNotch/*.swift
codesign --force --sign "$IDENTITY" --entitlements Widget/Widget.entitlements "$EXT"
