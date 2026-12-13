#!/bin/bash
# Called from bundle.sh before the host app is signed.
set -euo pipefail
APP="$1"
IDENTITY="$2"
EXT="$APP/Contents/PlugIns/OrigamiChecklist.appex"
# Xcode supplies the XPC extension entry point and the widget's App Intents metadata.
mkdir -p "$APP/Contents/PlugIns"
# Reuse the exact WidgetKit product built by SwiftPM for the app. Keep the
# executable, renderer and parser out of the sandboxed extension.
release="$PWD/.build/release"
modules="$release"
objects=("$release/OpenUIAppleWidgets.o")
if [[ -d "$release/Modules" ]]; then
    modules="$release/Modules"
    objects=("$release"/OpenUIAppleWidgets.build/*.swift.o)
fi
test -e "${objects[0]}"
# Loading descriptors can fail even when the extension builds and signs.
swiftc -parse-as-library -D CHECK_WIDGET_GALLERY -target "$(uname -m)-apple-macosx14.4" \
    -I "$modules" "${objects[@]}" Sources/OrigamiNotch/{WidgetList,WidgetFace}.swift \
    Widget/Checklist.swift Tests/WidgetGallery.swift -o build/check-gallery
build/check-gallery
printf '%s\n' "${objects[@]}" > build/widget-objects.txt
xcodebuild -quiet -project Widget/OrigamiWidgets.xcodeproj -target OrigamiChecklist \
    -configuration Release ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO \
    SWIFT_INCLUDE_PATHS="\"$modules\"" OTHER_LDFLAGS="-Xlinker -filelist -Xlinker \"$PWD/build/widget-objects.txt\"" \
    SYMROOT="$PWD/build/widget-products" OBJROOT="$PWD/build/widget-objects" build
ditto build/widget-products/Release/OrigamiChecklist.appex "$EXT"
plutil -replace CFBundleShortVersionString -string "$ORIGAMI_VERSION" "$EXT/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$ORIGAMI_BUILD" "$EXT/Contents/Info.plist"
for intent in ChecklistConfiguration FocusConfiguration UpdateSnapshot; do
    grep -aq "$intent" "$EXT/Contents/Resources/Metadata.appintents/extract.actionsdata"
done
# A plain executable exits during gallery descriptor discovery on macOS 26.
nm "$EXT/Contents/MacOS/OrigamiChecklist" | grep ' _NSExtensionMain$' >/dev/null
for art in study work bengaluru budget campus technology travel food fitness music jaipur market cricket housing car garden wedding cinema astronomy camera; do
    sips -s format jpeg -s formatOptions 86 -Z 540 "../web/public/art/$art.webp" --out "$EXT/Contents/Resources/$art.jpg" >/dev/null
    cp "$EXT/Contents/Resources/$art.jpg" "$APP/Contents/Resources/"
done
target="$(uname -m)-apple-macosx14.4"
SDK="$(xcrun --sdk macosx --show-sdk-path)"
toolchain="$(dirname "$(dirname "$(dirname "$(xcrun -f swiftc)")")")"
version="$(xcodebuild -version | awk '/Build version/{print $3}')"
echo '["AppIntent","AppShortcutsProvider","WidgetConfigurationIntent"]' > build/intent-protocols.json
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
grep -aq ExportOrigamiPDFIntent "$APP/Contents/Resources/Metadata.appintents/extract.actionsdata"
codesign --force --sign "$IDENTITY" --entitlements Widget/Widget.entitlements "$EXT"
