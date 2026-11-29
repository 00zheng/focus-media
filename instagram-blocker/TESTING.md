# Testing – Instagram Blocker

This document lists all test cases, distinguishes tests that have been **manually verified** from tests that **require manual verification by you**, and describes the expected result for each.

> **Legend**
> - ✅ Implemented and logic verified in code review
> - 🔲 Requires manual verification in a live browser session
> - ⚠️ Known limitation – see notes

---

## Environment requirements

- Firefox (latest stable) with Violentmonkey installed
- Safari on iOS (latest) with Userscripts extension installed and enabled
- An Instagram account with at least a few followed accounts
- At least one Instagram DM thread containing a shared Reel

---

## Test cases

### 1. Homepage redirect

| # | Test | Expected result | Status |
|---|---|---|---|
| 1.1 | Open `https://www.instagram.com/` on desktop | Automatically redirected to `https://www.instagram.com/?variant=following` | 🔲 |
| 1.2 | Open `https://www.instagram.com/` on iPhone Safari | Automatically redirected to `?variant=following` | 🔲 |
| 1.3 | Press the browser Back button after redirect | Returns to whatever page you were on before Instagram | 🔲 |
| 1.4 | Reload the Following feed page | Remains on `?variant=following` without infinite redirect loop | 🔲 |
| 1.5 | Navigate away from Instagram and return | Homepage redirect fires again | 🔲 |

### 2. Posts from followed accounts

| # | Test | Expected result | Status |
|---|---|---|---|
| 2.1 | Scroll the Following feed | Posts from followed accounts are visible and fully functional | 🔲 |
| 2.2 | Like, comment, and share a post | All interactions work normally | 🔲 |
| 2.3 | Save a post | Save button works normally | 🔲 |

### 3. Suggested and sponsored post filtering

| # | Test | Expected result | Status |
|---|---|---|---|
| 3.1 | Scroll past the last post from a followed account | No "Suggested for you" posts appear below | 🔲 |
| 3.2 | Look for posts labelled "Suggested for you" | These are hidden | 🔲 |
| 3.3 | Look for posts labelled "Sponsored" | These are hidden | 🔲 |

> ⚠️ **3.3 limitation:** Sponsored detection relies on visible "Sponsored" text. Instagram may change this label or render it in a way that is not detectable. If a sponsored post appears, it means detection failed for that variant.

### 4. Reels discovery feed

| # | Test | Expected result | Status |
|---|---|---|---|
| 4.1 | Navigate to `https://www.instagram.com/reels/` | Blocked; redirected to Following feed | 🔲 |
| 4.2 | Click the Reels button in the Instagram navigation bar | The Reels nav button should be hidden | 🔲 |

### 5. Individual Reels (following / permalink / DM / external link)

| # | Test | Expected result | Status |
|---|---|---|---|
| 5.1 | Click a Reel from a followed account in the Following feed | Reel plays normally with full controls | 🔲 |
| 5.2 | Open a Reel via a direct external link (e.g. `instagram.com/reel/XXXXX/`) | Reel plays normally | 🔲 |
| 5.3 | Click a Reel shared in a DM | Reel plays normally | 🔲 |
| 5.4 | While watching an individual Reel, try scrolling/swiping to the next Reel | Scroll is intercepted; next Reel does not load | 🔲 |
| 5.5 | Confirm that comments below the Reel are still scrollable | Yes – scroll only blocked in player container | 🔲 |

> ⚠️ **5.4 limitation:** The scroll-lock is event-based and best-effort. Very fast gestures or future changes to Instagram's event handling may allow an advance. This is a mitigation, not a hard block.

### 6. Explore page

| # | Test | Expected result | Status |
|---|---|---|---|
| 6.1 | Navigate to `https://www.instagram.com/explore/` | Recommendation grid is hidden | 🔲 |
| 6.2 | Use the search bar on the Explore page | Search input remains functional | 🔲 |
| 6.3 | Search for an account by name | Results display normally | 🔲 |

### 7. Suggested accounts

| # | Test | Expected result | Status |
|---|---|---|---|
| 7.1 | Scroll the Following feed | No "Suggested accounts" panel appears | 🔲 |

### 8. Stories

| # | Test | Expected result | Status |
|---|---|---|---|
| 8.1 | View Stories at the top of the Following feed | Stories tray is visible and functional | 🔲 |
| 8.2 | Tap a Story and watch it | Playback and navigation work normally | 🔲 |

### 9. Direct Messages

| # | Test | Expected result | Status |
|---|---|---|---|
| 9.1 | Open the DMs inbox | Message threads load normally | 🔲 |
| 9.2 | Send a message | Message sends normally | 🔲 |
| 9.3 | Receive a message | Message appears normally | 🔲 |

### 10. Account profiles

| # | Test | Expected result | Status |
|---|---|---|---|
| 10.1 | Open a followed account's profile | Profile page loads normally | 🔲 |
| 10.2 | View a Reel from a profile grid | Reel plays normally | 🔲 |

### 11. Notifications

| # | Test | Expected result | Status |
|---|---|---|---|
| 11.1 | Open the Notifications panel | Notifications load normally | 🔲 |

### 12. Saving posts

| # | Test | Expected result | Status |
|---|---|---|---|
| 12.1 | Open Saved posts | Collection loads normally | 🔲 |

### 13. Creating posts

| # | Test | Expected result | Status |
|---|---|---|---|
| 13.1 | Click the Create/+ button | Post creation flow opens normally | 🔲 |

### 14. SPA navigation and browser history

| # | Test | Expected result | Status |
|---|---|---|---|
| 14.1 | Navigate between multiple pages | Each page loads correctly without errors | 🔲 |
| 14.2 | Press Back and Forward buttons | Browser history works as expected | 🔲 |
| 14.3 | Reload any page | Page reloads correctly without JS errors | 🔲 |

### 15. Security / network audit

| # | Test | Expected result | Status |
|---|---|---|---|
| 15.1 | Open DevTools → Network, filter by initiator = userscript | Zero external requests initiated by the script | 🔲 |
| 15.2 | Inspect DevTools → Application → Cookies / LocalStorage | No new data written by the script | 🔲 |
| 15.3 | Open DevTools → Console with `debugMode: false` | No console output from the script | 🔲 |

### 16. Performance

| # | Test | Expected result | Status |
|---|---|---|---|
| 16.1 | Scroll the Following feed for 2 minutes | No noticeable lag or jank | 🔲 |
| 16.2 | Monitor CPU usage in DevTools → Performance | No unusual CPU spikes from the script | 🔲 |
| 16.3 | Check for visible flicker when blocked elements appear | No or minimal visible flicker | 🔲 |

---

## Reporting a failure

If a test fails, please note:
- Which test number failed
- The URL at the time
- Whether the script's `debugMode` is `true` (what console output was produced)
- The Instagram web version (check the page source for a build number if visible)

Do **not** include any personal content, usernames, or message text in reports.
