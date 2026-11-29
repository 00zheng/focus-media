# Changelog – YouTube Shorts Blocker

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.1.1] – 2026-11-29

### Fixed
- Replaced invalid nested `:has(grid-shelf-view-model:has(a[href^="/shorts/"]))` CSS selectors on desktop and mobile with spec-compliant `:has(grid-shelf-view-model a[href^="/shorts/"])` so Shorts shelf rules are never rejected by strict CSS parsers.
- Allowed `yt-navigate-finish` to retry `tryDisableAutoplay()` when `disableAutoplay` is enabled on `/watch` even after `history.pushState` already updated `STATE.lastUrl`, and fixed `tryDisableAutoplay()` to match directly added button elements.

### Changed
- Scoped `buildBaseCSS()` by platform (`IS_MOBILE`) so `www.youtube.com` and `m.youtube.com` only inject their own CSS rules plus shared rules.
- Scoped the `disableAutoplay` `MutationObserver` strictly to `/watch` pages before autoplay is disabled, disconnecting it immediately on non-watch pages and once the toggle is turned off.
- Processed legacy `:has()` fallback and `disableAutoplay` mutations synchronously inside `MutationObserver` without `requestAnimationFrame` delay, added `yt-navigate-start` listener for earlier SPA navigation detection, and added `readystatechange` CSS verification.

## [1.1.0] – 2026-11-29

### Fixed
- Replaced `history.replaceState` redirects (`/shorts`, `/shorts/VIDEO_ID`, `subscriptionsAsHomepage`) with `location.replace()` so YouTube loads the standard `/watch` player or target feed instead of leaving the vertical Shorts player mounted.
- Added `STATE.cameFromShortsFeed` guard so `/shorts` auto-redirecting to a random `/shorts/ID` is caught and sent home rather than redirected to `/watch?v=ID`.
- Added modern YouTube selectors (`yt-lockup-view-model:has(a[href^="/shorts/"])`, `ytm-shorts-lockup-view-model-v2`, `grid-shelf-view-model`, `ytm-compact-video-renderer`, language-independent sidebar/channel `href` selectors).
- Removed overly broad `ytd-shelf-renderer:has(a[href^="/shorts/"])` selector that could hide mixed shelves containing regular videos; replaced with Shorts-shelf-specific rules.
- Skipped starting a `MutationObserver` on modern browsers supporting CSS `:has()` when `disableAutoplay` is `false` (zero observer overhead during scrolling); fixed `MutationObserver` batching via `requestAnimationFrame` for legacy fallback and `disableAutoplay`.
- Added double-initialisation and double-patch guards.

## [1.0.0] – 2026-11-29

### Added
- Initial release.
- Blocking of Shorts shelves and carousels on the desktop homepage and subscription feed using `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])`, `ytd-reel-shelf-renderer`, and related selectors.
- Blocking of individual Shorts items in feeds and search results using `:has(a[href^="/shorts/"])` on all relevant renderer elements.
- Hiding of the Shorts navigation entry in the desktop left sidebar (`ytd-guide-entry-renderer`) and collapsed mini-guide (`ytd-mini-guide-entry-renderer`).
- Hiding of the Shorts tab in the mobile bottom navigation bar (`ytm-pivot-bar-item-renderer:has(.pivot-shorts)`).
- Hiding of the Shorts tab on channel pages (`yt-tab-shape[tab-title="Shorts"]`).
- Blocking of the dedicated Shorts discovery feed (`/shorts` with no video ID); redirected to the YouTube homepage using `history.replaceState`.
- Redirect of individually shared Shorts (`/shorts/VIDEO_ID`) to the standard video player (`/watch?v=VIDEO_ID`) using `history.replaceState` to preserve back-navigation behaviour.
- Redirect loop prevention using an in-memory video ID tracker (`STATE.shortsRedirectVideoId`), never written to persistent storage.
- Mobile web support for `m.youtube.com` using `ytm-*` Polymer element selectors alongside desktop `ytd-*` selectors, in a single userscript.
- Hiding of mobile app install banners (`ytm-app-install-sheet-renderer`, `.mobile-topbar-header-app-installment`).
- Independent `CONFIG` object with per-feature toggles for all core and optional features.
- Optional distraction controls (all disabled by default):
  - `subscriptionsAsHomepage` – redirects `youtube.com/` to `/feed/subscriptions`.
  - `hideSidebarRecommendations` – hides the watch-page "Up next" sidebar.
  - `hideEndScreenRecommendations` – hides end-screen overlay cards.
  - `disableAutoplay` – clicks the Autoplay toggle off on watch pages.
  - `hideTrendingAndExplore` – hides Trending shelves from the homepage.
  - `hideSponsoredCards` – hides promoted video card renderers.
- CSS injection at `document-start` via `injectBaseCSS()` to minimise content flicker.
- SPA navigation detection using YouTube's native `yt-navigate-finish` event, supplemented by `history.pushState` / `history.replaceState` wrapping and `popstate` listener.
- MutationObserver with 150 ms debounce for dynamically lazy-loaded feed content (infinite scroll).
- Efficient mutation filtering: only triggers a DOM scan when added nodes have tag names or link patterns associated with Shorts.
- `debugMode` flag (off by default) for non-personal diagnostic logging.
- Full security audit in `SECURITY.md`.
- Manual testing procedures in `TESTING.md`.
- Support for Firefox (Violentmonkey) and Safari iOS (Userscripts extension).
- Compatibility with uBlock Origin and other browser content blockers.
