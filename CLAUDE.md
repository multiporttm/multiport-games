# Multiport Games: notes for Claude

Static site on Cloudflare Pages (games.multiportllc.com) with Pages Functions
and a D1 database. About 5,125 hand-built HTML5 games. Development branch:
`claude/mini-games-website-Nscyd`. Never open a PR unless asked. Never
force-push or skip hooks. Stage explicit file lists, never `git add -A`.

## Layout
- `index.html`: homepage. Holds the `GAMES` array, categories, search, footer.
- `games/<id>.html`: one self-contained game per file. `thumbs/<id>.jpg`: 512x512 thumbnail.
- `sitemap.xml`: one `<url>` per game (insert before `</urlset>`, no duplicates).
- `js/`: `sound.js` (SFX), `i18n.js` (I18N.t), `leaderboard.js`, `three.min.js`
  (three.js r150 UMD, global `THREE`), `ai-finder.js` + `ai-index.json` (AI game finder).
- `functions/_middleware.js`: security headers and CSP (per-request nonce), injects analytics.
- `functions/api/*.js`: API routes (`leaderboard.js`, `ai-find.js`, bug reports, auth...). D1 binding is `env.DB`.
- `languages/`: translations. New games may stay untranslated (English fallback).

## Adding a game (checklist)
1. Pick an id that is unused AND whose concept is not already in the catalog.
   Id collisions are not enough: grep names and compare descriptions for the same core loop.
2. Write `games/<id>.html` in house style:
   - MPL 2.0 header comment, full `<head>` (title, description, canonical, OG/Twitter, VideoGame JSON-LD).
   - Include `../css/style.css?v=8`, `../js/sound.js`, `../js/i18n.js` (and `../js/three.min.js` for WebGL).
   - Skeleton: `.game-page > .game-topbar (a.back-btn + button#sfx-toggle) > .game-title`, `.game-frame`,
     `.game-instructions[data-i18n="instructions"]`.
   - All player-visible text through `I18N.t(key, fallback)`. High score key: `<id>_highscore`.
   - Only call SFX names that exist in `js/sound.js` (click, coin, point, hit, hurt, jump, land, swoosh,
     powerup, success, fail, win, lose, tick, select, error, catch, levelup).
   - Original content only: no names, characters or assets from existing franchises.
3. Create `thumbs/<id>.jpg` (512x512). Look at it: a missing-glyph "tofu" thumbnail is a real failure mode.
4. Add `{ id:'x', name:'..', tag:'..', emoji:'..', c1:'#..', c2:'#..' }` to `GAMES` in `index.html`
   (the array ends with `];` followed by `GAMES.sort(...)`), add the sitemap line.
5. Bump the 8 hardcoded game-count strings in `index.html` (sed old total -> new total).
   Also update the comma-formatted count in the homepage intro paragraph (`<strong>5,137 games</strong>`):
   it has a comma so the sed misses it, and Google quotes it in search results.
6. Validate: no duplicate ids, sitemap is valid XML with no duplicate `<loc>`, `manifest.json` parses,
   inline JS passes `node --check`, game script passes `node --check`.
