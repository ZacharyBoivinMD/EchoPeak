#!/bin/bash
# Builds "Echo Peak.app" (universal: Apple Silicon + Intel) and a zip for GitHub Releases.
# Requires only the Xcode Command Line Tools:  xcode-select --install
set -euo pipefail

cd "$(dirname "$0")"
VERSION="${1:-$(cat VERSION 2>/dev/null || echo 1.0.0)}"
APP="dist/Echo Peak.app"
MIN_MACOS="12.0"

echo "==> Building Echo Peak $VERSION"
rm -rf dist build
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build

echo "==> Compiling (arm64 + x86_64)"
clang -fobjc-arc -O2 -arch arm64 -arch x86_64 -mmacosx-version-min="$MIN_MACOS" \
  -framework Cocoa -framework WebKit mac/main.m -o "$APP/Contents/MacOS/EchoPeak"

echo "==> Icon"
clang -fobjc-arc -O2 -framework Cocoa mac/make_icon.m -o build/make_icon
build/make_icon build/EchoPeak.iconset
iconutil -c icns build/EchoPeak.iconset -o "$APP/Contents/Resources/EchoPeak.icns"

echo "==> Game files"
cp -R web "$APP/Contents/Resources/web"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Echo Peak</string>
  <key>CFBundleDisplayName</key><string>Echo Peak</string>
  <key>CFBundleIdentifier</key><string>org.echopeak.game</string>
  <key>CFBundleExecutable</key><string>EchoPeak</string>
  <key>CFBundleIconFile</key><string>EchoPeak</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>$MIN_MACOS</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Educational game. Not medical advice.</string>
</dict>
</plist>
PLIST

echo "==> Ad-hoc signing"
codesign --force --deep --sign - "$APP"

echo "==> Zipping"
ditto -c -k --sequesterRsrc --keepParent "$APP" "dist/EchoPeak-mac-$VERSION.zip"

echo "Done:"
echo "  $APP"
echo "  dist/EchoPeak-mac-$VERSION.zip   <- upload this to a GitHub Release"
