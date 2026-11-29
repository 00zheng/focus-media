# Testing – YouTube Shorts Blocker

This document lists all test cases, clearly distinguishes tests that require **manual verification in a live browser session** from those that can be assessed by **static code review**, and states the expected result for each.

> **Legend**
> - ✅ Verified by static code review and logic analysis
> - 🔲 Requires manual verification in a live browser session
> - ⚠️ Known limitation – see notes

> [!IMPORTANT]
> Do not mark any test as passing solely because code has been written for it. The 🔲 tests below must be manually confirmed in Firefox with Violentmonkey and/or Safari iOS with Userscripts.

---

## Environment requirements

- **Desktop:** Firefox (latest stable) with Violentmonkey installed; optionally uBlock Origin installed alongside
- **Mobile:** Safari on iOS (latest) with Userscripts extension installed, enabled, and granted access to youtube.com
- A YouTube account with at least a few subscribed channels
- At least one channel that publishes YouTube Shorts

---

## 1. Core Shorts blocking – Desktop homepage

| # | Test | Expected result | Method |
|---|---|---|---|
| 1.1 | Open `https://www.youtube.com/` | No Shorts shelf / carousel appears in the feed | 🔲 |
| 1.2 | Scroll the homepage past the first few rows | Shorts items are absent; regular video cards appear | 🔲 |
| 1.3 | Open DevTools → Elements, search for `ytd-reel-shelf-renderer` | None present, or all have `display: none` | 🔲 |
| 1.4 | Reload the homepage | Shorts do not appear during load (no flicker then hide) | 🔲 |

> ⚠️ **1.4 note:** YouTube's streaming SSR may briefly render elements before the script's CSS is applied if the browser's render pipeline outpaces the `document-start` injection. The MutationObserver provides a secondary safety net. Some flicker on first load on a cold cache is possible.

---

## 2. Core Shorts blocking – Mobile homepage (m.youtube.com)

| # | Test | Expected result | Method |
|---|---|---|---|
| 2.1 | Open `https://m.youtube.com/` in Safari | No Shorts shelf or carousel appears | 🔲 |
| 2.2 | Scroll the mobile homepage | No `ytm-reel-shelf-renderer` or Shorts lockup items appear | 🔲 |
| 2.3 | Confirm the Shorts tab is absent from the bottom navigation bar | The bottom bar shows Home, Explore, Subscriptions etc. but not Shorts | 🔲 |

---

## 3. Shorts in search results

| # | Test | Expected result | Method |
|---|---|---|---|
| 3.1 | Search for a topic known to produce Shorts results | No Shorts row or individual Shorts items appear in results | 🔲 |
| 3.2 | Confirm regular video results are intact | Standard video cards with normal thumbnails appear | 🔲 |

---

## 4. Shorts in subscription feed

| # | Test | Expected result | Method |
|---|---|---|---|
| 4.1 | Navigate to `https://www.youtube.com/feed/subscriptions` | No Shorts shelf appears | 🔲 |
| 4.2 | Scroll the subscription feed | Videos from subscribed channels appear; no Shorts rows | 🔲 |

---

## 5. Shorts on channel pages

| # | Test | Expected result | Method |
|---|---|---|---|
| 5.1 | Open a channel page for a creator who publishes Shorts | The "Shorts" tab is absent from the channel tab bar | 🔲 |
| 5.2 | Confirm other tabs (Videos, Playlists, About, etc.) are intact | All remaining tabs are visible and functional | 🔲 |

---

## 6. Shorts navigation button

### Desktop

| # | Test | Expected result | Method |
|---|---|---|---|
| 6.1 | Open any YouTube page on desktop | "Shorts" link is absent from the left sidebar navigation | 🔲 |
| 6.2 | Collapse the sidebar to the mini-guide icon bar | No Shorts icon appears in the collapsed navigation | 🔲 |

### Mobile

| # | Test | Expected result | Method |
|---|---|---|---|
| 6.3 | Open any `m.youtube.com` page | "Shorts" is absent from the bottom navigation bar | 🔲 |

---

## 7. Dedicated Shorts feed (`/shorts`)

| # | Test | Expected result | Method |
|---|---|---|---|
| 7.1 | Navigate directly to `https://www.youtube.com/shorts` | Immediately redirected to the homepage (`/`) | 🔲 |
| 7.2 | Press the browser Back button after the redirect | Returns to the page before YouTube, or to a non-Shorts YouTube page | 🔲 |
| 7.3 | With `subscriptionsAsHomepage: true`, navigate to `/shorts` | Redirected to `/feed/subscriptions` instead | ✅ (logic) |

> ⚠️ **7.1 note:** YouTube's client-side router may briefly render the Shorts feed before the script's redirect fires. This is normal for SPA redirect scripts and cannot be entirely avoided without network-level blocking.

---

## 8. Individually shared Shorts (`/shorts/VIDEO_ID`)

| # | Test | Expected result | Method |
|---|---|---|---|
| 8.1 | Open a Shorts link (e.g. `https://www.youtube.com/shorts/dQw4w9WgXcQ`) | Redirected to `https://www.youtube.com/watch?v=dQw4w9WgXcQ` | 🔲 |
| 8.2 | Confirm the video plays in the standard horizontal player | Normal YouTube video player, not the vertical Shorts player | 🔲 |
| 8.3 | Press the browser Back button | Returns to the referring page (not to the `/shorts/` URL) | 🔲 |
| 8.4 | Press the browser Forward button | Returns to the `/watch?v=` page | 🔲 |
| 8.5 | Click a Shorts link multiple times | No infinite redirect loop; video plays after first redirect | 🔲 |
| 8.6 | Set `redirectShortsLinks: false` and open a Shorts link | No redirect; video plays in the native Shorts player | 🔲 |

