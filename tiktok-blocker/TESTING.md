# Testing – TikTok Blocker

This document lists all test cases, clearly distinguishes tests that have been code-reviewed from tests that **require manual verification by you**, and describes the expected result for each.

> **Important:** The selectors and URL patterns in this script are based on publicly documented TikTok web structure as of late 2025. TikTok updates its frontend frequently. **All test cases below require manual verification in a live browser session.** No live testing has been performed by the script author.

> **Legend**
> - ✅ Logic verified in code review; pattern matches published documentation
> - 🔲 Requires manual verification in a live browser session
> - ⚠️ Known limitation – see notes

---

## Environment requirements

- Firefox (latest stable)
- Violentmonkey extension installed
- A TikTok account with at least a few followed accounts
- At least one TikTok DM thread containing a shared video
- An external TikTok video link (e.g. from a web search)

---

## Test cases

### 1. Homepage / FYP redirect

| # | Test | Expected result | Status |
|---|---|---|---|
| 1.1 | Open `https://www.tiktok.com/` | Redirected to `https://www.tiktok.com/following` | 🔲 |
| 1.2 | Open `https://www.tiktok.com/foryou` directly | Redirected to `/following` | 🔲 |
| 1.3 | Open a locale-prefixed root URL (e.g. `/en/`) | Redirected to `/following` | 🔲 |
| 1.4 | Press the browser Back button after redirect | Returns to whatever page you were on before TikTok | 🔲 |
| 1.5 | Reload `/following` | Stays on Following feed; no redirect loop | 🔲 |

### 2. Following feed

| # | Test | Expected result | Status |
|---|---|---|---|
| 2.1 | Scroll through the Following feed | Videos from followed accounts visible and playable | 🔲 |
| 2.2 | Like, comment, and share a video | All interactions work normally | 🔲 |
| 2.3 | Scroll down continuously in the Following feed | Videos advance normally (scroll-lock is NOT active here) | 🔲 |

### 3. Navigation sidebar items

| # | Test | Expected result | Status |
|---|---|---|---|
| 3.1 | Look for a "For You" link in the sidebar | Should be hidden | 🔲 |
| 3.2 | Look for a "LIVE" link in the sidebar | Should be hidden | 🔲 |
| 3.3 | Look for an "Explore" link in the sidebar | Should be hidden | 🔲 |
| 3.4 | Look for a "Shop" link in the sidebar | Should be hidden | 🔲 |
| 3.5 | Confirm "Following", "Messages", "Profile", "Notifications" links are visible | Should be visible | 🔲 |

> ⚠️ **3.1–3.4:** These hide links via `href` attribute and `data-e2e` selectors. If TikTok changes its navigation link structure, these items may remain visible. Check the README Known Limitations section.

### 4. Blocked pages

| # | Test | Expected result | Status |
|---|---|---|---|
| 4.1 | Navigate to `https://www.tiktok.com/explore` | Blocked overlay shown with "Go to Following feed" button | 🔲 |
| 4.2 | Navigate to `https://www.tiktok.com/live` | Blocked overlay shown | 🔲 |
| 4.3 | Navigate to `https://www.tiktok.com/shop` | Blocked overlay shown | 🔲 |
| 4.4 | Click "Go to Following feed" on the overlay | Navigates to `/following` | 🔲 |

### 5. Individual video permalink (external link / search result)

| # | Test | Expected result | Status |
|---|---|---|---|
| 5.1 | Open a TikTok video from an external link (e.g. `tiktok.com/@user/video/123`) | Video plays normally with full controls | 🔲 |
| 5.2 | After the video ends, try scrolling/wheeling down | Scroll-lock prevents advancing to next recommended video | 🔲 |
| 5.3 | Try pressing ArrowDown or PageDown while the player is focused | Scroll-lock prevents advancing | 🔲 |
| 5.4 | Confirm that comments below the video are still scrollable | Comments scroll normally | 🔲 |

> ⚠️ **5.2–5.3:** Scroll-lock is best-effort via event interception. It may be bypassed by very rapid gestures or future TikTok event handling changes.

### 6. Video opened from DM

| # | Test | Expected result | Status |
|---|---|---|---|
| 6.1 | Open a video link shared in a DM | Video plays normally | 🔲 |
| 6.2 | Try scrolling to the next video after the DM video | Scroll-lock is active; next video does not load | 🔲 |

### 7. Video opened from creator profile

| # | Test | Expected result | Status |
|---|---|---|---|
| 7.1 | Open `/@username` profile page | Profile loads normally | 🔲 |
| 7.2 | Click a video on the profile page | Video plays normally | 🔲 |
| 7.3 | Try scrolling to next video after profile video | Scroll-lock is active | 🔲 |

### 8. Search

| # | Test | Expected result | Status |
|---|---|---|---|
| 8.1 | Use the search bar to find an account | Search results display normally | 🔲 |
| 8.2 | Click a search result (account profile) | Profile page loads normally | 🔲 |

### 9. Direct Messages

| # | Test | Expected result | Status |
|---|---|---|---|
| 9.1 | Open `/messages` or `/inbox` | Message threads load normally | 🔲 |
| 9.2 | Send a message | Message sends normally | 🔲 |

### 10. Sponsored content

| # | Test | Expected result | Status |
|---|---|---|---|
| 10.1 | Scroll the Following feed | Promoted/sponsored video cards should be hidden | 🔲 |

> ⚠️ **10.1:** Sponsored detection relies on `data-e2e="video-sponsored-label"`. Not all ad formats use this attribute. Undetected ads may still appear.

### 11. Suggested accounts

| # | Test | Expected result | Status |
|---|---|---|---|
| 11.1 | Scroll the Following feed | No "Suggested accounts" panel should appear | 🔲 |

### 12. SPA navigation and browser history

| # | Test | Expected result | Status |
|---|---|---|---|
| 12.1 | Navigate between multiple pages | Each page loads correctly without JS errors | 🔲 |
| 12.2 | Press Back and Forward buttons | Browser history works as expected | 🔲 |
| 12.3 | Reload any page | Page reloads correctly | 🔲 |

### 13. Security / network audit

| # | Test | Expected result | Status |
|---|---|---|---|
| 13.1 | Open DevTools → Network, filter by initiator | Zero external requests from this script | 🔲 |
| 13.2 | Inspect DevTools → Application → Cookies / LocalStorage | No new data written by the script | 🔲 |
| 13.3 | Open DevTools → Console with `debugMode: false` | No console output from the script | 🔲 |

### 14. Performance

| # | Test | Expected result | Status |
|---|---|---|---|
| 14.1 | Scroll the Following feed for 2 minutes | No noticeable lag or jank | 🔲 |
| 14.2 | Monitor CPU in DevTools → Performance | No unusual spikes from this script | 🔲 |
| 14.3 | Check for visible flicker when blocked overlays appear | Minimal flicker expected (overlay shown after DOM ready) | 🔲 |

---

## If a selector stops working

TikTok updates its frontend frequently. If a blocked element starts appearing again:

1. Enable `debugMode: true` in `CONFIG` to see diagnostic output.
2. Right-click the unwanted element in the browser → Inspect.
3. Look for `data-e2e` attributes or stable `href` attributes on the element or its ancestors.
4. Update the relevant CSS selector or JS check in `tiktok-blocker.user.js`.

Do **not** use dynamically generated CSS class names (those that look like `css-1abc2de`) as they change with every TikTok deployment.
