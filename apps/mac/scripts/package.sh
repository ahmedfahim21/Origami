#!/bin/bash
# Produce and verify a preview archive, retaining the original app's signature.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/bundle.sh
cd build
app=Origami.app
extension=Contents/PlugIns/OrigamiChecklist.appex
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
archive="Origami-$version-$(uname -m).zip"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ditto -c -k --sequesterRsrc --keepParent "$app" "$stage/$archive"
ditto -x -k "$stage/$archive" "$stage"
codesign --verify --deep --strict "$stage/$app"
for field in CFBundleVersion CFBundleShortVersionString; do
    test "$(plutil -extract "$field" raw "$stage/$app/Contents/Info.plist")" = \
         "$(plutil -extract "$field" raw "$stage/$app/$extension/Contents/Info.plist")"
done
for target in "$stage/$app" "$stage/$app/$extension"; do
    test -s "$target/Contents/Resources/Metadata.appintents/extract.actionsdata"
done
mv "$stage/$archive" .
shasum -a 256 "$archive" > "$archive.sha256"
shasum -c "$archive.sha256"
