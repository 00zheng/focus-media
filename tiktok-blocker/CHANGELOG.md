# Changelog – TikTok Blocker

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.1.0] – 2026-11-29

### Fixed
- Replaced `history.replaceState` FYP redirect with `location.replace('/following')` so TikTok actually loads the Following feed instead of rendering the For You Page under a rewritten URL, with a redirect safety cap to prevent loops.
- Separated `CONFIG.followingOnlyHomepage` (root/locale homepages) from `CONFIG.blockFYP` (`/foryou`) so each toggle works independently.
- Fixed `STATE.cameFromFollowingFeed` tracking in `onNavigate()` by evaluating the previous pathname before updating `STATE.lastUrl`.
- Added media pausing/muting and `main` hiding behind blocked overlays (`/explore`, `/discover`, `/live`, `/shop`, `/mall`) so background LIVE/Explore streams cannot play audio behind the overlay.
- Updated scroll-lock to block `wheel` (with `preventDefault()`), exclude comment lists and inputs, hide related-video/next-video controls on individual videos, and support `/@user/photo/<id>` permalinks.
- Fixed `evaluateVideoCard()` so sponsored cards inside `/following` are also hidden, and fixed `MutationObserver` batching via `requestAnimationFrame` so consecutive mutation bursts are never dropped.
- Expanded `data-e2e` and `href` selectors for FYP, Explore, LIVE, and Shop/Mall navigation items and cards.
- Added double-initialisation and double-patch guards.

## [1.0.0] – 2026-11-29

### Added
- Initial release.
- FYP / homepage redirect to `/following` using `history.replaceState` (no redirect loop in browser history).
- Blocking of Explore (`/explore`), LIVE discovery (`/live`), and Shop (`/shop`) pages via a clean blocked-page overlay with a "Go to Following feed" button.
- Hiding of restricted navigation sidebar items via stable `href` and `data-e2e` attribute selectors.
- Hiding of sponsored / promoted video cards via `data-e2e="video-sponsored-label"`.
- Hiding of suggested account panels via `data-e2e` selectors.
- Context-aware scroll-lock for individually opened videos (external links, DMs, search results, profiles): prevents `wheel` and keyboard auto-advance into recommended videos.
- Scroll-lock is NOT applied within the Following feed – normal video advancement is preserved there.
- SPA navigation detection via patched `history.pushState` / `history.replaceState`.
- MutationObserver with 150 ms debounce for dynamically loaded content.
- Independent `CONFIG` object with per-feature toggles.
- `debugMode` flag (off by default) for non-personal diagnostic logging.
- Full security audit in `SECURITY.md`.
- Manual testing procedures in `TESTING.md`.
- CSS injection at `document-start` to minimise content flicker.
- Desktop Firefox + Violentmonkey only. Mobile not supported.
