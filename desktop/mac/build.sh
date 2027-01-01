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

# 2. launcher, page shim, icon, Info.plist
cp "$HERE/launcher.js"   "$APP/Contents/MacOS/MultiportGames"
chmod +x                 "$APP/Contents/MacOS/MultiportGames"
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

# 3. sanity checks (fail the build instead of shipping a broken app)
SITE="$APP/Contents/Resources/site"
for f in index.html welcome.html css/style.css css/home.css js/icons.js js/i18n.js games/snake.html thumbs/snake.jpg; do
  [ -s "$SITE/$f" ] || { echo "missing $f inside the app"; exit 1; }
done
GAMES=$(ls "$SITE/games" | wc -l | tr -d ' ')
[ "$GAMES" -gt 4000 ] || { echo "only $GAMES games bundled"; exit 1; }
echo "bundled $GAMES games, $(du -sh "$SITE" | cut -f1) of files"

# 4. the disk image: the app plus a shortcut to Applications
ln -s /Applications "$OUT/stage/Applications"
hdiutil create -volname "Multiport Games" -srcfolder "$OUT/stage" -ov -format UDZO -fs HFS+ "$OUT/MultiportGames-Mac.dmg"
ls -lh "$OUT/MultiportGames-Mac.dmg"
