// ==UserScript==
// @name         YouTube – Shorts Blocker
// @namespace    https://github.com/local/youtube-blocker
// @version      1.1.0
// @description  Removes YouTube Shorts discovery surfaces while preserving all regular video functionality. Blocks Shorts shelves, navigation, the dedicated feed, and auto-progression into Shorts. Redirects individually shared Shorts links to the standard video player.
// @author       local
// @license      MIT
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==

/*
 * SECURITY NOTICE
 * ---------------
 * This script runs entirely locally on your device.
 * It makes NO external network requests.
 * It uses NO external libraries or remote scripts.
 * It reads NO cookies, tokens, or passwords.
 * It stores NO personal information.
 * It performs NO account actions on your behalf.
 * It has NO analytics or tracking.
 * eval() and dynamic code execution are never used.
 *
 * Full audit: see SECURITY.md in the youtube-blocker folder.
 */

(function () {
  'use strict';

  // Prevent double-initialisation if injected more than once
  if (window.__ytBlockerInitialized) return;
  window.__ytBlockerInitialized = true;

  // ─────────────────────────────────────────────────────────────────────────────
  // CONFIGURATION
  // Core Shorts blocking is always on. Optional distraction controls below are
  // independently togglable. Set to false to disable any feature.
  // ─────────────────────────────────────────────────────────────────────────────
  const CONFIG = {
    // ── Core Shorts blocking (required for primary objective) ──────────────────

    // Hide all Shorts shelves, carousels, and individual Shorts items in feeds
    blockShortsInFeeds: true,

    // Hide Shorts navigation entries in desktop sidebar and mobile bottom bar
    hideShortsNavButton: true,

    // Block the dedicated Shorts discovery feed (/shorts without a video ID)
    blockShortsFeed: true,

    // Redirect individually shared Short links (/shorts/VIDEO_ID) to the
    // standard video player (/watch?v=VIDEO_ID). Set false to leave them as-is.
    redirectShortsLinks: true,

    // Hide the Shorts tab on channel pages
    hideShortsChannelTab: true,

    // ── Optional distraction controls (disabled by default) ───────────────────

    // Redirect the YouTube homepage (/) to the Subscriptions feed (/feed/subscriptions)
    subscriptionsAsHomepage: false,

    // Hide the sidebar "Up next" / related-video recommendations on watch pages
    hideSidebarRecommendations: false,

    // Hide end-screen video recommendation cards (the clickable overlays at video end)
    hideEndScreenRecommendations: false,

    // Disable autoplay (best-effort: clicks the Autoplay toggle when found ON)
    disableAutoplay: false,

    // Hide Trending and Explore sections from the homepage shelf
    hideTrendingAndExplore: false,

    // Hide promoted / sponsored video cards where reliably identifiable
    hideSponsoredCards: false,

    // ── App banners (mobile) ───────────────────────────────────────────────────

    // Hide the "Get the app" / "Open in app" banner on m.youtube.com
    hideAppBanners: true,

    // ── Diagnostic ─────────────────────────────────────────────────────────────

    // Print non-personal diagnostic information to the browser console.
    // WARNING: Never logs video titles, usernames, or watch history.
    debugMode: false,
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // INTERNAL STATE  (never persisted, never transmitted)
  // ─────────────────────────────────────────────────────────────────────────────
  const STATE = {
    lastUrl: location.href,
    redirectInProgress: false,
    observerActive: false,
    autoplayDisabled: false,
    cameFromShortsFeed: false,
    shortsRedirectVideoId: null,
  };

  const IS_MOBILE = location.hostname === 'm.youtube.com';
  const SUPPORTS_HAS =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('selector(:has(*))');

  let baseStyleElement = null;
  let rafFlushScheduled = false;
  const pendingAddedRoots = new Set();

  // ─────────────────────────────────────────────────────────────────────────────
  // UTILITY HELPERS
  // ─────────────────────────────────────────────────────────────────────────────

  /** Cheap debug logger – outputs only structural/diagnostic data, never content. */
  function dbg(...args) {
    if (CONFIG.debugMode) {
      console.log('[YT-Blocker]', ...args);
    }
  }

  function safePathname(urlStr) {
    try {
      return new URL(urlStr, location.origin).pathname;
    } catch {
      return '';
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // URL PATTERN HELPERS
  // All classification is based on window.location only – no network calls.
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Returns the video ID when the current URL is an individually shared Short
   * (/shorts/VIDEO_ID), or null otherwise.
   * Does NOT match the bare /shorts feed (no ID).
   */
  function getShortsVideoId(pathname = location.pathname) {
    const match = pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)\/?$/);
    return match ? match[1] : null;
  }

  /**
   * Returns true when the current URL is the dedicated Shorts discovery feed
   * (/shorts with no video ID).
   */
  function isShortsFeed(pathname = location.pathname) {
    return /^\/shorts\/?$/.test(pathname);
  }

  /** Returns true when the current URL is the regular YouTube homepage. */
  function isHomepage(pathname = location.pathname) {
    return pathname === '/' || pathname === '';
  }

  /** Returns true when on a standard video watch page (/watch). */
  function isWatchPage(pathname = location.pathname) {
    return pathname === '/watch';
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CSS INJECTION
  // Applied once at document-start for zero-flicker hiding.
  // Uses semantic selectors, href attributes, and YouTube's Polymer / ViewModel
  // element names. Avoids obfuscated or build-specific class names.
  // ─────────────────────────────────────────────────────────────────────────────

  function buildBaseCSS() {
    return /* css */`

      /* ═══════════════════════════════════════════════════════════════════════
         DESKTOP (www.youtube.com) – Shorts blocking
         ═══════════════════════════════════════════════════════════════════════ */

      /* ── Shorts shelves on homepage, subscriptions, search, and channels ── */
      ${CONFIG.blockShortsInFeeds ? `
        ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
        ytd-rich-section-renderer:has(ytd-reel-shelf-renderer),
        ytd-rich-section-renderer:has(grid-shelf-view-model:has(a[href^="/shorts/"])),
        ytd-rich-shelf-renderer[is-shorts],
        ytd-reel-shelf-renderer,
        ytd-shelf-renderer:has(ytd-reel-shelf-renderer),
        ytd-shelf-renderer:has(ytm-shorts-lockup-view-model),
        ytd-shelf-renderer:has(ytm-shorts-lockup-view-model-v2),
        grid-shelf-view-model:has(ytm-shorts-lockup-view-model),
        grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2),
        grid-shelf-view-model:has(a[href^="/shorts/"]) {
          display: none !important;
        }
      ` : ''}

      /* ── Individual Shorts items in feeds, search results, and watch sidebar ── */
      /* Scoped strictly to /shorts/ URLs and SHORTS view models so regular
         short-duration /watch?v= videos are never hidden. */
      ${CONFIG.blockShortsInFeeds ? `
        ytd-rich-item-renderer:has(a[href^="/shorts/"]),
        ytd-video-renderer:has(a[href^="/shorts/"]),
        ytd-grid-video-renderer:has(a[href^="/shorts/"]),
        ytd-compact-video-renderer:has(a[href^="/shorts/"]),
        yt-lockup-view-model:has(a[href^="/shorts/"]),
        ytm-shorts-lockup-view-model,
        ytm-shorts-lockup-view-model-v2,
        [overlay-style="SHORTS"] {
          display: none !important;
        }
      ` : ''}

      /* ── Desktop left sidebar & mini-guide navigation entries for Shorts ── */
      ${CONFIG.hideShortsNavButton ? `
        ytd-guide-entry-renderer:has(a[title="Shorts"]),
        ytd-guide-entry-renderer:has(a[href="/shorts"]),
        ytd-guide-entry-renderer:has(a[href^="/shorts/"]),
        ytd-mini-guide-entry-renderer[aria-label="Shorts"],
        ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),
        ytd-mini-guide-entry-renderer:has(a[href="/shorts"]),
        ytd-mini-guide-entry-renderer:has(a[href^="/shorts/"]) {
          display: none !important;
        }
      ` : ''}

      /* ── Shorts tab on channel pages (desktop & mobile) ── */
      ${CONFIG.hideShortsChannelTab ? `
        yt-tab-shape[tab-title="Shorts"],
        tp-yt-paper-tab:has([title="Shorts"]),
        ytd-tab-renderer:has(yt-tab-shape[tab-title="Shorts"]),
        yt-tab-shape:has(a[href$="/shorts"]),
        a[role="tab"][href$="/shorts"] {
          display: none !important;
        }
      ` : ''}

      /* ── Sidebar watch-page recommendations (optional) ── */
      ${CONFIG.hideSidebarRecommendations ? `
        #secondary #related,
        ytd-watch-next-secondary-results-renderer {
          display: none !important;
        }
      ` : ''}

      /* ── End-screen overlays (optional) ── */
      ${CONFIG.hideEndScreenRecommendations ? `
        .ytp-endscreen-content,
        .videowall-endscreen {
          display: none !important;
        }
      ` : ''}

      /* ── Trending / Explore sections on homepage (optional) ── */
      ${CONFIG.hideTrendingAndExplore ? `
        ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-trending]),
        ytd-rich-shelf-renderer[is-trending],
        ytd-browse-feed-actions-renderer {
          display: none !important;
        }
      ` : ''}

      /* ── Sponsored / promoted cards (optional) ── */
      ${CONFIG.hideSponsoredCards ? `
        ytd-search-pyv-renderer,
        ytd-display-ad-renderer,
        ytd-rich-item-renderer:has([data-is-ad-banner="true"]),
        ytd-promoted-sparkles-web-renderer,
        ytd-promoted-video-renderer {
          display: none !important;
        }
      ` : ''}

      /* ═══════════════════════════════════════════════════════════════════════
         MOBILE (m.youtube.com) – Shorts blocking
         ═══════════════════════════════════════════════════════════════════════ */

      ${CONFIG.blockShortsInFeeds ? `
        ytm-reel-shelf-renderer,
        ytm-rich-section-renderer:has(ytm-reel-shelf-renderer),
        ytm-rich-section-renderer:has(grid-shelf-view-model:has(a[href^="/shorts/"])),
        ytm-item-section-renderer:has(> ytm-reel-shelf-renderer),
        ytm-video-with-context-renderer:has([data-style="SHORTS"]),
        ytm-rich-item-renderer:has(a[href^="/shorts/"]),
        ytm-video-with-context-renderer:has(a[href^="/shorts/"]),
        ytm-compact-video-renderer:has(a[href^="/shorts/"]) {
          display: none !important;
        }
      ` : ''}

      /* ── Mobile bottom navigation bar Shorts tab ── */
      ${CONFIG.hideShortsNavButton ? `
        ytm-pivot-bar-item-renderer:has(.pivot-shorts),
        ytm-pivot-bar-item-renderer:has([aria-label="Shorts"]),
        ytm-pivot-bar-item-renderer:has(a[href="/shorts"]),
        ytm-pivot-bar-item-renderer:has(a[href^="/shorts/"]),
        c3-material-button:has([aria-label="Shorts"]) {
          display: none !important;
        }
      ` : ''}

      /* ── Mobile app install / open-in-app banners ── */
      ${CONFIG.hideAppBanners ? `
        ytm-app-install-sheet-renderer,
        .mobile-topbar-header-app-installment,
        c3-banner,
        .ytp-ad-overlay-slot,
        .ytm-get-app-banner {
          display: none !important;
        }
      ` : ''}

      /* ── Mobile sidebar / end-screen (optional) ── */
      ${CONFIG.hideSidebarRecommendations ? `
        ytm-slim-video-metadata-section-renderer ytm-compact-video-renderer,
        ytm-item-section-renderer[section-identifier="related-items"] {
          display: none !important;
        }
      ` : ''}

      ${CONFIG.hideEndScreenRecommendations ? `
        .ytp-endscreen-content {
          display: none !important;
        }
      ` : ''}

    `;
  }

  function ensureBaseCSS() {
    if (baseStyleElement && baseStyleElement.isConnected) return;

    if (!baseStyleElement) {
      baseStyleElement = document.createElement('style');
      baseStyleElement.id = 'yt-blocker-base-css';
      baseStyleElement.textContent = buildBaseCSS();
    }

    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(baseStyleElement);
      dbg('Base CSS injected (mobile:', IS_MOBILE, ')');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SHORTS FEED BLOCKER & REDIRECTS
  // Uses location.replace() so YouTube loads the target page cleanly in the
  // standard player/feed without leaving /shorts/ in browser history.
  // ─────────────────────────────────────────────────────────────────────────────

  function getHomeDestination() {
    return CONFIG.subscriptionsAsHomepage ? '/feed/subscriptions' : '/';
  }

  function handleShortsFeed() {
    if (!CONFIG.blockShortsFeed) return;
    if (!isShortsFeed()) return;
    if (STATE.redirectInProgress) return;

    STATE.redirectInProgress = true;
    dbg('Dedicated Shorts feed detected – redirecting');
    location.replace(getHomeDestination());
  }

  function handleShortsRedirect() {
    const videoId = getShortsVideoId();
    if (!videoId) return;

    // If YouTube transitioned from /shorts -> /shorts/ID before our redirect fired,
    // block the feed progression rather than opening an unrequested random Short.
    if (CONFIG.blockShortsFeed && STATE.cameFromShortsFeed && !STATE.redirectInProgress) {
      STATE.redirectInProgress = true;
      dbg('Blocked /shorts feed auto-redirect to random Short');
      location.replace(getHomeDestination());
      return;
    }

    if (!CONFIG.redirectShortsLinks) return;
    if (STATE.redirectInProgress) return;

    if (STATE.shortsRedirectVideoId === videoId) {
      dbg('Short redirect skipped – already redirected this video ID:', videoId);
      return;
    }

    STATE.redirectInProgress = true;
    STATE.shortsRedirectVideoId = videoId;
    dbg('Redirecting /shorts/ to /watch for video ID:', videoId);

    const watchUrl = new URL(location.href);
    watchUrl.pathname = '/watch';
    watchUrl.searchParams.set('v', videoId);
    watchUrl.searchParams.delete('feature');

    location.replace(watchUrl.toString());
  }

  function handleHomepageRedirect() {
    if (!CONFIG.subscriptionsAsHomepage) return;
    if (!isHomepage()) return;
    if (STATE.redirectInProgress) return;

    STATE.redirectInProgress = true;
    dbg('Homepage redirect to Subscriptions feed');
    location.replace('/feed/subscriptions');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // AUTOPLAY DISABLER (optional)
  // ─────────────────────────────────────────────────────────────────────────────

  function tryDisableAutoplay(root = document) {
    if (!CONFIG.disableAutoplay) return;
    if (STATE.autoplayDisabled) return;
    if (!isWatchPage()) return;
    if (!root || !root.querySelector) return;

    const btn = root.querySelector(
      '.ytp-autonav-toggle-button[aria-checked="true"], ' +
      'button[data-tooltip-target-id="ytp-autonav-toggle-button"][aria-checked="true"]'
    );

    if (btn) {
      btn.click();
      STATE.autoplayDisabled = true;
      dbg('Autoplay disabled');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // LEGACY FALLBACK DOM FILTER (only active if CSS :has() is unsupported)
  // Modern Firefox (121+) and iOS Safari (15.4+) handle all Shorts hiding via
  // pure CSS with zero JavaScript DOM scanning.
  // ─────────────────────────────────────────────────────────────────────────────

  const FALLBACK_SHORTS_CONTAINERS = IS_MOBILE
    ? [
        'ytm-reel-shelf-renderer',
        'ytm-shorts-lockup-view-model',
        'ytm-shorts-lockup-view-model-v2',
        'ytm-rich-item-renderer',
        'ytm-video-with-context-renderer',
        'ytm-compact-video-renderer',
      ].join(',')
    : [
        'ytd-reel-shelf-renderer',
        'ytd-rich-shelf-renderer[is-shorts]',
        'ytd-rich-item-renderer',
        'ytd-video-renderer',
        'ytd-grid-video-renderer',
        'ytd-compact-video-renderer',
        'yt-lockup-view-model',
        'grid-shelf-view-model',
        'ytm-shorts-lockup-view-model',
        'ytm-shorts-lockup-view-model-v2',
      ].join(',');

  function hideElement(el) {
    if (!el || el.dataset.ytBlockerHidden) return;
    el.dataset.ytBlockerHidden = '1';
    el.style.setProperty('display', 'none', 'important');
  }

  function evaluateFallbackRoot(root) {
    if (SUPPORTS_HAS || !CONFIG.blockShortsInFeeds) return;
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return;

    const candidates = [];
    if (root.matches && root.matches(FALLBACK_SHORTS_CONTAINERS)) {
      candidates.push(root);
    }
    if (root.querySelectorAll) {
      root.querySelectorAll(FALLBACK_SHORTS_CONTAINERS).forEach((el) => candidates.push(el));
    }

    for (const el of candidates) {
      if (el.dataset.ytBlockerHidden) continue;
      if (
        el.tagName === 'YTD-REEL-SHELF-RENDERER' ||
        el.tagName === 'YTM-REEL-SHELF-RENDERER' ||
        el.tagName === 'YTM-SHORTS-LOCKUP-VIEW-MODEL' ||
        el.tagName === 'YTM-SHORTS-LOCKUP-VIEW-MODEL-V2' ||
        el.hasAttribute('is-shorts') ||
        el.querySelector('a[href^="/shorts/"], [data-style="SHORTS"], [overlay-style="SHORTS"]')
      ) {
        hideElement(el);
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SPA NAVIGATION HANDLER
  // ─────────────────────────────────────────────────────────────────────────────

  function onNavigate() {
    const currentUrl = location.href;
    if (currentUrl === STATE.lastUrl) return;

    const prevPath = safePathname(STATE.lastUrl);
    STATE.cameFromShortsFeed = isShortsFeed(prevPath);
    STATE.lastUrl = currentUrl;
    STATE.redirectInProgress = false;
    STATE.autoplayDisabled = false;

    if (!getShortsVideoId()) {
      STATE.shortsRedirectVideoId = null;
    }

    dbg('Navigation →', location.pathname);

    handleShortsFeed();
    handleShortsRedirect();
    handleHomepageRedirect();
    evaluateFallbackRoot(document.body || document.documentElement);
    tryDisableAutoplay();
  }

  function patchHistoryAPI() {
    if (history.__ytBlockerPatched) return;
    history.__ytBlockerPatched = true;

    const wrap = (original) =>
      function (...args) {
        const result = original.apply(this, args);
        window.dispatchEvent(new Event('yt-blocker-navigate'));
        return result;
      };

    history.pushState = wrap(history.pushState);
    history.replaceState = wrap(history.replaceState);

    window.addEventListener('popstate', onNavigate);
    window.addEventListener('yt-blocker-navigate', onNavigate);
    window.addEventListener('yt-navigate-finish', onNavigate);
    dbg('Navigation listeners registered');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // MUTATIONOBSERVER – active ONLY when needed (legacy :has() fallback or
  // optional disableAutoplay) and batches added roots via rAF.
  // ─────────────────────────────────────────────────────────────────────────────

  function needsMutationObserver() {
    return (!SUPPORTS_HAS && CONFIG.blockShortsInFeeds) || CONFIG.disableAutoplay;
  }

  function flushPendingMutations() {
    rafFlushScheduled = false;
    if (pendingAddedRoots.size === 0) return;

    const roots = Array.from(pendingAddedRoots);
    pendingAddedRoots.clear();

    for (const root of roots) {
      if (!root.isConnected) continue;
      evaluateFallbackRoot(root);
      tryDisableAutoplay(root);
    }
  }

  function scheduleMutationFlush() {
    if (rafFlushScheduled) return;
    rafFlushScheduled = true;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(flushPendingMutations);
    } else {
      setTimeout(flushPendingMutations, 50);
    }
  }

  function startMutationObserver() {
    if (STATE.observerActive || !needsMutationObserver()) return;
    STATE.observerActive = true;

    const observer = new MutationObserver((mutations) => {
      if (!needsMutationObserver()) return;
      let queued = false;

      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          pendingAddedRoots.add(node);
          queued = true;
        }
      }

      if (queued) {
        scheduleMutationFlush();
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    dbg('MutationObserver started');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // MAIN ENTRY POINT
  // ─────────────────────────────────────────────────────────────────────────────

  function init() {
    dbg('YouTube Blocker initialising – version 1.1.0 (mobile:', IS_MOBILE, ')');

    ensureBaseCSS();
    patchHistoryAPI();

    handleShortsFeed();
    handleShortsRedirect();
    handleHomepageRedirect();

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDOMReady, { once: true });
    } else {
      onDOMReady();
    }
  }

  function onDOMReady() {
    ensureBaseCSS();
    evaluateFallbackRoot(document.body || document.documentElement);
    tryDisableAutoplay();
    startMutationObserver();
    dbg('DOM ready – all handlers active');
  }

  init();
})();
