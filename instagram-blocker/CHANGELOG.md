# Changelog – Instagram Blocker

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.3.1] – 2026-11-29

### Changed
- Started `MutationObserver`, Reel permalink scroll-lock, and `readystatechange` CSS verification immediately at `document-start` instead of deferring until `DOMContentLoaded`.
- Processed homepage feed filtering (`evaluateArticle`, `hideSuggestedAccountPanelsInRoot`, `hideStoriesModeFeedInRoot`) synchronously inside the `MutationObserver` microtask (before paint) with deduplication, eliminating the 1-frame `requestAnimationFrame` hide delay and removing the duplicate `querySelector`/`querySelectorAll` pass.
- Hoisted `header` and `img, video` queries in `evaluateArticle()` with early-stop past `media` in document order and `igBlockerChecked` marking on hydrated articles, avoiding re-scanning captions and comments on follow-up mutations while still catching skeleton `<article>` hydration.
- Moved Explore page `:has()`/`:not(:has(input))` CSS rules out of `#ig-blocker-base-css` into a route-scoped `#ig-blocker-explore-css` `<style>` element attached only on `/explore/`.
- Added `cachedNav` reuse and strict `observedNavRoot` gating in `MutationObserver` so non-nav DOM mutations (modals, dialogs, `<head>`, feed updates) no longer trigger full-document `detectInstagramNav()` scans or `getBoundingClientRect()`/`getComputedStyle()` layout reads, while preserving the `Stories` navigation tab across sidebar toggles and viewport breakpoints.
- Cached Story tray signals per `<main>` in Stories-only mode, guarded `hideStoriesTooltip()` on scroll with `storiesTooltipVisible`, filtered `themeObserver` style mutations, cached the last Reel scroll-lock target verdict, and replaced per-keydown key arrays with a `Set`.

## [1.3.0] – 2026-11-29

### Changed
- Replaced the desktop floating Stories button with a native-style `Stories` navigation tab positioned directly above `Home` in Instagram's left sidebar, matching existing navigation icon sizing (`24x24`), alignment, spacing, hover highlights, and light/dark theme appearance.
- Added active highlighting for the `Stories` tab (filled inner icon and bold label) when Stories-only view (`/#ig-stories`) is active while de-emphasizing `Home` label bolding; clicking `Home` returns to `/?variant=following`.
- Added responsive support for both collapsed and expanded desktop sidebars, displaying the `Stories` label inline when expanded and a native-style `"Stories"` tooltip on hover/focus when collapsed.
- Integrated the `Stories` tab into the mobile bottom navigation bar when space permits without overcrowding (`<= 4` visible items and `>= 44px` slot width), retaining the mobile-only floating button as a fallback when needed.
- Persisted the `Stories` navigation tab across dynamic sidebar updates, drawer toggles, and viewport resizes without duplicating icons or impacting homepage feed-scroll performance.

## [1.2.0] – 2026-11-29

### Added
- Added `CONFIG.allowStoriesAccess` (enabled by default) and a lightweight floating `Stories` / `← Following feed` toggle button on the homepage so Stories from followed accounts remain accessible alongside the Following-only feed (`?variant=following`), which natively omits Instagram's Stories carousel.
- Added a dedicated Stories-only homepage mode (`/#ig-stories` + `data-ig-blocker-stories="1"` on `<html>`) that renders Instagram's original Stories carousel while hiding all feed posts (`<article>`), feed wrappers, and post-tray loading spinners at `document-start` without extra network requests or private API calls.
- Added `pageshow` (bfcache) and `/stories/` viewer state tracking so closing a Story returns cleanly to the Stories view, while clicking the navigation bar Home link or `← Following feed` returns to `/?variant=following`.

## [1.1.0] – 2026-11-29

### Fixed
- Fixed `scanArticles()` condition (`!location.pathname.startsWith('/')` was always false) so article filtering now runs strictly on the homepage (`/`), preventing false positives on profiles, DMs, search, and `/p/` posts.
- Fixed Explore attribute leak: moved `data-ig-blocker-explore` to `<html>` at `document-start` and ensured it is removed when navigating away from `/explore/`. Preserved `/explore/tags/`, `/explore/locations/`, and search results.
- Replaced `history.replaceState` + `location.reload()` redirects with `location.replace()` and added login-page detection plus a redirect safety cap to prevent logged-out redirect loops.
- Fixed `MutationObserver` batching bug that dropped mutations arriving during the debounce window; now batches added subtrees via `requestAnimationFrame` and only scans newly added elements.
- Fixed Reel permalink scroll-lock listener leak and duplicate registrations; listeners now clean up on navigation and exclude `<ul>` comment lists and inputs.
- Wired up `CONFIG.allowDMReels` (previously unused) and tightened `hideReelsNavButton` to exact `/reels` and `/reels/` hrefs so `/reels/<id>/` and `/<user>/reels/` are preserved.
- Scoped `"Sponsored"` and `"Suggested for you"` detection to post headers/top banners so captions or comments mentioning those words do not hide followed posts.
- Replaced overly broad CSS suggested-accounts rule with scoped homepage panel detection.
- Added `@match https://instagram.com/*` alongside `https://www.instagram.com/*` and a double-initialisation guard.

## [1.0.0] – 2026-11-29

### Added
- Initial release.
- Homepage redirect to `?variant=following` using `history.replaceState` (no redirect loop).
- Blocking of Reels discovery feed (`/reels/`) with redirect to Following feed.
- Hiding of Reels navigation button via stable `href` attribute selector.
- Hiding of Explore page recommendation grid; search bar preserved.
- Hiding of "Suggested for you" posts and account panels.
- Best-effort hiding of sponsored posts via visible "Sponsored" text detection.
- Scroll-lock on individual Reel permalink pages to prevent swipe-to-next-reel.
- SPA navigation detection via patched `history.pushState` / `history.replaceState`.
- MutationObserver with 150 ms debounce for dynamically loaded content.
- Independent `CONFIG` object with per-feature toggles.
- `debugMode` flag (off by default) for non-personal diagnostic logging.
- Full security audit in `SECURITY.md`.
- Manual testing procedures in `TESTING.md`.
- CSS injection at `document-start` to minimise content flicker.
- Support for Firefox (Violentmonkey) and Safari iOS (Userscripts extension).