7. Render it in headless Chromium (Playwright) and LOOK at screenshots. WebGL works via SwiftShader
   (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`).

## Categories
`tag` is the primary category (skill, puzzle, action, arcade, sports, casual, racing, edu, 3d).
`also:['..']` adds more. `CAT_IMPLIES` makes every `3d` game also appear in the
"Visual Graphics" section automatically. Real-WebGL games should be tagged `3d`.
The older `3d` games are hand-projected pseudo-3D on a 2D canvas, not real 3D.
Players dislike fake 3D: when asked for 3D or "complex visual" games, use three.js.

## Security / CSP rules (strict, enforced by `_middleware.js`)
- Scripts: same-origin, nonce'd inline, plus an allow-list of exact inline handler hashes.
  No external scripts or fonts, no `eval` / `new Function`, no inline handlers in game files
  (use `addEventListener`).
- Inline `onclick="..."` in `index.html` only works if its exact text hash is in `HANDLER_HASHES`
  in `functions/_middleware.js`. Adding a new inline handler without its hash makes the button
  silently do nothing. Prefer `addEventListener` for anything new.
- Analytics is the owner's self-hosted instance, injected by the middleware. Do not add any
  other analytics or trackers. Do not add third-party SDKs.
- Never write secrets into the repo or into commits.

## Leaderboard
Games with boards are whitelisted in `ALLOWED_GAMES` in `functions/api/leaderboard.js`.
Only a higher score replaces a player's old one. `supersprint` also records a sticky boss crown
(`boss` column, added by a self-healing migration). Client: `Leaderboard.mount(id)` and
`Leaderboard.submit(id, score, {boss})`. Names containing "atlas" or "bussa" are blocked.

## AI game finder
`js/ai-finder.js` ranks games in the browser from `js/ai-index.json` (name + description per game;
regenerate it after adding games). `functions/api/ai-find.js` optionally refines the top 60 with
Workers AI, trying models in order and falling back to local ranking. It needs a Pages binding
named `AI`; without it the finder still works locally.

## Homepage design (light theme) and first-visit welcome
- The homepage uses `css/home.css`, scoped to `body.home` (light, white and red). NEVER restyle through
  `css/style.css`: the ~4,900 game pages share it and are dark. Put homepage-only styles in `home.css`.
- Phone first: header = logo + menu on row 1, search (with the "Ask AI" button inside it) on row 2.
  Test at 390px wide; there must be no sideways scroll.
- Categories live in a **Filters** panel (`#filter-panel`) opened by `#filter-btn`. The old `.cat-btn`
  buttons (with their hashed inline handlers) are inside it. Filters: category, played/not played,
  has a leaderboard (`LB_GAMES` in index.html; keep in step with `ALLOWED_GAMES` in the leaderboard API),
  new (the last `NEW_COUNT` entries of the GAMES array, so ALWAYS APPEND new games at the END of the array),
  and sort. New controls use `addEventListener`, never inline handlers (those need CSP hashes).
- **Liquid glass**: `css/liquid-glass.css` (class `glass`) + `js/liquid-glass.js` (attribute `data-glass`). Clear panels
  with bright glossy rims. In Chromium browsers the script draws a displacement map per panel and uses it as an SVG
  `backdrop-filter`, so the page behind genuinely bends near the edges; other browsers get clear glass (light blur,
  boosted colour). Rules: set `--lg-blur` per element (small for buttons, about 9-12px for panels with text); never nest
  a glass element inside another glass element (the inner one cannot see the page behind); use `overflow-x: clip`,
  not `hidden`, on html/body or sticky headers stop sticking (style.css sets `hidden`, home.css overrides it).
- **No emoji in the interface.** Use the line icons in `js/icons.js` (`Icons.html('trophy')` in scripts, `<i data-i="trophy"></i>`
  in markup; names are listed in the file). Never put an emoji in UI text, buttons, menus or translations, and keep the icon
  OUTSIDE any element that has `data-i18n` (translations replace that element's text). `js/sound.js` and `js/leaderboard.js`
  carry their own tiny inline SVGs because game pages do not load `icons.js`. Game cards use thumbnail images, not emoji.
  (The `emoji` field in the GAMES array still feeds the thumbnail generator only.)
- `welcome.html` is a one-time info page. The inline script in index.html's `<head>` sends a first-time
  visitor there (flag `mp_welcomed` in localStorage, set when welcome loads). It never redirects bots
  (user agent matching bot/crawl/spider/headless/preview) or URLs with `?cat=`, `?q=` or `?nowelcome`.
  In automated tests set `localStorage.mp_welcomed='1'` or add `?nowelcome=1`.

## Sign-in with Multiport and the newsletter
- Accounts are shared with the sign-in site (oauth.multiportllc.com, repo multiporttm/mltplogin): it uses the same
  `multiport-games-db`, so its `sub` IS `users.id` and every user has a real email.
- Buttons go to `/api/auth/multiport/start` (sets a cookie, then redirects to EXACTLY
  `https://oauth.multiportllc.com/connect?url=https%3A%2F%2Fgames.multiportllc.com%2F`; any other form hides the newsletter box).
  People return to `/?multiport_code=CODE`; `functions/_middleware.js` hands that to `functions/_lib/multiport.js`,
  which calls `/connect/verify` ONCE on the server. Only the verify answer is trusted (`newsletter:true`), never `multiport_newsletter=1` in the URL.
- Subscribers: table `newsletter_subscribers` (user_id, token, ...). Email is read from `users` at send time.
- Weekly email: `functions/api/newsletter/send.js` (needs `NEWSLETTER_SEND_KEY`, optional `NEWSLETTER_POSTAL_ADDRESS`),
  triggered by the Worker in `workers/newsletter-cron/` (Pages cannot run schedules). Unsubscribe: `/api/newsletter/unsubscribe`
  (GET confirms, POST unsubscribes; List-Unsubscribe + one-click headers are sent). New games must be appended at the END of GAMES:
  the newsletter shows the last 6.

## Mac app (desktop/mac)
The Mac app bundles the whole site and runs it from local files (`file://`), see `desktop/mac/README.md`. Because of that, pages must keep
working without a web server: use RELATIVE links, never rely on clean URLs outside `desktop/mac/app-shim.js` (which adds `.html`), and
remember anything under `/api/` only works online. The DMG is built by `.github/workflows/build-mac-app.yml` on a Mac runner and published as
the `mac-app` release (it is too big for the website or the repo). Test the file:// behaviour in Chromium with `--allow-file-access-from-files`.

## Gotchas learned the hard way
- Verify thumbnails by eye; file existence is not enough.
- The daily catalog-growth job runs in the cloud and pushes to the dev branch. Pull/rebase first,
  and expect a rejected push if you also pushed from another place.
- Cloudflare WAF challenges once blocked the whole site; do not broaden WAF rules without checking `/api/*`.
- Browser cache can show a stale 403 after a WAF fix; hard refresh before debugging.
