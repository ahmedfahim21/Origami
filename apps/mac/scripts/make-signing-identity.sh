#!/bin/bash
# Makes a self-signed code signing identity, "Origami Development", in your login keychain.
# Run it once. bundle.sh then signs with it, so every build has the same identity and macOS
# keeps Origami's Accessibility and Screen Recording permissions across rebuilds.
# The key never leaves this Mac: it's made in a temporary folder, imported, and deleted.
set -euo pipefail

NAME="Origami Development"
if security find-certificate -c "$NAME" >/dev/null 2>&1; then
  echo "\"$NAME\" is already in your keychain."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASS="$(openssl rand -hex 16)"

openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=$NAME" \
  -keyout "$TMP/key.pem" -out "$TMP/cert.pem" \
  -addext "basicConstraints=critical,CA:false" \
  -addext "keyUsage=critical,digitalSignature" \
  -addext "extendedKeyUsage=critical,codeSigning" 2>/dev/null
# macOS's importer only reads the older PKCS#12 encryption.
openssl pkcs12 -export -legacy -inkey "$TMP/key.pem" -in "$TMP/cert.pem" -name "$NAME" -out "$TMP/id.p12" -passout "pass:$PASS"
security import "$TMP/id.p12" -k "$HOME/Library/Keychains/login.keychain-db" -P "$PASS" -T /usr/bin/codesign

echo "Made \"$NAME\". Run scripts/bundle.sh again, then allow Origami in System Settings one last time."