> **8.3 technical note:** `location.replace()` is used instead of `history.replaceState()` or `window.location.assign()`. This ensures YouTube loads the standard `/watch` player instead of keeping the Shorts player active, while replacing the `/shorts/VIDEO_ID` entry in the browser history stack so pressing Back returns cleanly to the referring page.

---

## 9. Regular video playback

| # | Test | Expected result | Method |
|---|---|---|---|
| 9.1 | Click any regular video from the homepage or search | Video opens and plays normally | 🔲 |
| 9.2 | Pause, seek, and resume the video | Playback controls are fully functional | 🔲 |
| 9.3 | Change playback speed | Speed controls work | 🔲 |
| 9.4 | Change video quality | Quality selector works | 🔲 |
| 9.5 | Toggle fullscreen | Fullscreen enters and exits correctly | 🔲 |
| 9.6 | Enable and disable captions | Captions toggle works | 🔲 |

---

## 10. Comments and social features

| # | Test | Expected result | Method |
|---|---|---|---|
| 10.1 | Scroll to the comments section on a watch page | Comments load and display normally | 🔲 |
| 10.2 | Like a video | Like button is functional | 🔲 |
| 10.3 | Like a comment | Comment like is functional | 🔲 |
| 10.4 | Reply to a comment | Reply form works | 🔲 |

---

## 11. Playlists and saved content

| # | Test | Expected result | Method |
|---|---|---|---|
| 11.1 | Open a playlist | Playlist loads and plays normally | 🔲 |
| 11.2 | Open Watch Later | Watch Later queue is accessible | 🔲 |
| 11.3 | Add a video to Watch Later | Save button functions correctly | 🔲 |

---

## 12. Browser navigation

| # | Test | Expected result | Method |
|---|---|---|---|
| 12.1 | Navigate between multiple YouTube pages | Each page loads correctly without JS errors | 🔲 |
| 12.2 | Press Back and Forward buttons across several pages | Browser history works as expected | 🔲 |
| 12.3 | Reload any page | Page reloads correctly without JS errors | 🔲 |
| 12.4 | Open DevTools → Console | No uncaught errors from the script | 🔲 |

---

## 13. Optional distraction controls

Each optional control is **disabled by default** and must be manually enabled in `CONFIG` before testing.

| # | Control | Test | Expected result | Method |
|---|---|---|---|---|
| 13.1 | `subscriptionsAsHomepage: true` | Open `https://www.youtube.com/` | Redirected to `/feed/subscriptions` | 🔲 |
| 13.2 | `hideSidebarRecommendations: true` | Open any watch page | The right-side "Up next" sidebar is hidden | 🔲 |
| 13.3 | `hideEndScreenRecommendations: true` | Let a video play to its end | End-screen overlay cards are absent | 🔲 |
| 13.4 | `disableAutoplay: true` | Open a watch page with Autoplay ON | Autoplay toggle is turned off automatically | 🔲 |
| 13.5 | `hideTrendingAndExplore: true` | Open the YouTube homepage | Trending / Explore shelves are absent | 🔲 |
| 13.6 | `hideSponsoredCards: true` | Search for a commercial product | Promoted video cards are absent | 🔲 |

> ⚠️ **13.4 note:** YouTube renders the Autoplay button asynchronously. The script attempts to find and click it once per watch-page navigation. If YouTube changes the button's selectors, it may not be found. This is a best-effort feature.

---

## 14. Mobile app install banners

| # | Test | Expected result | Method |
|---|---|---|---|
| 14.1 | Open `https://m.youtube.com/` with `hideAppBanners: true` (default) | No "Get the app" or "Open in app" banner at the top | 🔲 |

---

## 15. Ad blocker compatibility

| # | Test | Expected result | Method |
|---|---|---|---|
| 15.1 | Enable uBlock Origin alongside this script | No JS errors; no conflicts; YouTube loads normally | 🔲 |
| 15.2 | Confirm Shorts blocking still works with uBlock Origin active | Shorts remain hidden (redundant rules are harmless) | 🔲 |
| 15.3 | Confirm uBlock Origin's own ad blocking is unaffected | Ads blocked by uBlock Origin remain blocked | 🔲 |

---

## 16. Security and network audit

| # | Test | Expected result | Method |
|---|---|---|---|
| 16.1 | Open DevTools → Network, filter by initiator | Zero external requests initiated by this script | 🔲 |
| 16.2 | Inspect DevTools → Application → Cookies / LocalStorage / SessionStorage | No new data written by this script | 🔲 |
| 16.3 | Open DevTools → Console with `debugMode: false` | No console output from the script | 🔲 |
| 16.4 | Search source for `fetch`, `XMLHttpRequest`, `eval`, `Function(`, `import(`, `document.cookie` | None present | ✅ (code review) |

---

## 17. Performance

| # | Test | Expected result | Method |
|---|---|---|---|
| 17.1 | Scroll the homepage feed for 2 minutes | No noticeable lag or jank | 🔲 |
| 17.2 | Monitor CPU in DevTools → Performance during scrolling | No unusual CPU spikes from the script | 🔲 |
| 17.3 | Scroll on a mobile device | Smooth; no battery drain anomaly | 🔲 |
| 17.4 | Check for visible flicker when blocked elements appear | No or minimal visible flicker (CSS injection at document-start) | 🔲 |

---

## Reporting a failure

If a test fails, please note:
- Which test number failed
- The YouTube URL at the time
- Whether `debugMode: true` was set (what console output was produced)
- The YouTube version (check the page source for a build ID or date if visible)

Do **not** include watch history, video titles, search queries, usernames, or any personal content in reports.
