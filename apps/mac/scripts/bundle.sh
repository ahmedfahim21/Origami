#!/bin/bash
# Builds Origami.app in apps/mac/build. ORIGAMI_URL sets the site it uses (default: the hosted app).
# Signs with "Origami Development" if scripts/make-signing-identity.sh has made it, so macOS keeps
# Origami's permissions across rebuilds. Without it the build is signed ad hoc, and macOS asks again
# for Accessibility and Screen Recording after every rebuild.
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGAMI_URL="${ORIGAMI_URL:-https://origami.ahmedfahim.dev}"
ORIGAMI_VERSION="${ORIGAMI_VERSION:-0.2.1}"
# WidgetKit refreshes gallery descriptors when this internal build number changes.
ORIGAMI_BUILD="${ORIGAMI_BUILD:-5}"
if ! [[ "$ORIGAMI_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$ORIGAMI_BUILD" =~ ^[1-9][0-9]*$ ]]; then
  echo "Expected a numeric major.minor.patch and a positive build number." >&2
  exit 1
fi
export ORIGAMI_VERSION ORIGAMI_BUILD
FINAL="build/Origami.app"
APP="build/staging/Origami.app"

# Like OpenUIApple Playground, tell AppKit which SDK built the app. Swift Build
# can otherwise write the 14.4 minimum as the SDK too, enabling legacy chrome.
sdk=$(xcrun --sdk macosx --show-sdk-version)
swift build -c release -Xlinker -platform_version -Xlinker macos -Xlinker 14.4 -Xlinker "$sdk"
xcrun vtool -show-build .build/release/OrigamiNotch | awk -v expected="$sdk" '
  $1 == "sdk" { sdk = $2 }
  $1 == "minos" { minimum = $2 }
  END { if (minimum != "14.4" || sdk != expected) {
    print "Unexpected Origami deployment target or SDK:", minimum, sdk > "/dev/stderr"
    exit 1
  }}'
mkdir -p build/Origami.iconset
swiftc -parse-as-library Sources/OrigamiNotch/Ori.swift scripts/Icon.swift -o build/render-icon
build/render-icon build/Origami.iconset Resources/Ori.png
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
  <key>CFBundleShortVersionString</key><string>${ORIGAMI_VERSION}</string>
  <key>CFBundleVersion</key><string>$ORIGAMI_BUILD</string>
  <key>LSMinimumSystemVersion</key><string>14.4</string>
  <key>CFBundleURLTypes</key>
  <array><dict>
    <key>CFBundleURLName</key><string>app.origami.notch.widget</string>
    <key>CFBundleURLSchemes</key><array><string>origami-widget</string></array>
  </dict></array>
  <key>LSUIElement</key><true/>
  <key>NSServices</key>
  <array><dict>
    <key>NSMenuItem</key><dict><key>default</key><string>Make Checklist in Origami</string></dict>
    <key>NSMessage</key><string>makeChecklist</string>
    <key>NSPortName</key><string>Origami</string>
    <key>NSSendTypes</key><array><string>public.utf8-plain-text</string><string>NSStringPboardType</string></array>
  </dict></array>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Origami reads browser tabs when requested, checks titles when suggestions are enabled, and creates a note when you choose Create note.</string>
  <key>NSRemindersFullAccessUsageDescription</key><string>Origami adds the titles you confirm to your default Reminders list.</string>
  <key>NSMicrophoneUsageDescription</key><string>Origami listens while you hold Control and Option, so you can say what to make.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>OrigamiURL</key><string></string>
</dict>
</plist>
PLIST

plutil -replace OrigamiURL -string "$ORIGAMI_URL" "$APP/Contents/Info.plist"
IDENTITY="Origami Development"
if ! security find-certificate -c "$IDENTITY" >/dev/null 2>&1; then
  if [[ -f "$FINAL/Contents/MacOS/Origami" ]] && codesign -dr- "$FINAL" 2>&1 | grep -q "certificate leaf"; then
    echo "Cannot find $IDENTITY. Keeping your signed build to preserve its permissions." >&2
    exit 1
  fi
  echo "Using ad hoc signing. Run scripts/make-signing-identity.sh once to keep permissions across rebuilds."
  IDENTITY="-"
fi
bash scripts/widget.sh "$APP" "$IDENTITY"
codesign --force --sign "$IDENTITY" "$APP"
codesign --verify --deep --strict "$APP"
# Leave the existing app in place until the entire bundle passes verification.
rm -rf "$FINAL"
mv "$APP" "$FINAL"
echo "Built $FINAL for $ORIGAMI_URL, signed as $IDENTITY"
