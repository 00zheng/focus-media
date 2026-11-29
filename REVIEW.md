# Focus Media – Code Review, Fixes, and Verification

This document summarizes the audit, fixes, optimizations, and verification performed across all three userscripts (`v1.0.0` → `v1.1.0`):

- [instagram-blocker.user.js](file:///c:/Users/gz/Focus%20Media/instagram-blocker/instagram-blocker.user.js)
- [tiktok-blocker.user.js](file:///c:/Users/gz/Focus%20Media/tiktok-blocker/tiktok-blocker.user.js)
- [youtube-blocker.user.js](file:///c:/Users/gz/Focus%20Media/youtube-blocker/youtube-blocker.user.js)

---

## 1. Summary of Changes

1. **Fixed SPA and hard-load redirects** across all three scripts so YouTube (`/shorts` and `/shorts/VIDEO_ID`), TikTok (`/` and `/foryou`), and Instagram (`/` and `/reels/`) actually load the target view via `location.replace()` instead of only rewriting the address bar with `history.replaceState` or forcing an extra `location.reload()`.
2. **Eliminated false-positive hiding** on Instagram (captions/comments containing `"Sponsored"`, profile/DM/post pages being scanned, overly broad suggested-accounts CSS, `/explore/tags/` search results, and `a[href^="/reels"]` matching individual reel links) and YouTube (overly broad `ytd-shelf-renderer:has(a[href^="/shorts/"])` and `ytm-item-section-renderer` risks).
3. **Fixed state & listener leaks**:
   - Instagram `data-ig-blocker-explore` now lives on `<html>` (zero flicker at `document-start`) and clears when leaving `/explore/`.
   - Instagram Reel scroll-lock no longer registers duplicate listeners or leaves listeners active after navigating back to the feed, and excludes comment `<ul>` lists and inputs.
   - TikTok `STATE.cameFromFollowingFeed` now checks the *previous* pathname before updating `STATE.lastUrl`, fixing Following-vs-individual-video detection.
   - TikTok blocked overlays (`/explore`, `/live`, `/shop`, `/mall`) now hide `<main>` and mute/pause background `<video>`/`<audio>` elements.
   - Instagram `CONFIG.allowDMReels` is now wired into Reel permission checks.
4. **Updated selectors for 2025–2026 site layouts**:
   - YouTube: added `yt-lockup-view-model:has(a[href^="/shorts/"])`, `ytm-shorts-lockup-view-model-v2`, `grid-shelf-view-model`, `ytm-compact-video-renderer`, and language-independent `href` sidebar/channel-tab selectors.
   - TikTok: added `[data-e2e="nav-explore"]`, `[data-e2e="nav-live"]`, `[data-e2e="nav-shop"]`, `[data-e2e="live-card"]`, `[data-e2e="room-card"]`, `[data-e2e="recommend-tab"]`, `[data-e2e="shop-product-card"]`, `/mall`, and `/@user/photo/<id>` support.
5. **Performance & MutationObserver fixes**:
   - Fixed the debounce bug present in all three scripts where mutations arriving during the 150 ms cooldown were silently dropped.
   - Replaced whole-document `querySelectorAll` polling/scanning with `requestAnimationFrame`-batched subtree scanning of newly added roots only.
   - On YouTube, modern browsers supporting CSS `:has()` (Firefox 121+, iOS Safari 15.4+) skip running a `MutationObserver` altogether unless `CONFIG.disableAutoplay` is enabled.
6. **Redirect loop & double-injection safety**:
   - Added per-window double-initialisation and History API double-patch guards.
   - Added login/challenge detection on Instagram and per-session redirect caps on Instagram and TikTok.

---

## 2. Problems Identified and Fixed

| Script | Problem Identified | Fix Implemented |
|---|---|---|
| All 3 | `MutationObserver` returned early while debounce timer was active, dropping subsequent mutations in the same burst. | Queued added element roots into a `Set` and flushed once per `requestAnimationFrame` (only inspecting added subtrees). |
| All 3 | Missing double-initialisation / double-patch guards; `injectBaseCSS()` assumed `document.head \|\| document.documentElement` always existed and persisted. | Added `__*BlockerInitialized` / `__*BlockerPatched` guards and `ensureBaseCSS()` re-verified on `DOMContentLoaded`. |
| Instagram | `scanArticles()` had `!location.pathname.startsWith('/')` (always `false`), filtering profiles, DMs, and `/p/` posts. | Scoped homepage filtering strictly to `pathname === '/'`. |
| Instagram | `evaluateArticle()` matched `"Sponsored"` / `"Suggested for you"` inside captions or comments (`span`). | Scoped header/top-banner inspection via `isHeaderMetadataElement()`, excluding `ul`, `form`, and `h1`. |
| Instagram | `data-ig-blocker-explore="1"` was set on `<body>` and never removed on SPA navigation away; broke `/explore/tags/` search results. | Moved attribute to `<html>`, restricted `isExplorePage()` to `/explore` and `/explore/`, cleared on navigation, and targeted `/p/` + `/reel/` tiles without hiding `<input>` or search results. |
| Instagram | `lockReelPermalink()` leaked duplicate `wheel`/`touchmove` listeners forever and matched `section[class]` (blocking feed/comment scrolling). | Added clean `activateReelScrollLock()` / `deactivateReelScrollLock()`, `keydown` blocking, and exclusions for `ul`, `form`, and inputs. |
| Instagram | `a[href^="/reels"][role="link"]` could match `/reels/<id>/`; `CONFIG.allowDMReels` was unused; `/` -> `/?variant=following` used `replaceState` + `reload()` with no login guard. | Switched nav hiding to exact `/reels` and `/reels/`; wired `allowDMReels`; switched to `location.replace()` with login-form detection and redirect cap. |
| TikTok | `handleFYPRedirect()` used `history.replaceState` without triggering TikTok's router, leaving FYP rendered under a `/following` URL. | Switched to `location.replace('/following')` with redirect cap, and separated `followingOnlyHomepage` vs `blockFYP` toggles. |
| TikTok | `STATE.cameFromFollowingFeed` checked `isFollowingFeed()` *after* navigation completed (always `false`). | Evaluated `safePathname(STATE.lastUrl)` before updating `STATE.lastUrl`. |
| TikTok | Blocked overlays on `/explore` and `/live` left underlying streams playing audio; `evaluateVideoCard()` skipped `/following` so sponsored cards inside Following were ignored. | Added `data-tt-blocker-blocked`, `<main>` hiding, and `<video>`/`<audio>` pause+mute; enabled sponsored check on `/following`; expanded `data-e2e` selectors. |
| YouTube | `handleShortsRedirect()` and `handleShortsFeed()` used `history.replaceState`, changing only the URL bar while leaving the vertical Shorts player mounted. | Switched to `location.replace()` and added `STATE.cameFromShortsFeed` guard for `/shorts` → `/shorts/ID` transitions. |
| YouTube | Missing `yt-lockup-view-model` / `ytm-shorts-lockup-view-model-v2` selectors; `ytd-shelf-renderer:has(a[href^="/shorts/"])` risked hiding mixed shelves. | Added modern desktop/mobile selectors and narrowed `ytd-shelf-renderer` to Shorts shelf children only. |
| YouTube | `MutationObserver` ran `document.querySelectorAll` across the whole page on every infinite-scroll burst. | Bypassed `MutationObserver` entirely when CSS `:has()` is supported and `disableAutoplay` is `false`; kept subtree-only fallback for older browsers. |

---

## 3. Remaining Known Limitations

- **Unauthenticated / live DOM changes:** Platform frontends (especially Instagram and TikTok) deploy frequent A/B tests and class/attribute changes without notice. Selectors were verified against documented 2025–2026 structures and tested in `jsdom`, not against live authenticated sessions here.
- **Server-side feeds (`?variant=following`, `/following`):** Redirecting to Instagram's `?variant=following` or TikTok's `/following` relies on the platform honouring those routes server-side.
- **Best-effort scroll-lock on single Reels/TikToks:** Wheel, touchmove (Instagram), and arrow/page-key interception plus hiding next/related controls mitigate continuous scrolling, but very fast gestures or custom event handlers in future site builds could bypass them.
- **Sponsored content obfuscation:** Instagram occasionally renders `"Sponsored"` via split/hidden spans or non-English locales; TikTok ad formats without `data-e2e="video-sponsored-label"` may not be caught.
- **Native mobile apps:** Browser userscripts only affect web browsers (`www.instagram.com`, `instagram.com`, `www.youtube.com`, `m.youtube.com`), not native iOS apps.

---

## 4. Feature Verification Matrix

Legend:
- **Automated (jsdom + static)**: Verified after the final edit via automated Node.js + `jsdom` DOM/SPA simulation or static code audit.
- **Manual Required**: Cannot be verified without a live, authenticated browser session on Firefox / iPhone Safari.

### Instagram (`instagram-blocker.user.js`)

| Requirement | Verification Status | Notes |
|---|---|---|
| Redirect `/` to `?variant=following` (no loop, Back works) | Automated (jsdom) + Manual Required | `location.replace()` & login-page guard verified in jsdom; live feed contents require browser check. |
| Preserve posts & Reels from followed accounts | Automated (jsdom) + Manual Required | Verified captions/comments mentioning `"Sponsored"`/`"Suggested for you"` are not hidden. |
| Remove recommended homepage posts/Reels & sponsored posts | Automated (jsdom) + Manual Required | Header-scoped `"Sponsored"` & `"Suggested for you"` verified in jsdom; live obfuscated ad variants require browser check. |
| Remove suggested account panels | Automated (jsdom) + Manual Required | `a[href="/explore/people/"]` panel hiding verified in jsdom without hiding feed `<article>`s. |
| Allow DM-shared & external-link Reels (`/reel/ID/`, `/reels/ID/`) | Automated (jsdom) + Manual Required | Both `allowDMReels` and `allowDirectLinkedReels` verified in jsdom. |
| Allow content accessed via profiles and search | Automated (jsdom) + Manual Required | Profile `<article>`s, `/user/reels/`, and `/explore/tags/` verified untouched in jsdom. |
| Prevent scrolling into unrelated Reels on permalinks | Automated (jsdom) + Manual Required | `wheel`/`keydown` lock & comment `<ul>` exclusion verified in jsdom; iOS Safari touch swipe needs manual check. |
| Block `/reels/` discovery feed & hide Reels nav button | Automated (jsdom) + Manual Required | `/reels/` redirect & exact CSS nav selector verified. |
| Remove Explore recommendations while preserving search | Automated (jsdom) + Manual Required | `data-ig-blocker-explore` set/clear & CSS targeting `/p/` and `/reel/` tiles verified; live mobile/desktop search UI needs manual check. |
| Preserve DMs, Stories, comments, likes, sharing, saved posts | Manual Required | Requires live authenticated session. |

### TikTok (`tiktok-blocker.user.js`)

| Requirement | Verification Status | Notes |
|---|---|---|
| Default to `/following` & block `/` and `/foryou` | Automated (jsdom) + Manual Required | `/`, `/en/`, `/en-US/`, `/foryou` → `/following` verified in jsdom; `/t/` share links preserved. |
| Preserve Following feed videos & normal scrolling | Automated (jsdom) + Manual Required | Scroll-lock remains inactive on `/following` and videos opened from `/following`. |
| Allow videos from DMs, external links, profiles, search | Automated (jsdom) + Manual Required | URL patterns & `/@user/video/` + `/@user/photo/` handling verified. |
| Prevent continuous scrolling on individual videos | Automated (jsdom) + Manual Required | `wheel` + `ArrowDown` lock verified on player while comments/textarea scroll freely; live TikTok player needs manual check. |
| Block Explore, LIVE discovery, suggested accounts, Shop | Automated (jsdom) + Manual Required | Overlay, media pause/mute, and CSS selectors verified in jsdom; live DOM attributes need browser check. |
| Hide sponsored cards (including in `/following`) | Automated (jsdom) + Manual Required | `data-e2e="video-sponsored-label"` hiding verified in jsdom. |
| Preserve search, DMs, comments, profiles, sharing, playback | Manual Required | Requires live authenticated Firefox session. |

### YouTube (`youtube-blocker.user.js`)

| Requirement | Verification Status | Notes |
|---|---|---|
| Remove Shorts from home, search, subscriptions, channels, recommendations | Automated (jsdom) + Manual Required | CSS selectors (`yt-lockup-view-model`, `grid-shelf-view-model`, `ytm-*`) & legacy JS fallback verified in jsdom. |
| Remove Shorts nav buttons (desktop & `m.youtube.com`) | Automated (jsdom) + Manual Required | Desktop guide/mini-guide & mobile pivot-bar selectors verified in CSS output. |
| Block `/shorts` discovery feed | Automated (jsdom) + Manual Required | `/shorts` → `/` (or `/feed/subscriptions`) via `location.replace()` verified in jsdom. |
| Redirect `/shorts/VIDEO_ID` to `/watch?v=VIDEO_ID` | Automated (jsdom) + Manual Required | Cold load & SPA `pushState` redirect preserving `t=` verified in jsdom. |
| Preserve normal short-duration `/watch?v=` videos | Automated (jsdom) + Manual Required | Verified `/watch?v=` cards & mixed shelves are not hidden. |
| Preserve regular recommendations, search, playlists, playback, uBlock Origin | Manual Required | Requires live Firefox (+ uBlock Origin) and iPhone Safari testing. |

---

## 5. Tests Actually Performed

Executed after all final code edits:

1. **JavaScript syntax validation (`node --check`)** on all three `.user.js` files: **passed** (exit code 0).
2. **Automated Node.js + `jsdom` test suite** (`20/20` tests passed in ~1.3 s):
   - Metadata headers (`@run-at document-start`, `@grant none`, `@noframes`, absence of `@updateURL`, `@downloadURL`, `@connect`).
   - Static security scan verifying zero occurrences of `fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `eval(`, `new Function(`, `import(`, `document.cookie`, `localStorage`, `sessionStorage`, `indexedDB`, or `GM_xmlhttpRequest` outside comments.
   - Instagram redirect, login-page loop guard, Reels discovery vs permalink/profile routing, Explore state set/clear, header-scoped Sponsored/Suggested filtering without caption/comment false positives, `MutationObserver` burst batching, Reel scroll-lock + comment exclusion + cleanup, `allowDMReels`/`allowDirectLinkedReels` toggles, double-init guard.
   - TikTok root/locale/`/foryou` redirects, `/t/` shortlink preservation, `/live` overlay + `<video>` mute/pause + cleanup, `cameFromFollowingFeed` context tracking, comment/textarea exclusions for `wheel` and `ArrowDown`, sponsored card filtering on `/following`.
   - YouTube `/shorts` and `/shorts/VIDEO_ID` `location.replace()` redirects (cold load & SPA `pushState`), `/shorts` → `/shorts/ID` transition guard, desktop + mobile CSS selector generation (including `yt-lockup-view-model` and avoiding `ytd-shelf-renderer:has(a[href^="/shorts/"])`), zero-observer fast path when `:has()` is supported, and legacy fallback + `disableAutoplay` behavior.

---

## 6. Manual Tests Required

Because live website rendering and authenticated feeds cannot be tested without your browser session, please run the live checklists in each script's `TESTING.md`:

- [instagram-blocker/TESTING.md](file:///c:/Users/gz/Focus%20Media/instagram-blocker/TESTING.md) (Firefox + Violentmonkey **and** iPhone Safari + Userscripts)
- [tiktok-blocker/TESTING.md](file:///c:/Users/gz/Focus%20Media/tiktok-blocker/TESTING.md) (Firefox + Violentmonkey)
- [youtube-blocker/TESTING.md](file:///c:/Users/gz/Focus%20Media/youtube-blocker/TESTING.md) (Firefox + Violentmonkey with uBlock Origin **and** iPhone Safari + Userscripts)

Key high-priority manual checks:
1. Confirm `?variant=following` on Instagram and `/following` on TikTok load your followed accounts cleanly without reload loops (both logged in and if logged out).
2. Confirm Instagram Explore search input and search results remain usable while the Explore post grid is hidden on both Firefox and iPhone Safari.
3. Confirm YouTube `/shorts/<ID>` clicked from search/subscriptions/external links switches cleanly into the horizontal `/watch?v=<ID>` player and the Back button returns to the previous page.
4. Confirm opening a video/Reel from a DM thread plays normally and does not advance to unrelated recommendations when scrolling.
5. Confirm uBlock Origin + Violentmonkey run together on YouTube/Instagram/TikTok without console errors or flicker.

---

## 7. Installation Instructions

### Desktop Firefox (Violentmonkey) — All 3 Scripts

1. Install **Violentmonkey** from Mozilla Add-ons.
2. Open the Violentmonkey dashboard → click **+** (New script) → choose **New**.
3. Replace the template with the full contents of the script you want to install:
   - [instagram-blocker.user.js](file:///c:/Users/gz/Focus%20Media/instagram-blocker/instagram-blocker.user.js)
   - [tiktok-blocker.user.js](file:///c:/Users/gz/Focus%20Media/tiktok-blocker/tiktok-blocker.user.js)
   - [youtube-blocker.user.js](file:///c:/Users/gz/Focus%20Media/youtube-blocker/youtube-blocker.user.js)
4. Save (`Ctrl+S`) and repeat for each script.
5. Verify each script is enabled in Violentmonkey, then reload Instagram, TikTok, and YouTube.

### iPhone Safari (Userscripts App) — Instagram & YouTube Only

> TikTok is desktop Firefox only per project scope.

1. Install **Userscripts** from the iOS App Store.
2. Open iOS **Settings → Safari → Extensions → Userscripts** and enable it, granting permission for `instagram.com`, `youtube.com`, and `m.youtube.com`.
3. Open the **Userscripts** app, tap **+** → **New Javascript** (or **New Script**), and paste the full contents of:
   - [instagram-blocker.user.js](file:///c:/Users/gz/Focus%20Media/instagram-blocker/instagram-blocker.user.js)
   - [youtube-blocker.user.js](file:///c:/Users/gz/Focus%20Media/youtube-blocker/youtube-blocker.user.js)
4. Tap **Save** for each script.
5. Open Safari, visit `https://www.instagram.com/` and `https://m.youtube.com/`, and confirm the scripts run (tap the Userscripts extension icon in Safari's address bar menu if prompted to grant site access).
