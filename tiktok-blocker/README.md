# TikTok – Following-Only Feed Blocker

A lightweight, secure, open-source userscript for desktop Firefox that removes the For You Page and algorithmically recommended content from TikTok while preserving the Following feed, DMs, search, profiles, and social interactions.

> **Platform:** Desktop Firefox + Violentmonkey only. Mobile Safari is not supported by this script.

---

## What it does

| Feature | Behaviour |
|---|---|
| Homepage / For You Page | Automatically redirected to `/following` |
| `/foryou` URL | Redirected to `/following` |
| Following feed (`/following`) | **Allowed** – scroll freely between videos |
| For You Page nav button | Hidden from sidebar |
| Explore / Discover page | Blocked with a clear message |
| LIVE discovery page | Blocked with a clear message |
| TikTok Shop | Blocked with a clear message |
| Sponsored / promoted videos | Hidden where reliably identified |
| Suggested accounts panels | Hidden |
| Individual video (permalink, DM, search, profile) | **Allowed** – full playback |
| Auto-advance to next recommended video | Blocked when watching an individually opened video |
| Videos in Following feed | **Allowed** – normal scroll advance |
| DMs / inbox | **Preserved** |
| Search | **Preserved** |
| Profiles (`/@username`) | **Preserved** |
| Likes, comments, sharing, saving | **All preserved** |
| Notifications, settings | **Preserved** |

---

## Installation

### Desktop – Firefox + Violentmonkey

1. Install [Violentmonkey for Firefox](https://addons.mozilla.org/en-US/firefox/addon/violentmonkey/).
2. Click the Violentmonkey icon → **New script**.
3. Delete the placeholder content and paste the full contents of `tiktok-blocker.user.js`.
4. Press **Ctrl+S** to save.
5. Navigate to `https://www.tiktok.com/`. You should be automatically redirected to `https://www.tiktok.com/following`.

---

## Configuration

Open `tiktok-blocker.user.js` and edit the `CONFIG` object near the top:

```js
const CONFIG = {
  followingOnlyHomepage:       true,  // Redirect / and /foryou to /following
  blockFYP:                    true,  // Block direct access to FYP
  blockExplore:                true,  // Block /explore recommendations
  blockLiveDiscovery:          true,  // Block /live discovery page
  blockShop:                   true,  // Block /shop pages
  hideRestrictedNavItems:      true,  // Hide FYP/LIVE/Explore/Shop nav links
  blockRecommendedAutoAdvance: true,  // Prevent swipe-to-next on individual videos
  blockSponsoredContent:       true,  // Hide sponsored video cards
  hideSuggestedAccounts:       true,  // Hide suggested account panels
  debugMode:                   false, // Non-personal diagnostic console output
};
```

---

## Context-aware video filtering

The script distinguishes between two video access contexts:

**Following feed context** (`/following`): Normal scrolling between videos is allowed. This is intentional – the Following feed is meant to be a continuous stream of content from accounts you follow.

**Individual video context** (permalink, DM link, search result, external link): When a video is opened directly rather than from the Following feed scroll, the script activates a scroll-lock on the video player container. This prevents TikTok from auto-advancing to the next recommended video after the current one ends.

---

## Known limitations

- **TikTok DOM instability:** TikTok's frontend uses randomly generated CSS class names (CSS Modules). The script uses `data-e2e` attributes and `href` patterns, which are significantly more stable. However, TikTok may rename or remove these attributes in future deployments.
- **Scroll-lock is best-effort:** The scroll-lock prevents `wheel` and arrow/page keyboard events from advancing the video player on individually opened videos (while preserving comment scrolling and input navigation) and hides related-video/next-video controls. It is not a hard block – future changes to TikTok's event handling may bypass it.
- **Sponsored detection:** TikTok uses `data-e2e="video-sponsored-label"` for some sponsored content. This attribute may not be present for all ad formats.
- **Following feed content guarantee:** The script redirects `/` and `/foryou` to `/following` via `location.replace('/following')` (with a redirect loop safety cap) but cannot verify server-side feed contents.
- **Locale-prefixed URLs:** TikTok may use locale-prefixed URLs (e.g. `/en/`, `/en-US/`) in some regions. The FYP redirect pattern covers standard 2-letter and region-tagged locale roots without affecting `/t/` share shortlinks.
- **Blocked overlays:** `/explore`, `/discover`, `/live`, `/shop`, and `/mall` display a blocked overlay, hide `main`, and mute/pause background media elements.
- **Live session testing:** Selectors and URL patterns have been verified in local jsdom simulation tests, but live authenticated verification in Firefox + Violentmonkey is still required. See [TESTING.md](./TESTING.md).

---

## Privacy

The script collects no data. See [SECURITY.md](./SECURITY.md) for a full audit.

---

## Licence

MIT. Free to use, modify, and distribute.
