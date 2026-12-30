#!/bin/zsh
set -eu
cd "${0:A:h}"
app="Relay Bridge.app/Contents"
mkdir -p "$app/MacOS"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.relay.DesktopBridge</string>
<key>CFBundleExecutable</key><string>RelayBridge</string>
<key>CFBundleName</key><string>Relay Bridge</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
swiftc Desktop.swift -o "$app/MacOS/RelayBridge"
codesign --force --sign - "Relay Bridge.app"
