#!/bin/bash
set -euo pipefail

source_dir="$(cd "$(dirname "$0")" && pwd)"
app_dir="${1:-"$source_dir/../../work/audio-sync/Soundsystem Sala.app"}"
mkdir -p "$app_dir/Contents/MacOS" "$app_dir/Contents/Resources"
icon_dir="$(mktemp -d)"
trap 'rm -rf "$icon_dir"' EXIT
swift "$source_dir/Icon.swift" "$icon_dir/icon.png"
mkdir "$icon_dir/SoundsystemSala.iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$icon_dir/icon.png" --out "$icon_dir/SoundsystemSala.iconset/icon_${size}x${size}.png" >/dev/null
  retina="$((size * 2))"
  sips -z "$retina" "$retina" "$icon_dir/icon.png" --out "$icon_dir/SoundsystemSala.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icon_dir/SoundsystemSala.iconset" -o "$app_dir/Contents/Resources/SoundsystemSala.icns"

swiftc -O -target "$(uname -m)-apple-macosx14.0" \
  "$source_dir/Audio.swift" "$source_dir/App.swift" \
  -o "$app_dir/Contents/MacOS/AudioSync"

cat > "$app_dir/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>AudioSync</string>
  <key>CFBundleIdentifier</key><string>local.housequeue.audiosync</string>
  <key>CFBundleIconFile</key><string>SoundsystemSala</string>
  <key>CFBundleName</key><string>Soundsystem Sala</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>NSMicrophoneUsageDescription</key><string>El calibrador usa la entrada virtual BlackHole para enviar el audio de Música a dos parlantes.</string>
</dict>
</plist>
PLIST
codesign --force --sign - "$app_dir"
printf '%s\n' "$app_dir"
