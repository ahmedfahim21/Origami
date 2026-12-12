#!/bin/bash
# Builds Origami.app in apps/mac/build. ORIGAMI_URL sets the site it uses (default: the local dev server).
# Signed ad hoc for development: macOS asks again for Accessibility after each rebuild.
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGAMI_URL="${ORIGAMI_URL:-http://127.0.0.1:4747}"
APP="build/Origami.app"

swift build -c release
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp .build/release/OrigamiNotch "$APP/Contents/MacOS/Origami"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Origami</string>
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
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>OrigamiURL</key><string>${ORIGAMI_URL}</string>
</dict>
</plist>
PLIST

codesign --force --sign - "$APP"
echo "Built $APP for $ORIGAMI_URL"
