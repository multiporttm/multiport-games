#!/bin/bash
# Builds "Multiport Games.app" with the WHOLE site inside it, then packs it into MultiportGames-Mac.dmg.
# Run on a Mac (it uses hdiutil):   bash desktop/mac/build.sh [output-folder]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="${1:-$ROOT/build}"
APP="$OUT/stage/Multiport Games.app"

rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/site"

# 1. the website, exactly as deployed (minus server code, build files and the app downloads themselves)
rsync -a \
  --exclude '.git' --exclude '.github' --exclude 'desktop' --exclude 'downloads' --exclude 'functions' \
  --exclude 'workers' --exclude 'migrations' --exclude 'build' --exclude 'cdn' --exclude '*.sql' \
  --exclude '.DS_Store' \
  "$ROOT/" "$APP/Contents/Resources/site/"

# Smaller thumbnails inside the app. The web view keeps every picture it shows decoded in memory (512 px = about 1 MB each) and
# the cards only show them at about 210 px, so 384 px looks the same and uses roughly half the memory.
find "$APP/Contents/Resources/site/thumbs" -name '*.jpg' -print0 | xargs -0 -n 300 sips -Z 384 -s format jpeg -s formatOptions 82 >/dev/null \
  || echo "WARNING: could not shrink the thumbnails"

# 2. launcher, page shim, icon, Info.plist
# The app itself is a compiled program (not a script), so macOS names it "Multiport Games" everywhere.
# Built twice (Apple silicon + Intel) and joined into one universal binary.
swiftc -O -swift-version 5 -target arm64-apple-macos11.0  -framework Cocoa -framework WebKit "$HERE/main.swift" -o "$OUT/MultiportGames-arm64"
swiftc -O -swift-version 5 -target x86_64-apple-macos11.0 -framework Cocoa -framework WebKit "$HERE/main.swift" -o "$OUT/MultiportGames-x86_64"
lipo -create "$OUT/MultiportGames-arm64" "$OUT/MultiportGames-x86_64" -output "$APP/Contents/MacOS/MultiportGames"
rm -f "$OUT/MultiportGames-arm64" "$OUT/MultiportGames-x86_64"
chmod +x "$APP/Contents/MacOS/MultiportGames"
lipo -info "$APP/Contents/MacOS/MultiportGames"
cp "$HERE/app-shim.js"   "$APP/Contents/Resources/app-shim.js"
cp "$HERE/AppIcon.icns"  "$APP/Contents/Resources/AppIcon.icns"
VERSION="${APP_VERSION:-$(date +%Y.%m.%d)}"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key><string>Multiport Games</string>
    <key>CFBundleDisplayName</key><string>Multiport Games</string>
    <key>CFBundleIdentifier</key><string>com.local.multiportgames</string>
    <key>CFBundleVersion</key><string>${VERSION}</string>
    <key>CFBundleShortVersionString</key><string>${VERSION}</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleExecutable</key><string>MultiportGames</string>
    <key>CFBundleIconFile</key><string>AppIcon</string>
    <key>LSMinimumSystemVersion</key><string>11.0</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><false/></dict>
</dict>
</plist>
PLIST

# Which build this is. "Update App" in the app's menu compares this commit with the one in the latest release.
COMMIT="${APP_COMMIT:-${GITHUB_SHA:-$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)}}"
printf '{"commit":"%s","built":"%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$APP/Contents/Resources/build-info.json"

# 3. sanity checks (fail the build instead of shipping a broken app)
SITE="$APP/Contents/Resources/site"
for f in index.html welcome.html css/style.css css/home.css js/icons.js js/i18n.js games/snake.html thumbs/snake.jpg; do
  [ -s "$SITE/$f" ] || { echo "missing $f inside the app"; exit 1; }
done
GAMES=$(ls "$SITE/games" | wc -l | tr -d ' ')
[ "$GAMES" -gt 4000 ] || { echo "only $GAMES games bundled"; exit 1; }
echo "bundled $GAMES games, $(du -sh "$SITE" | cut -f1) of files"

# Ad-hoc signature (no Apple developer account): Apple silicon Macs refuse to start unsigned programs.
codesign --force --deep --sign - "$APP"
codesign --verify --deep "$APP" && echo "app signature ok"

# 4. the disk image: the app, a shortcut to Applications, the install guide, and a picture with instructions behind them
STAGE="$OUT/stage"
ln -s /Applications "$STAGE/Applications"
mkdir -p "$STAGE/.background"
cp "$HERE/dmg-background.png" "$STAGE/.background/background.png"
cp "$ROOT/install-mac.html" "$STAGE/How to install.html"

VOL="Multiport Games"
hdiutil create -volname "$VOL" -srcfolder "$STAGE" -ov -format UDRW -fs HFS+ "$OUT/rw.dmg" >/dev/null
hdiutil detach "/Volumes/$VOL" -force >/dev/null 2>&1 || true
DEV=$(hdiutil attach "$OUT/rw.dmg" -readwrite -noverify -noautoopen | grep -E '^/dev/' | sed 1q | awk '{print $1}')
sleep 3

# Window layout (icon positions, size, background) is set through Finder. It is best effort: if Finder does not answer in
# 120 seconds the disk image is still built, just without the arranged window.
cat > "$OUT/layout.applescript" <<'AS'
tell application "Finder"
  tell disk "Multiport Games"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, 860, 630}
    set opts to the icon view options of container window
    set arrangement of opts to not arranged
    set icon size of opts to 96
    set text size of opts to 13
    set background picture of opts to file ".background:background.png"
    set position of item "Multiport Games.app" of container window to {170, 150}
    set position of item "Applications" of container window to {490, 150}
    set position of item "How to install.html" of container window to {330, 350}
    update without registering applications
    delay 3
    close
  end tell
end tell
AS
osascript "$OUT/layout.applescript" & OSA=$!
( sleep 120; kill "$OSA" 2>/dev/null ) & WATCH=$!
if wait "$OSA"; then echo "window layout applied"; else echo "WARNING: window layout was not applied (Finder did not answer)"; fi
kill "$WATCH" 2>/dev/null || true
sync; sleep 2
for i in 1 2 3 4 5; do hdiutil detach "$DEV" >/dev/null 2>&1 && break || { sleep 3; [ $i = 5 ] && hdiutil detach "$DEV" -force; }; done
hdiutil convert "$OUT/rw.dmg" -format UDZO -imagekey zlib-level=9 -ov -o "$OUT/MultiportGames-Mac.dmg" >/dev/null
rm -f "$OUT/rw.dmg"
ls -lh "$OUT/MultiportGames-Mac.dmg"
