#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
DEST="${1:-$PWD/release}"
mkdir -p "$DEST"
DEST=$(cd "$DEST" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/encore-build.XXXXXXXX")
trap 'rm -rf -- "$TMP"' EXIT
mkdir -p "$TMP/setup"
cp setup/main_windows.go "$TMP/setup/"
cp go.mod "$TMP/"
export CGO_ENABLED=0
go test -count=1 .
GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$DEST/encore-linux-x64" .
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w -H=windowsgui -X main.desktop=yes" -o "$TMP/setup/Encore.exe" .
(cd "$TMP" && GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w -H=windowsgui" -o "$DEST/Encore-Setup-x64.exe" ./setup)
if [ "$(uname)" != Darwin ]; then exit 0; fi
APP="$TMP/image/Encore.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$TMP/Encore.iconset"
cp mac/Info.plist "$APP/Contents/"
for size in 16 32 128 256 512;do
  for scale in 1 2;do
    n=$((size*scale));suffix=""; if [ "$scale" = 2 ]; then suffix="@2x";fi
    sips -z "$n" "$n" ios/Assets.xcassets/AppIcon.appiconset/Icon.png --out "$TMP/Encore.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$TMP/Encore.iconset" -o "$APP/Contents/Resources/Encore.icns"
for a in arm64 amd64; do
  GOOS=darwin GOARCH=$a go build -trimpath -ldflags="-s -w" -o "$TMP/server-$a" .
  cpu=$a; if [ "$a" = amd64 ];then cpu=x86_64;fi
  if [ -n "${SHELL_BIN_DIR:-}" ]; then cp "$SHELL_BIN_DIR/shell-$cpu" "$TMP/shell-$a"; else
  swiftc -swift-version 5 -target "$cpu-apple-macos13.0" -module-cache-path "${SWIFT_MODULE_CACHE:-$TMP/cache}" mac/main.swift -o "$TMP/shell-$a"
  fi
done
lipo -create "$TMP/shell-arm64" "$TMP/shell-amd64" -output "$APP/Contents/MacOS/Encore"
lipo -create "$TMP/server-arm64" "$TMP/server-amd64" -output "$APP/Contents/MacOS/encore-server"
codesign --force --sign - "$APP/Contents/MacOS/encore-server"
codesign --force --sign - "$APP"
codesign --verify --strict --deep "$APP"
ln -s /Applications "$TMP/image/Applications"
hdiutil create -volname Encore -srcfolder "$TMP/image" -format UDZO "$DEST/Encore-Mac.dmg"
hdiutil verify "$DEST/Encore-Mac.dmg"
