# Security and Privacy – TikTok Blocker

This document explains every security and privacy decision made in `tiktok-blocker.user.js`.

---

## Execution scope

The script runs **only** on pages that match `https://www.tiktok.com/*`. It is never loaded on any other website.

The `@noframes` directive prevents the script from running inside `<iframe>` elements embedded on other sites.

---

## Network access

**The script makes zero external network requests.**

- There is no `@connect` directive in the userscript header.
- `@grant none` is used. The script runs in the page's JavaScript context with no extension API access.
- The script does not `fetch()`, `XMLHttpRequest`, `import()`, or use any other network primitive.
- The script does not load any external JavaScript, CSS, fonts, or images.
- You can verify this by opening Firefox DevTools → Network tab and confirming no requests are initiated by this script.

---

## Browser permissions

The script requests no browser permissions beyond the matched URL pattern. It does not request access to:

- Bookmarks, browsing history, clipboard, downloads, geolocation, notifications
- Storage (cookies, localStorage, sessionStorage, IndexedDB)
- Tabs, windows, WebNavigation, or WebRequest APIs

---

## Data access and storage

The script reads **no personal data**:

- It does not read `document.cookie`.
- It does not read `localStorage` or `sessionStorage`.
- It does not read `IndexedDB`.
- It does not read HTTP headers, authentication tokens, or session identifiers.
- It does not read the contents of videos, messages, or comments.
- It does not read usernames or account identifiers.

The script writes **no persistent data**:

- It sets `dataset` attributes (`data-tt-blocker-checked`) on individual DOM elements. These are in-memory only and are discarded when the page is closed.
- The blocked-page overlay is a standard DOM element. It does not persist.

---

## Code safety

- `eval()` is never used.
- `Function()` constructor is never used.
- Dynamic `import()` is never used.
- `innerHTML` assignments in the overlay use only static, author-controlled strings. No user-provided or externally fetched content is ever inserted.
- No obfuscation or minification. The source is fully readable.

---

## Debug mode

When `CONFIG.debugMode` is `true`, the script logs only:

- The current URL path (not the query string)
- Structural labels such as "FYP detected – redirecting to /following" or "Scroll-lock activated"

Debug mode **never** logs:

- Usernames, video content, captions, or hashtags
- Message content
- Authentication tokens, cookies, or any personal information
- Content of DOM elements

Debug mode is **off by default**.

---

## Automatic updates

No `@updateURL` or `@downloadURL` directives are present. The script will never update itself automatically. Update manually by replacing the script content in Violentmonkey.

---

## History API patching

The script wraps `history.pushState` and `history.replaceState` to detect TikTok's single-page navigation. The wrappers call the original functions and then fire a local `CustomEvent('tt-blocker-navigate')`. They do not intercept, modify, or log the arguments passed to the history API.

---

## Blocked-page overlay

The overlay shown on restricted pages (FYP, Explore, LIVE, Shop) is generated entirely from static HTML strings authored in this script. It contains no user data, no trackers, and no external resources. The "Go to Following feed" link is a plain `<a>` tag pointing to `/following`.

---

## Threat model

| Threat | Mitigation |
|---|---|
| Script exfiltrates login credentials | No network access; no cookie/token reads |
| Script reads private DM contents | No DOM content is read or transmitted |
| Script receives a malicious automatic update | No @updateURL / @downloadURL directives |
| Script introduces hidden functionality | Fully readable, unobfuscated source code |
| Script enables third-party tracking | No external resources; no analytics hooks |
| Script is injected into unrelated sites | Restricted to tiktok.com by @match |

---

## Independent verification

1. Read the source from top to bottom – it is intentionally short and well-commented.
2. Open Firefox DevTools → Network tab while the script is active. Confirm no requests are initiated by this script.
3. Open the Console tab. With `debugMode: false`, the script produces no console output.
4. Inspect `localStorage`, `sessionStorage`, and `Cookies` in DevTools Application tab. The script writes nothing to these.
