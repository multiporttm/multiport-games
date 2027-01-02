# Multiport Games for Mac

`main.swift` is the whole native app (compiled by `build.sh` into a universal binary, so macOS names it "Multiport Games" in the menu bar and Dock; the earlier script launcher showed "osascript"). It opens the website that is bundled INSIDE the app
(`Contents/Resources/site`) in a window, with a normal Mac menu bar (app menu, Edit, View, Window, Help).
If the bundled files are missing it falls back to the live website.

- `app-shim.js` is injected into every page. It only acts when the site runs from local files: it turns
  `games/snake` into `games/snake.html`, makes `/` and `../` open the bundled homepage, sends `/api/...` calls and
  the sign-in buttons to the live site (they need the internet), opens outside links in the same window, and turns
  on "safe mode" (no backdrop blur, because blurred glass panels can make text and images in the top bar disappear
  in the Mac web view).
- `build.sh` (needs a Mac) copies the whole site into the app and packs `MultiportGames-Mac.dmg`.
- `.github/workflows/build-mac-app.yml` runs `build.sh` on a GitHub Mac, and publishes the DMG as the release
  `mac-app`. The disk image is far too big for the website itself (Cloudflare Pages allows 25 MB per file), so it is
  downloaded from:
  https://github.com/multiporttm/multiport-games/releases/download/mac-app/MultiportGames-Mac.dmg
  Run it from the Actions tab ("Build Mac app" > Run workflow) whenever you want a fresh copy with the latest games.

What still needs the internet in the app: leaderboards, bug reports, the AI finder's refinement step, and signing in
(the sign-in sites open in the app window; the signed-in state lives on the website, not in the bundled copy).

"Update App..." (in the app menu with Cmd+U, in the Help menu, and in the website's own menu inside the app) compares `Contents/Resources/build-info.json` (the commit the app was built from,
written by `build.sh`) with the commit named in the latest `mac-app` release notes, and opens the download if they differ.
The build workflow tests it on the Mac runner: `MPG_UPDATE_CHECK=print` runs the check without a window, `=show` opens the dialog.
