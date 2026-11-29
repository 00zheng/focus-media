# Security and Privacy – Instagram Blocker

This document explains every security and privacy decision made in `instagram-blocker.user.js` so you can audit the script independently.

---

## Execution scope

The script runs **only** on pages that match `https://www.instagram.com/*` and `https://instagram.com/*`. It is never loaded on any other website.

The `@noframes` directive prevents the script from running inside `<iframe>` elements embedded on other sites.

---

## Network access

**The script makes zero external network requests.**

- There is no `@connect` directive in the userscript header, so Violentmonkey will not grant network permissions.
- `@grant none` is used, which runs the script in the page's own JavaScript context rather than a privileged sandbox context. This is intentional: the script does not need any browser extension APIs.
- The script does not `fetch()`, `XMLHttpRequest`, `import()`, or use any other network primitive.
- The script does not load any external JavaScript, CSS, fonts, or images.
- You can verify this by opening Firefox DevTools → Network tab, filtering by the initiator, and confirming no requests originate from this script.

---

## Browser permissions

The script requests no browser permissions beyond the matched URL pattern. It does not request access to:

- Bookmarks
- Browsing history
- Clipboard
- Downloads
- Geolocation
- Notifications
- Storage (cookies, localStorage, sessionStorage, IndexedDB)
- Tabs or windows
- WebNavigation or WebRequest APIs

---

## Data access and storage

The script reads **no personal data**:

- It does not read `document.cookie`.
- It does not read `localStorage` or `sessionStorage`.
- It does not read `IndexedDB`.
- It does not read HTTP headers, authentication tokens, or session identifiers.
- It does not read the contents of posts, messages, or comments.
- It does not read usernames or account identifiers.
- It does not read passwords or credentials.

The script writes **no persistent data**:

- It sets `dataset` attributes (`data-ig-blocker-hidden`) on individual DOM elements. These attributes live in the in-memory DOM only and are discarded when the page is closed.
- It sets attributes (`data-ig-blocker-explore`, `data-ig-blocker-suggested-people`) on `<html>` used to trigger CSS rules on Explore/Suggested pages. These are in-memory only and cleared on navigation away.

---

## Code safety

- `eval()` is never used.
- `Function()` constructor is never used.
- Dynamic `import()` is never used.
- `innerHTML` assignments do not include any user-provided or externally fetched content.
- All string literals in the script are static and author-controlled.
- No obfuscation or minification is used. The source is fully readable.

---

## Debug mode

When `CONFIG.debugMode` is `true`, the script logs diagnostic messages to the browser console using `console.log`. These messages include only:

- The current URL path (never the query string, which could contain session-related parameters)
- Structural labels such as "Reels discovery feed blocked" or "MutationObserver started"

Debug mode **never** logs:

- Usernames or account identifiers
- Post content, captions, or hashtags
- Message content
- Authentication tokens or cookies
- Any content of DOM elements

Debug mode is **off by default**.

---

## Automatic updates

The userscript header does **not** include `@updateURL` or `@downloadURL` directives. The script will not update itself automatically. You must update it manually by replacing the script content in your userscript manager.

This is intentional: automatic updates from a remote server would allow the introduction of malicious code without your knowledge.

---

## History API patching

The script wraps `history.pushState` and `history.replaceState` to detect Instagram's single-page navigation. This is standard practice for userscripts targeting SPAs and does not expose any data to external parties. The wrappers call the original functions and then fire a local `CustomEvent`; they do not intercept or modify the arguments passed to the history API.

---

## Threat model

| Threat | Mitigation |
|---|---|
| Script exfiltrates login credentials | No network access; no cookie/token reads |
| Script reads private messages | No DOM content is read or transmitted |
| Script receives a malicious automatic update | No @updateURL / @downloadURL directives |
| Script introduces hidden functionality | Fully readable, unobfuscated source code |
| Script enables third-party tracking | No external resources; no analytics hooks |
| Script is injected into unrelated sites | Restricted to instagram.com by @match |

---

## Independent verification

To verify the script's behaviour independently:

1. Read the source from top to bottom – it is intentionally short and well-commented.
2. Open Firefox DevTools → Network tab while the script is active. Filter by "JS" and "XHR/Fetch". Confirm no requests originate from this script.
3. Open the Console tab. With `debugMode: false` (the default), the script produces no console output.
4. Inspect `localStorage`, `sessionStorage`, and `Cookies` in DevTools Application tab before and after a session. The script does not write to any of these.
