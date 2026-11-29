# Instagram – Following-Only Feed Blocker

A lightweight, secure, open-source userscript that removes algorithmically recommended content from Instagram while preserving all intentional social interactions.

---

## What it does

| Feature | Behaviour |
|---|---|
| Homepage | Automatically redirects to your Following feed (`?variant=following`) |
| Suggested posts | Hidden |
| Sponsored posts | Hidden where reliably identified |
| Suggested accounts | Hidden |
| Reels discovery feed (`/reels/`) | Blocked; redirected to Following feed |
| Reels nav button | Hidden from sidebar |
| Explore recommendations | Hidden; search bar preserved |
| Individual Reels (permalink, DM, external link) | **Allowed** – full playback, comments, likes |
| Swipe-to-next recommended Reel | Blocked on individual permalink pages |
| Posts from followed accounts | **Allowed** |
| Stories, DMs, profiles, search, notifications | **All preserved** |
| Likes, comments, sharing, saving | **All preserved** |

---

## Installation

### Desktop – Firefox + Violentmonkey

1. Install [Violentmonkey for Firefox](https://addons.mozilla.org/en-US/firefox/addon/violentmonkey/).
2. Click the Violentmonkey icon → **New script**.
3. Delete the placeholder content and paste the full contents of `instagram-blocker.user.js`.
4. Press **Ctrl+S** (or click the save icon) to save.
5. Navigate to `https://www.instagram.com/`. You should be redirected to `https://www.instagram.com/?variant=following`.

### iPhone – Safari + Userscripts

1. Install [Userscripts from the App Store](https://apps.apple.com/app/userscripts/id1463298887).
2. Enable the Safari extension in **Settings → Safari → Extensions → Userscripts → Allow**.
3. Open the Userscripts app and tap **+** → **New script**.
4. Paste the full contents of `instagram-blocker.user.js`.
5. Tap **Save**.
6. Open Safari and navigate to `https://www.instagram.com/`.

> **Note on mobile redirect:** The `?variant=following` URL parameter works in mobile Safari. After the initial redirect you should see only posts from accounts you follow. If the redirect does not work on a particular version of Instagram's mobile web, the script will still hide suggested/sponsored posts and block Reels discovery.

---

## Configuration

Open `instagram-blocker.user.js` and edit the `CONFIG` object near the top of the file. Each feature is independently togglable:

```js
const CONFIG = {
  followingOnlyHomepage:    true,  // Redirect / to ?variant=following
  blockSuggestedPosts:      true,  // Hide "Suggested for you" posts
  blockReelsDiscoveryFeed:  true,  // Block /reels/ and swipe-advance
  hideReelsNavButton:       true,  // Hide the Reels icon in the nav
  blockExploreRecommendations: true, // Hide Explore grid; keep search
  hideSuggestedAccounts:    true,  // Hide "Suggested for you" account panels
  blockSponsoredPosts:      true,  // Hide reliably identified sponsored posts
  allowDirectLinkedReels:   true,  // Allow /reel/XXXX/ permalinks
  allowDMReels:             true,  // Allow Reels opened from Direct Messages
  debugMode:                false, // Enable console logging (non-personal)
};
```

---

## Known limitations

- **Selector fragility:** Instagram frequently updates its frontend build. Selectors based on `aria-label` and semantic HTML (`article`, `header`, `section`) are more stable than class names, but may require updates after major Instagram redesigns. Check [TESTING.md](./TESTING.md) for how to verify functionality.
- **Sponsored post detection:** Instagram does not expose a formal API or stable attribute for sponsored posts. The script looks for visible `"Sponsored"` text near the post header. Sponsored content that uses novel labelling may not be caught.
- **Following feed variant:** `?variant=following` is a client-side hint that Instagram honours on a best-effort basis. If Instagram removes support for this parameter in the future, posts from followed and recommended accounts may be intermixed. The script cannot distinguish them without reading account data, which it deliberately avoids.
- **Reel swipe blocking:** The swipe-to-next mechanism uses intercepted scroll and key events on the video stage (excluding comment lists and inputs). Very rapid gestures or future changes to Instagram's event handling may bypass the lock. This is a best-effort restriction, not a hard block.
- **Explore page:** The Explore grid (`/p/` and `/reel/` tiles) is hidden via `data-ig-blocker-explore="1"` set on `<html>` at `document-start`, preserving the search bar, search results, and `/explore/tags/` pages.

---

## Privacy

The script collects no data whatsoever. See [SECURITY.md](./SECURITY.md) for a full audit.

---

## Licence

MIT. Free to use, modify, and distribute.
