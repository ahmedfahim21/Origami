#!/bin/bash
# Builds Origami.app in apps/mac/build. ORIGAMI_URL sets the site it uses (default: the local dev server).
# Signs with "Origami Development" if scripts/make-signing-identity.sh has made it, so macOS keeps
# Origami's permissions across rebuilds. Without it the build is signed ad hoc, and macOS asks again
# for Accessibility and Screen Recording after every rebuild.
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGAMI_URL="${ORIGAMI_URL:-http://127.0.0.1:4747}"
APP="build/Origami.app"

swift build -c release
mkdir -p build/Origami.iconset
swiftc -parse-as-library Sources/OrigamiNotch/Ori.swift scripts/Icon.swift -o build/render-icon
build/render-icon build/Origami.iconset
iconutil -c icns build/Origami.iconset -o build/Origami.icns
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp build/Origami.icns "$APP/Contents/Resources/"
cp .build/release/OrigamiNotch "$APP/Contents/MacOS/Origami"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Origami</string>
  <key>CFBundleIconFile</key><string>Origami.icns</string>
  <key>CFBundleIdentifier</key><string>app.origami.notch</string>
  <key>CFBundleName</key><string>Origami</string>
  <key>CFBundleDisplayName</key><string>Origami</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>14.4</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Origami reads the tabs in your browser's front window when you ask it to make an app.</string>
  <key>NSMicrophoneUsageDescription</key><string>Origami listens while you hold Control and Option, so you can say what to make.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>OrigamiURL</key><string>${ORIGAMI_URL}</string>
</dict>
</plist>
PLIST

IDENTITY="Origami Development"
if security find-certificate -c "$IDENTITY" >/dev/null 2>&1; then
  codesign --force --sign "$IDENTITY" "$APP"
  echo "Built $APP for $ORIGAMI_URL, signed as $IDENTITY"
else
  codesign --force --sign - "$APP"
  echo "Built $APP for $ORIGAMI_URL, signed ad hoc (run scripts/make-signing-identity.sh once to keep permissions across rebuilds)"
fi
