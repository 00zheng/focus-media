# YouTube – Shorts Blocker

A lightweight, secure, open-source userscript that removes YouTube Shorts discovery surfaces while preserving all regular video functionality, your subscriptions feed, account settings, and the original YouTube interface.

---

## What it does

| Feature | Behaviour |
|---|---|
| Shorts shelves on the homepage | Hidden |
| Shorts in search results | Hidden |
| Shorts in subscription feeds | Hidden |
| Shorts recommendations on watch pages | Hidden |
| Shorts tab on channel pages | Hidden |
| Shorts nav button (desktop sidebar) | Hidden |
| Shorts tab (mobile bottom navigation) | Hidden |
| Dedicated Shorts feed (`/shorts`) | Blocked; redirected to homepage |
| Individually shared Shorts (`/shorts/VIDEO_ID`) | **Redirected to `/watch?v=VIDEO_ID`** (standard player) |
| Regular YouTube videos | **Fully preserved** |
| Homepage recommendations for regular videos | **Fully preserved** |
| Subscription feed | **Fully preserved** |
| Search functionality | **Fully preserved** |
| Channel pages (without the Shorts tab) | **Fully preserved** |
| Comments, likes, replies | **Fully preserved** |
| Playlists, Watch Later, Watch history | **Fully preserved** |
| Video playback, fullscreen, captions, speed, quality | **Fully preserved** |
| Account settings, notifications | **Fully preserved** |
| App install banners on mobile | Hidden |

---

## Installation

### Desktop – Firefox + Violentmonkey

1. Install [Violentmonkey for Firefox](https://addons.mozilla.org/en-US/firefox/addon/violentmonkey/).
2. Click the Violentmonkey icon → **New script**.
3. Delete the placeholder content and paste the full contents of `youtube-blocker.user.js`.
4. Press **Ctrl+S** (or click the save icon) to save.
5. Navigate to `https://www.youtube.com/`. The Shorts section should no longer appear in the homepage feed.

### iPhone – Safari + Userscripts

1. Install [Userscripts from the App Store](https://apps.apple.com/app/userscripts/id1463298887).
2. Enable the Safari extension in **Settings → Safari → Extensions → Userscripts → Allow**.
3. Set the Userscripts extension to allow access to `youtube.com` and `m.youtube.com`.
4. Open the Userscripts app and tap **+** → **New script**.
5. Paste the full contents of `youtube-blocker.user.js`.
6. Tap **Save**.
7. Open Safari and navigate to `https://m.youtube.com/`. The Shorts tab in the bottom navigation bar should be gone.

> **Note on mobile layout:** The script matches both `https://www.youtube.com/*` and `https://m.youtube.com/*`. On iPhone, Safari on YouTube's mobile web (`m.youtube.com`) uses different element names (`ytm-*`) from the desktop layout (`ytd-*`). The script handles both automatically.

---

## Configuration

Open `youtube-blocker.user.js` and edit the `CONFIG` object near the top. Each feature is independently togglable:

```js
const CONFIG = {
  // ── Core Shorts blocking (always recommended) ──────────────────────────────
  blockShortsInFeeds:       true,   // Hide shelves, carousels, and individual items
  hideShortsNavButton:      true,   // Hide sidebar / bottom-bar Shorts button
  blockShortsFeed:          true,   // Block /shorts feed; redirect to homepage
  redirectShortsLinks:      true,   // /shorts/ID → /watch?v=ID
  hideShortsChannelTab:     true,   // Hide Shorts tab on channel pages

  // ── Optional distraction controls (disabled by default) ───────────────────
  subscriptionsAsHomepage:       false, // Redirect / to /feed/subscriptions
  hideSidebarRecommendations:    false, // Hide watch-page sidebar "Up next"
  hideEndScreenRecommendations:  false, // Hide end-screen overlay cards
  disableAutoplay:               false, // Click the Autoplay toggle off
  hideTrendingAndExplore:        false, // Hide Trending shelves
  hideSponsoredCards:            false, // Hide identified promoted cards

  // ── App banners ────────────────────────────────────────────────────────────
  hideAppBanners:           true,   // Hide "Get the app" banners on mobile

  // ── Diagnostic ────────────────────────────────────────────────────────────
  debugMode:                false,  // Non-personal console logging
};
```

---

## Individually shared Shorts

When `redirectShortsLinks` is `true`, any URL matching `youtube.com/shorts/VIDEO_ID` is redirected to `youtube.com/watch?v=VIDEO_ID` using `location.replace()`. This means:

- YouTube loads the standard horizontal video player immediately instead of leaving the vertical Shorts player mounted.
- The browser Back button returns you to wherever you were before the Short, not to the `/shorts/` URL that would trigger another redirect.
- Redirect loops are prevented by tracking the last redirected video ID in memory (never persisted to storage) and transitioning straight to `/watch?v=`.

If you prefer to leave Shorts URLs untouched (e.g. you watch them in the native app), set `redirectShortsLinks: false`.

---

## Compatibility with ad blockers

The script is designed to coexist with [uBlock Origin](https://ublockorigin.com/) and other browser content blockers on desktop Firefox. It does not:
- Intercept network requests.
- Modify browser content-blocking lists.
- Inject anything that could interfere with uBlock Origin's cosmetic filtering.

If you already have a Shorts-blocking uBlock Origin filter list active, you may see redundant hiding from both sources. This is harmless.

---

## Known limitations

- **Selector fragility:** YouTube periodically updates its Polymer component architecture. Selectors based on element names (`ytd-reel-shelf-renderer`), `is-shorts` attributes, and `href` patterns (`a[href^="/shorts/"]`) are substantially more stable than obfuscated class names. However, a major YouTube redesign may require selector updates. Check [TESTING.md](./TESTING.md) for how to verify functionality.
- **:has() CSS pseudo-class:** `:has()` is required for many selectors (e.g. hiding an outer wrapper only when it contains a Shorts shelf). It is supported in Firefox 121+, Safari 15.4+, and Chrome 105+. Older browsers will fall back to the DOM scan via JavaScript, which is slightly slower but functional.
- **Channel page Shorts tab:** YouTube renders channel tab headers with `yt-tab-shape[tab-title="Shorts"]`. If YouTube changes the attribute name, this selector will stop working but will not break anything else.
- **Autoplay disabler:** The Autoplay toggle button is rendered after the video starts loading. The script attempts to click it once per navigation to a watch page. If YouTube changes the button's selectors or timing, the toggle may not be found. This feature is disabled by default.
- **Sponsored card detection:** YouTube does not expose a formal, stable attribute for all promoted content. The selectors target known renderer element names. Novel ad formats may not be caught. This feature is disabled by default.
- **Mobile web vs. app:** This script runs in Safari's mobile web browser and targets `m.youtube.com`. It does not and cannot affect the native YouTube iOS app.

---

## Privacy

The script collects no data whatsoever. See [SECURITY.md](./SECURITY.md) for a full audit.

---

## Licence

MIT. Free to use, modify, and distribute.
