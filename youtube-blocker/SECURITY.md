# Security and Privacy – YouTube Blocker

This document explains every security and privacy decision made in `youtube-blocker.user.js` so you can audit the script independently.

---

## Execution scope

The script runs **only** on pages that match:
- `https://www.youtube.com/*`
- `https://m.youtube.com/*`

It is never loaded on any other website.

The `@noframes` directive prevents the script from running inside `<iframe>` elements embedded on other sites (e.g. YouTube embeds on news articles or blogs).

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

The script requests no browser permissions beyond the matched URL patterns. It does not request access to:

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
- It does not read the contents of videos, comments, or search queries.
- It does not read usernames or account identifiers.
- It does not read passwords or credentials.
- It does not read watch history.

The script writes **no persistent data**:

- It sets `dataset.ytBlockerHidden` on individual DOM elements. This attribute lives in the in-memory DOM only and is discarded when the page is closed or navigated away from.
- It tracks `STATE.shortsRedirectVideoId` as an in-memory JavaScript variable. This variable is never written to cookies, localStorage, sessionStorage, or any other persistent store. It is reset on navigation.
- The `style` element injected by `injectBaseCSS()` is a standard DOM node with no external references.

---

## Code safety

- `eval()` is never used.
- `Function()` constructor is never used.
- Dynamic `import()` is never used.
- `innerHTML` assignments do not include any user-provided or externally fetched content.
- All string literals in the script are static and author-controlled.
- No obfuscation or minification is used. The source is fully readable.

---

## Shorts redirect implementation

When `redirectShortsLinks` is enabled, the script uses `location.replace()` to redirect a `/shorts/VIDEO_ID` URL to `/watch?v=VIDEO_ID`. This:

- Does **not** read any page content or make any external third-party requests (it simply navigates to YouTube's standard `/watch` route).
- Does **not** access session state, cookies, or tokens.
- Operates solely on `window.location.pathname` and `window.location.search`, which the script already has access to by virtue of running on the matched domain.

Loop prevention is implemented using an in-memory variable (`STATE.shortsRedirectVideoId`) that records the last redirected video ID. This variable is never transmitted anywhere and is reset on navigation.

---

## Debug mode

When `CONFIG.debugMode` is `true`, the script logs diagnostic messages to the browser console using `console.log`. These messages include only:

- The current URL path (e.g. `/watch`, `/shorts`)
- Structural labels such as "Shorts feed blocked" or "MutationObserver started"
- Boolean values such as "mobile: true"

Debug mode **never** logs:

- Usernames or account identifiers
- Video titles, descriptions, or captions
- Search query text
- Authentication tokens or cookies
- Any content of DOM elements (only their tag names or structural properties)

Debug mode is **off by default**.

---

## Automatic updates

The userscript header does **not** include `@updateURL` or `@downloadURL` directives. The script will not update itself automatically. You must update it manually by replacing the script content in your userscript manager.

This is intentional: automatic updates from a remote server would allow the introduction of malicious code without your knowledge.

---

## History API patching

The script wraps `history.pushState` and `history.replaceState` to detect YouTube's single-page navigation. This is standard practice for userscripts targeting SPAs and does not expose any data to external parties. The wrappers call the original functions and then fire a local `Event`; they do not intercept or modify the arguments passed to the history API.

The script also listens to YouTube's native `yt-navigate-finish` event, which YouTube dispatches internally when an SPA transition completes. This event is consumed but no data from it is read or transmitted.

---

## Threat model

| Threat | Mitigation |
|---|---|
| Script exfiltrates login credentials | No network access; no cookie/token reads |
| Script reads watch history or video titles | No DOM content is read or transmitted |
| Script receives a malicious automatic update | No `@updateURL` / `@downloadURL` directives |
| Script introduces hidden functionality | Fully readable, unobfuscated source code |
| Script enables third-party tracking | No external resources; no analytics hooks |
| Script is injected into unrelated sites | Restricted to youtube.com / m.youtube.com by `@match` |
| Script creates a redirect loop | In-memory video ID tracker; `replaceState` avoids history stack buildup |
| Script breaks YouTube account functionality | No account APIs touched; no form submissions; no cookie access |

---

## Independent verification

To verify the script's behaviour independently:

1. Read the source from top to bottom – it is intentionally short and well-commented.
2. Open Firefox DevTools → Network tab while the script is active. Filter by "JS" and "XHR/Fetch". Confirm no requests originate from this script.
3. Open the Console tab. With `debugMode: false` (the default), the script produces no console output.
4. Inspect `localStorage`, `sessionStorage`, and `Cookies` in DevTools Application tab before and after a session. The script does not write to any of these.
5. Search the source for `fetch`, `XMLHttpRequest`, `eval`, `Function(`, `import(`, `document.cookie`, `localStorage`, `sessionStorage`. None of these appear.
