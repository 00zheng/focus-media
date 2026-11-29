// ==UserScript==
// @name         Instagram – Following-Only Feed Blocker
// @namespace    https://github.com/local/instagram-blocker
// @version      1.3.1
// @description  Removes algorithmically recommended content from Instagram while preserving social functionality. Redirects homepage to the Following feed, provides a native-style Stories tab in the navigation bar for a dedicated Stories-only view, and hides Reels discovery, Explore recommendations, suggested accounts, and sponsored posts.
// @author       local
// @license      MIT
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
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
 * Full audit: see SECURITY.md
 */

(function () {
  'use strict';

  // Prevent double-initialisation if injected more than once
  if (window.__igBlockerInitialized) return;
  window.__igBlockerInitialized = true;

  // ─────────────────────────────────────────────────────────────────────────────
  // CONFIGURATION
  // Each restriction is independently togglable. Set to false to disable.
  // ─────────────────────────────────────────────────────────────────────────────
  const CONFIG = {
    // Redirect the bare homepage to the Following feed (?variant=following)
    followingOnlyHomepage: true,

    // Add a Stories navigation tab (desktop sidebar & mobile bottom bar when space allows)
    // to open Instagram's Stories carousel in a dedicated Stories-only view
    // (since ?variant=following omits the Stories carousel)
    allowStoriesAccess: true,

    // Hide algorithmically recommended posts on the homepage
    blockSuggestedPosts: true,

    // Block the dedicated endless Reels discovery feed (/reels/)
    blockReelsDiscoveryFeed: true,

    // Hide the Reels icon in the bottom/side navigation bar
    hideReelsNavButton: true,

    // Block Explore page recommendations (keeps search box and search results accessible)
    blockExploreRecommendations: true,

    // Hide "Suggested for you" account panels on the homepage
    hideSuggestedAccounts: true,

    // Hide reliably-identified sponsored posts (best-effort)
    blockSponsoredPosts: true,

    // Allow watching a Reel opened via a direct permalink (/reel/XXXXX/)
    allowDirectLinkedReels: true,

    // Allow watching a Reel opened from inside a DM thread (/direct/)
    allowDMReels: true,

    // Print non-personal diagnostic information to the browser console
    // WARNING: Never logs post content, usernames, or message content.
    debugMode: false,
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // INTERNAL STATE  (never persisted, never transmitted)
  // ─────────────────────────────────────────────────────────────────────────────
  const STORIES_HASH = '#ig-stories';

  const STATE = {
    lastUrl: location.href,
    redirectInProgress: false,
    observerActive: false,
    scrollLockActive: false,
    cameFromDM: false,
    homepageRedirectsInSession: 0,
    storiesMode: false,
  };

  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']);

  let baseStyleElement = null;
  let exploreStyleElement = null;
  let storiesToggleButton = null;
  let storiesNavItem = null;
  let storiesTooltipEl = null;
  let storiesTooltipVisible = false;
  let detectedHomeLink = null;
  let cachedNav = null;
  let navResizeObserver = null;
  let observedNavRoot = null;
  let navSyncRafScheduled = false;
  let scrollLockHandlers = { wheel: null, touchmove: null, keydown: null };
  let lastReelTarget = null;
  let lastReelTargetBlocked = false;
  let cachedMainEl = null;
  let cachedStorySignals = [];
  const pendingAddedRoots = new Set();

  // ─────────────────────────────────────────────────────────────────────────────
  // UTILITY HELPERS
  // ─────────────────────────────────────────────────────────────────────────────

  /** Cheap debug logger – outputs only structural/diagnostic data, never content. */
  function dbg(...args) {
    if (CONFIG.debugMode) {
      console.log('[IG-Blocker]', ...args);
    }
  }

  function safePathname(urlStr) {
    try {
      return new URL(urlStr, location.origin).pathname;
    } catch {
      return '';
    }
  }

  function isHomepagePath(pathname = location.pathname) {
    return pathname === '/' || pathname === '';
  }

  /**
   * Returns true when the current page is the bare homepage
   * (i.e. NOT already on the following or favorites variant).
   */
  function isDefaultHomepage() {
    if (!isHomepagePath()) return false;
    const params = new URLSearchParams(location.search);
    const variant = params.get('variant');
    return variant !== 'following' && variant !== 'favorites';
  }

  function isFollowingFeedPage() {
    if (!isHomepagePath()) return false;
    const params = new URLSearchParams(location.search);
    return params.get('variant') === 'following';
  }

  function isStoriesViewerPath(pathname = location.pathname) {
    return pathname === '/stories' || pathname.startsWith('/stories/');
  }

  function isStoriesModeActive() {
    return (
      CONFIG.followingOnlyHomepage &&
      CONFIG.allowStoriesAccess &&
      STATE.storiesMode
    );
  }

  /** Returns true when on login, signup, or security challenge routes. */
  function isAuthOrChallengePage() {
    const p = location.pathname;
    if (
      p.startsWith('/accounts/login') ||
      p.startsWith('/accounts/emailsignup') ||
      p.startsWith('/challenge')
    ) {
      return true;
    }
    // Check DOM when available to avoid redirect loops if logged out on /
    return Boolean(document.querySelector('form#loginForm, input[name="username"]'));
  }

  /**
   * Returns true when the current page is the dedicated Reels discovery feed.
   * Distinguishes /reels/ (discovery) from /reel/XXXXX/ or /reels/XXXXX/ (individual permalink)
   * and from /username/reels/ (profile Reels tab).
   */
  function isReelsDiscoveryFeed() {
    return /^\/reels\/?$/.test(location.pathname);
  }

  /**
   * Returns true when the current page is an individual Reel permalink.
   * Pattern: /reel/<shortcode>/ or /reels/<shortcode>/
   */
  function isReelPermalink() {
    return /^\/reels?\/[A-Za-z0-9_-]+\/?$/.test(location.pathname);
  }

  /** Returns true when the user is inside a DM thread or inbox. */
  function isDMPath(pathname = location.pathname) {
    return pathname === '/direct' || pathname.startsWith('/direct/');
  }

  /**
   * Returns true only on the Explore recommendation grid route (/explore or /explore/).
   * Preserves /explore/tags/..., /explore/locations/..., and /explore/search/...
   * so intentional searches work normally.
   */
  function isExplorePage() {
    return location.pathname === '/explore' || location.pathname === '/explore/';
  }

  /** Returns true on /explore/people/ (Suggested Accounts directory). */
  function isSuggestedPeoplePage() {
    return location.pathname === '/explore/people' || location.pathname === '/explore/people/';
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CSS INJECTION  (applied once at document-start for zero-flicker hiding)
  // Uses only stable semantic selectors – no obfuscated class names.
  // ─────────────────────────────────────────────────────────────────────────────

  function buildBaseCSS() {
    return /* css */`
      /* ── Reels discovery navigation button (desktop sidebar & mobile bottom bar) ── */
      /* Exact /reels and /reels/ matches avoid hiding /reels/<id>/ or /<user>/reels/ links */
      ${CONFIG.hideReelsNavButton ? `
        nav a[href="/reels/"],
        nav a[href="/reels"],
        a[href="/reels/"][role="link"],
        a[href="/reels"][role="link"] {
          display: none !important;
        }
      ` : ''}

      /* ── Sponsored post label hiding (fast CSS layer) ── */
      ${CONFIG.blockSponsoredPosts ? `
        article:has(span[aria-label="Sponsored"]),
        article:has(a[aria-label="Sponsored"]) {
          display: none !important;
        }
      ` : ''}

      /* ── Suggested accounts panels ── */
      ${CONFIG.hideSuggestedAccounts ? `
        div[data-testid="suggested-users"],
        aside[data-testid="suggested-users"],
        aside:has(a[href="/explore/people/"]) {
          display: none !important;
        }
        html[data-ig-blocker-suggested-people="1"] main {
          display: none !important;
        }
      ` : ''}

      /* ── Stories-only homepage mode – hide feed articles, preserve Stories carousel ── */
      ${CONFIG.followingOnlyHomepage && CONFIG.allowStoriesAccess ? `
        html[data-ig-blocker-stories="1"] main article,
        html[data-ig-blocker-stories="1"] [role="main"] article {
          display: none !important;
        }

        /* Native-style Stories sidebar / bottom-bar navigation item */
        #ig-blocker-stories-nav[data-ig-stories-collapsed="1"] [data-ig-stories-label="1"] {
          display: none !important;
        }
        #ig-blocker-stories-nav a {
          cursor: pointer;
          text-decoration: none;
        }
        #ig-blocker-stories-nav[data-ig-stories-active="1"] [data-ig-stories-label="1"],
        #ig-blocker-stories-nav[data-ig-stories-active="1"] [data-ig-stories-label="1"] span {
          font-weight: 700 !important;
        }
        #ig-blocker-stories-nav:not([data-ig-stories-active="1"]) [data-ig-stories-label="1"],
        #ig-blocker-stories-nav:not([data-ig-stories-active="1"]) [data-ig-stories-label="1"] span {
          font-weight: 400 !important;
        }
        html[data-ig-blocker-stories="1"] [data-ig-home-inactive-for-stories="1"],
        html[data-ig-blocker-stories="1"] [data-ig-home-inactive-for-stories="1"] span {
          font-weight: 400 !important;
        }
        #ig-blocker-stories-nav svg {
          display: block;
          flex-shrink: 0;
          transition: transform 0.16s ease;
        }
        #ig-blocker-stories-nav a:active svg {
          transform: scale(0.95);
        }
        #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:hover,
        #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:focus-visible {
          background-color: rgba(0, 0, 0, 0.05);
          border-radius: 8px;
        }
        html[data-ig-blocker-theme="dark"] #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:hover,
        html[data-ig-blocker-theme="dark"] #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:focus-visible,
        html.__fb-dark-mode #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:hover,
        html.__fb-dark-mode #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:focus-visible {
          background-color: rgba(255, 255, 255, 0.1);
        }
        #ig-blocker-stories-nav[data-ig-stories-hover-fallback="1"] a:hover svg {
          transform: scale(1.05);
        }

        /* Native-style collapsed-sidebar tooltip */
        #ig-blocker-stories-tooltip {
          position: fixed;
          z-index: 2147483641;
          pointer-events: none;
          padding: 8px 12px;
          border-radius: 8px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          font-size: 14px;
          font-weight: 400;
          line-height: 18px;
          white-space: nowrap;
          background-color: #ffffff;
          color: #000000;
          border: 1px solid rgba(0, 0, 0, 0.08);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
          opacity: 0;
          transition: opacity 0.12s ease;
        }
        #ig-blocker-stories-tooltip[data-visible="1"] {
          opacity: 1;
        }
        html[data-ig-blocker-theme="dark"] #ig-blocker-stories-tooltip,
        html.__fb-dark-mode #ig-blocker-stories-tooltip {
          background-color: #262626;
          color: #f5f5f5;
          border-color: rgba(255, 255, 255, 0.08);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
        }
        @media (prefers-color-scheme: dark) {
          html:not([data-ig-blocker-theme="light"]) #ig-blocker-stories-tooltip {
            background-color: #262626;
            color: #f5f5f5;
            border-color: rgba(255, 255, 255, 0.08);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
          }
        }

        /* Mobile-only fallback Stories button (hidden on desktop and when bottom bar integrates Stories) */
        #ig-blocker-stories-toggle {
          position: fixed;
          right: 14px;
          bottom: calc(68px + env(safe-area-inset-bottom, 0px));
          z-index: 2147483640;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          min-height: 40px;
          padding: 8px 14px;
          border-radius: 9999px;
          border: 1px solid rgba(0, 0, 0, 0.14);
          background: rgba(255, 255, 255, 0.96);
          color: #1c1e21;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          font-size: 13px;
          font-weight: 600;
          line-height: 1;
          cursor: pointer;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          transition: transform 0.12s ease, opacity 0.12s ease;
        }
        #ig-blocker-stories-toggle:hover {
          transform: translateY(-1px);
        }
        #ig-blocker-stories-toggle:active {
          transform: scale(0.97);
        }
        @media (min-width: 768px) {
          #ig-blocker-stories-toggle {
            display: none !important;
          }
        }
        html[data-ig-blocker-theme="dark"] #ig-blocker-stories-toggle,
        html.__fb-dark-mode #ig-blocker-stories-toggle {
          border-color: rgba(255, 255, 255, 0.18);
          background: rgba(38, 38, 38, 0.96);
          color: #f5f5f5;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
        }
        @media (prefers-color-scheme: dark) {
          html:not([data-ig-blocker-theme="light"]) #ig-blocker-stories-toggle {
            border-color: rgba(255, 255, 255, 0.18);
            background: rgba(38, 38, 38, 0.96);
            color: #f5f5f5;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
          }
        }
      ` : ''}
    `;
  }

  function buildExploreCSS() {
    if (!CONFIG.blockExploreRecommendations) return '';
    return /* css */`
      /* ── Explore page – hide recommendation post/reel grid, preserve search & results ── */
      html[data-ig-blocker-explore="1"] main a[href^="/p/"],
      html[data-ig-blocker-explore="1"] main a[href^="/reel/"],
      html[data-ig-blocker-explore="1"] main a[href^="/reels/"],
      html[data-ig-blocker-explore="1"] main div:has(> a[href^="/p/"]):not(:has(input)),
      html[data-ig-blocker-explore="1"] main div:has(> a[href^="/reel/"]):not(:has(input)),
      html[data-ig-blocker-explore="1"] main div:has(> div > a[href^="/p/"]):not(:has(input)),
      html[data-ig-blocker-explore="1"] main div:has(> div > a[href^="/reel/"]):not(:has(input)) {
        display: none !important;
      }
    `;
  }

  function ensureExploreCSS(active) {
    if (!active) {
      if (exploreStyleElement && exploreStyleElement.isConnected) {
        exploreStyleElement.remove();
      }
      return;
    }
    if (!CONFIG.blockExploreRecommendations) return;
    if (exploreStyleElement && exploreStyleElement.isConnected) return;

    if (!exploreStyleElement) {
      exploreStyleElement = document.createElement('style');
      exploreStyleElement.id = 'ig-blocker-explore-css';
      exploreStyleElement.textContent = buildExploreCSS();
    }

    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(exploreStyleElement);
    }
  }

  function ensureBaseCSS() {
    if (baseStyleElement && baseStyleElement.isConnected) return;

    if (!baseStyleElement) {
      baseStyleElement = document.createElement('style');
      baseStyleElement.id = 'ig-blocker-base-css';
      baseStyleElement.textContent = buildBaseCSS();
    }

    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(baseStyleElement);
      dbg('Base CSS injected');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // HOMEPAGE & REELS REDIRECTS
  // Uses location.replace() so Instagram loads the intended feed cleanly without
  // creating extra browser history entries or Back-button redirect loops.
  // ─────────────────────────────────────────────────────────────────────────────

  function getFollowingDestination() {
    if (CONFIG.followingOnlyHomepage) {
      const target = new URL('/', location.origin);
      target.searchParams.set('variant', 'following');
      return target.toString();
    }
    return '/';
  }

  function handleHomepageRedirect() {
    if (!CONFIG.followingOnlyHomepage) return;
    if (isStoriesModeActive()) return;
    if (!isDefaultHomepage()) return;
    if (isAuthOrChallengePage()) return;
    if (STATE.redirectInProgress) return;
    // Safety cap against unexpected server-side ?variant=following stripping when logged out
    if (STATE.homepageRedirectsInSession >= 3) return;

    const target = new URL(location.href);
    target.searchParams.set('variant', 'following');

    STATE.redirectInProgress = true;
    STATE.homepageRedirectsInSession += 1;
    dbg('Redirecting homepage → Following feed');
    location.replace(target.toString());
  }

  function handleReelsDiscoveryBlock() {
    if (!CONFIG.blockReelsDiscoveryFeed) return;
    if (!isReelsDiscoveryFeed()) return;
    if (STATE.redirectInProgress) return;

    STATE.redirectInProgress = true;
    dbg('Blocking Reels discovery feed – redirecting to home');
    location.replace(getFollowingDestination());
  }

  function handleReelPermissionCheck() {
    if (!isReelPermalink()) return false;

    if (STATE.cameFromDM && !CONFIG.allowDMReels) {
      dbg('Blocking DM Reel per CONFIG.allowDMReels=false');
      location.replace('/direct/inbox/');
      return false;
    }

    if (!STATE.cameFromDM && !CONFIG.allowDirectLinkedReels) {
      dbg('Blocking direct Reel permalink per CONFIG.allowDirectLinkedReels=false');
      location.replace(getFollowingDestination());
      return false;
    }

    return true;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // REEL PERMALINK SCROLL-LOCK
  // Prevents scrolling/swiping or arrow-key advancing into unrelated recommended
  // Reels when viewing an individual Reel permalink, while keeping comments,
  // captions, and interactive inputs scrollable.
  // ─────────────────────────────────────────────────────────────────────────────

  function isInsideCommentOrInput(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest('ul, form, textarea, input, select, [contenteditable="true"], [role="textbox"]')
    );
  }

  function isInsideReelPlayerStage(target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (target === lastReelTarget) return lastReelTargetBlocked;

    let blocked = false;
    if (!isInsideCommentOrInput(target)) {
      const container = target.closest(
        '[data-reels-scroll-container], main, [role="dialog"], section'
      );
      blocked = Boolean(container && container.querySelector('video'));
    }

    lastReelTarget = target;
    lastReelTargetBlocked = blocked;
    return blocked;
  }

  function activateReelScrollLock() {
    if (STATE.scrollLockActive) return;
    STATE.scrollLockActive = true;

    scrollLockHandlers.wheel = (evt) => {
      if (!isReelPermalink()) return;
      if (isInsideReelPlayerStage(evt.target)) {
        evt.preventDefault();
        evt.stopPropagation();
        dbg('Blocked reel-advance wheel event');
      }
    };

    scrollLockHandlers.touchmove = (evt) => {
      if (!isReelPermalink()) return;
      if (isInsideReelPlayerStage(evt.target)) {
        evt.preventDefault();
        evt.stopPropagation();
        dbg('Blocked reel-advance touchmove event');
      }
    };

    scrollLockHandlers.keydown = (evt) => {
      if (!isReelPermalink()) return;
      if (!SCROLL_KEYS.has(evt.key)) return;
      if (isInsideCommentOrInput(document.activeElement)) return;
      evt.preventDefault();
      evt.stopPropagation();
      dbg('Blocked reel-advance keyboard event');
    };

    document.addEventListener('wheel', scrollLockHandlers.wheel, { capture: true, passive: false });
    document.addEventListener('touchmove', scrollLockHandlers.touchmove, { capture: true, passive: false });
    document.addEventListener('keydown', scrollLockHandlers.keydown, { capture: true });
    dbg('Reel permalink scroll-lock activated');
  }

  function deactivateReelScrollLock() {
    lastReelTarget = null;
    lastReelTargetBlocked = false;
    if (!STATE.scrollLockActive) return;
    STATE.scrollLockActive = false;

    if (scrollLockHandlers.wheel) {
      document.removeEventListener('wheel', scrollLockHandlers.wheel, { capture: true });
    }
    if (scrollLockHandlers.touchmove) {
      document.removeEventListener('touchmove', scrollLockHandlers.touchmove, { capture: true });
    }
    if (scrollLockHandlers.keydown) {
      document.removeEventListener('keydown', scrollLockHandlers.keydown, { capture: true });
    }
    scrollLockHandlers = { wheel: null, touchmove: null, keydown: null };
    dbg('Reel permalink scroll-lock deactivated');
  }

  function syncReelScrollLock() {
    if (CONFIG.blockReelsDiscoveryFeed && isReelPermalink() && handleReelPermissionCheck()) {
      activateReelScrollLock();
    } else {
      deactivateReelScrollLock();
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // EXPLORE PAGE ATTRIBUTE SYNC
  // Uses document.documentElement so it applies at document-start with zero flicker,
  // and clears cleanly on navigation away from /explore/.
  // ─────────────────────────────────────────────────────────────────────────────

  function syncExploreState() {
    const root = document.documentElement;
    if (!root) return;

    const onExplore = CONFIG.blockExploreRecommendations && isExplorePage();
    ensureExploreCSS(onExplore);
    if (onExplore) {
      if (root.getAttribute('data-ig-blocker-explore') !== '1') {
        root.setAttribute('data-ig-blocker-explore', '1');
        dbg('Explore page recommendations hidden');
      }
    } else {
      root.removeAttribute('data-ig-blocker-explore');
    }

    if (CONFIG.hideSuggestedAccounts && isSuggestedPeoplePage()) {
      if (root.getAttribute('data-ig-blocker-suggested-people') !== '1') {
        root.setAttribute('data-ig-blocker-suggested-people', '1');
      }
    } else {
      root.removeAttribute('data-ig-blocker-suggested-people');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // STORIES-ONLY HOMEPAGE MODE & NATIVE NAVIGATION UI
  // Keeps Following-only feed as the default while allowing instant access to
  // Instagram's original Stories carousel via a native-style Stories tab in the
  // left sidebar (and mobile bottom bar when space permits).
  // ─────────────────────────────────────────────────────────────────────────────

  function syncThemeAttribute() {
    const root = document.documentElement;
    if (!root) return;

    let theme = null;
    const body = document.body;

    if (
      root.classList.contains('__fb-dark-mode') ||
      (body && body.classList.contains('__fb-dark-mode'))
    ) {
      theme = 'dark';
    } else if (
      root.classList.contains('__fb-light-mode') ||
      (body && body.classList.contains('__fb-light-mode'))
    ) {
      theme = 'light';
    } else if (body) {
      const bg = getComputedStyle(body).backgroundColor;
      const match = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (match) {
        const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
        if (alpha > 0.1) {
          const lum = 0.299 * Number(match[1]) + 0.587 * Number(match[2]) + 0.114 * Number(match[3]);
          theme = lum < 128 ? 'dark' : 'light';
        }
      }
    }

    if (!theme && typeof window.matchMedia === 'function') {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    if (theme && root.getAttribute('data-ig-blocker-theme') !== theme) {
      root.setAttribute('data-ig-blocker-theme', theme);
    }
  }

  function syncStoriesModeFromLocation() {
    if (!CONFIG.followingOnlyHomepage || !CONFIG.allowStoriesAccess) {
      STATE.storiesMode = false;
      return;
    }

    if (isFollowingFeedPage()) {
      STATE.storiesMode = false;
    } else if (isHomepagePath() && location.hash === STORIES_HASH) {
      STATE.storiesMode = true;
    } else if (!isHomepagePath() && !isStoriesViewerPath()) {
      STATE.storiesMode = false;
    }
  }

  function syncStoriesState() {
    const root = document.documentElement;
    if (!root) return;

    if (
      isStoriesModeActive() &&
      isHomepagePath() &&
      !isFollowingFeedPage() &&
      !isAuthOrChallengePage()
    ) {
      root.setAttribute('data-ig-blocker-stories', '1');
      dbg('Stories-only homepage mode active');
    } else {
      root.removeAttribute('data-ig-blocker-stories');
    }
  }

  function navigateToStoriesView() {
    if (isStoriesModeActive() && isHomepagePath() && !isFollowingFeedPage()) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    STATE.storiesMode = true;
    dbg('Opening Stories-only homepage view');
    const target = new URL('/', location.origin);
    target.hash = STORIES_HASH;
    location.assign(target.toString());
  }

  function navigateToFollowingFeed() {
    STATE.storiesMode = false;
    syncStoriesState();
    dbg('Returning to Following feed from Stories view');
    location.assign(getFollowingDestination());
  }

  /** Outlined/active 24x24 Stories icon matching Instagram's sidebar icon geometry. */
  function buildStoriesNavIconSVG(isActive) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('role', 'img');

    const outer = document.createElementNS(ns, 'circle');
    outer.setAttribute('cx', '12');
    outer.setAttribute('cy', '12');
    outer.setAttribute('r', '9.55');
    outer.setAttribute('fill', 'none');
    outer.setAttribute('stroke', 'currentColor');
    outer.setAttribute('stroke-width', isActive ? '2.25' : '2');
    outer.setAttribute('stroke-linecap', 'round');
    outer.setAttribute('stroke-dasharray', '5.5 4.5');
    outer.setAttribute('transform', 'rotate(-90 12 12)');

    const inner = document.createElementNS(ns, 'circle');
    inner.setAttribute('cx', '12');
    inner.setAttribute('cy', '12');
    if (isActive) {
      inner.setAttribute('r', '5.75');
      inner.setAttribute('fill', 'currentColor');
    } else {
      inner.setAttribute('r', '5.25');
      inner.setAttribute('fill', 'none');
      inner.setAttribute('stroke', 'currentColor');
      inner.setAttribute('stroke-width', '2');
    }

    svg.appendChild(outer);
    svg.appendChild(inner);
    return svg;
  }

  /** Compact 16x16 icon used only if mobile falls back to the floating button. */
  function buildStoriesIconSVG() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const outer = document.createElementNS(ns, 'circle');
    outer.setAttribute('cx', '12');
    outer.setAttribute('cy', '12');
    outer.setAttribute('r', '9.55');
    outer.setAttribute('stroke', 'currentColor');
    outer.setAttribute('stroke-width', '2');
    outer.setAttribute('stroke-linecap', 'round');
    outer.setAttribute('stroke-dasharray', '5.5 4.5');
    outer.setAttribute('transform', 'rotate(-90 12 12)');

    const inner = document.createElementNS(ns, 'circle');
    inner.setAttribute('cx', '12');
    inner.setAttribute('cy', '12');
    inner.setAttribute('r', '5.25');
    inner.setAttribute('stroke', 'currentColor');
    inner.setAttribute('stroke-width', '2');

    svg.appendChild(outer);
    svg.appendChild(inner);
    return svg;
  }

  function isElementExcludedFromNav(el) {
    if (!el || typeof el.closest !== 'function') return true;
    return Boolean(
      el.closest(
        '[data-ig-blocker-ui="1"], main, [role="main"], [role="dialog"], article'
      )
    );
  }

  function isInstagramWordmarkLink(link) {
    if (!link) return false;
    if (link.querySelector('svg[aria-label="Instagram"]') && !link.querySelector('svg[aria-label="Home"]')) {
      return true;
    }
    const svgs = link.querySelectorAll('svg');
    for (const svg of svgs) {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 42) return true;
    }
    return false;
  }

  function isElementDisplayed(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function lowestCommonAncestor(a, b) {
    if (!a || !b) return null;
    const ancestors = new Set();
    let cur = a;
    while (cur) {
      ancestors.add(cur);
      cur = cur.parentElement;
    }
    cur = b;
    while (cur) {
      if (ancestors.has(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function directChildContaining(parent, target) {
    let cur = target;
    while (cur && cur.parentElement !== parent) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === parent ? cur : null;
  }

  function findLabelTextNode(rootEl) {
    if (!rootEl) return null;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      if (node.parentElement && node.parentElement.closest('svg')) continue;
      return node;
    }
    return null;
  }

  function isLabelTextVisiblyShown(textNode, boundaryEl) {
    if (!textNode || !textNode.parentElement) return false;
    const parentEl = textNode.parentElement;
    const rect = parentEl.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return false;

    let cur = parentEl;
    while (cur) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) {
        return false;
      }
      if (cur === boundaryEl) break;
      cur = cur.parentElement;
    }
    return true;
  }

  function findNavLinkForPeer(el) {
    if (!el) return null;
    return el.tagName === 'A' ? el : el.closest('a, [role="link"], [role="button"]');
  }

  function detectInstagramNav() {
    const homeCandidates = Array.from(
      document.querySelectorAll('a[href="/"], a[href="/?variant=following"]')
    ).filter((link) => {
      if (isElementExcludedFromNav(link)) return false;
      if (isInstagramWordmarkLink(link)) return false;
      return isElementDisplayed(link);
    });

    if (homeCandidates.length === 0) return null;

    let bestHome = null;
    let bestScore = -1;
    for (const link of homeCandidates) {
      let score = 0;
      if (link.closest('nav')) score += 10;
      if (link.querySelector('svg[aria-label="Home"]') || link.getAttribute('aria-label') === 'Home') {
        score += 10;
      }
      if ((link.textContent || '').trim().toLowerCase() === 'home') score += 5;
      const svg = link.querySelector('svg');
      if (svg) {
        const r = svg.getBoundingClientRect();
        if (r.width >= 18 && r.width <= 30 && r.height >= 18 && r.height <= 30) {
          score += 3;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestHome = link;
      }
    }

    if (!bestHome) return null;

    const homeNav = bestHome.closest('nav');
    const peerRaw = [];
    document
      .querySelectorAll(
        'a[href="/explore/"], a[href="/explore"], a[href="/direct/inbox/"], a[href="/direct/inbox"], a[href="/reels/"], a[href="/reels"], svg[aria-label="Search"], svg[aria-label="Explore"], svg[aria-label="Messages"], svg[aria-label="Notifications"], svg[aria-label="New post"]'
      )
      .forEach((node) => {
        const peer = findNavLinkForPeer(node);
        if (!peer || peer === bestHome || isElementExcludedFromNav(peer)) return;
        if (homeNav && !homeNav.contains(peer)) return;
        if (!peerRaw.includes(peer)) {
          peerRaw.push(peer);
        }
      });

    let commonList = null;
    let homeItem = null;
    let visiblePeerItem = null;

    for (const peer of peerRaw) {
      const lca = lowestCommonAncestor(bestHome, peer);
      if (!lca || lca === document.body || lca === document.documentElement) continue;
      const hItem = directChildContaining(lca, bestHome);
      const pItem = directChildContaining(lca, peer);
      if (!hItem || !pItem || hItem === pItem) continue;

      commonList = lca;
      homeItem = hItem;
      if (isElementDisplayed(pItem)) {
        visiblePeerItem = pItem;
        break;
      }
    }

    if (!commonList || !homeItem) return null;

    const listRect = commonList.getBoundingClientRect();
    const hRect = homeItem.getBoundingClientRect();
    let mode = null;

    if (visiblePeerItem) {
      const pRect = visiblePeerItem.getBoundingClientRect();
      if (Math.abs(hRect.top - pRect.top) > 15 && Math.abs(hRect.left - pRect.left) < 35) {
        mode = 'desktop-sidebar';
      } else if (
        Math.abs(hRect.top - pRect.top) < 25 &&
        Math.abs(hRect.left - pRect.left) > 20 &&
        listRect.bottom >= window.innerHeight - 60
      ) {
        mode = 'mobile-bottom';
      }
    }

    if (!mode) {
      if (window.innerWidth >= 768 && listRect.height >= listRect.width) {
        mode = 'desktop-sidebar';
      } else if (
        window.innerWidth < 768 &&
        listRect.width > listRect.height &&
        listRect.bottom >= window.innerHeight - 60
      ) {
        mode = 'mobile-bottom';
      }
    }

    if (!mode) return null;

    const exploreEl = peerRaw.find((p) => {
      const href = p.getAttribute('href') || '';
      return href === '/explore/' || href === '/explore';
    });
    const messagesEl = peerRaw.find((p) => {
      const href = p.getAttribute('href') || '';
      return href === '/direct/inbox/' || href === '/direct/inbox';
    });

    const exploreItem = exploreEl ? directChildContaining(commonList, exploreEl) : null;
    const messagesItem = messagesEl ? directChildContaining(commonList, messagesEl) : null;

    return {
      mode,
      commonList,
      homeLink: bestHome,
      homeItem,
      exploreItem,
      messagesItem,
    };
  }

  function isDesktopSidebarExpanded(nav) {
    if (!nav || nav.mode !== 'desktop-sidebar') return false;
    const candidates = [nav.homeItem, nav.exploreItem, nav.messagesItem].filter(Boolean);
    for (const item of candidates) {
      const textNode = findLabelTextNode(item);
      if (textNode && isLabelTextVisiblyShown(textNode, item)) {
        return true;
      }
    }
    return false;
  }

  function getLabelWrapperInNavItem(item) {
    if (!item) return null;
    const anchor = item.tagName === 'A' ? item : item.querySelector('a');
    if (!anchor) return null;
    const textNode = findLabelTextNode(anchor);
    if (!textNode) return null;

    const svg = anchor.querySelector('svg');
    if (!svg) return textNode.parentElement;

    const row = lowestCommonAncestor(svg, textNode.parentElement);
    if (!row) return textNode.parentElement;
    return directChildContaining(row, textNode.parentElement) || textNode.parentElement;
  }

  function ensureTooltipElement() {
    if (storiesTooltipEl && storiesTooltipEl.isConnected) return storiesTooltipEl;
    if (!storiesTooltipEl) {
      storiesTooltipEl = document.createElement('div');
      storiesTooltipEl.id = 'ig-blocker-stories-tooltip';
      storiesTooltipEl.setAttribute('role', 'tooltip');
      storiesTooltipEl.dataset.igBlockerUi = '1';
      storiesTooltipEl.textContent = 'Stories';
      storiesTooltipEl.style.display = 'none';
    }
    if (!storiesTooltipEl.isConnected && document.body) {
      document.body.appendChild(storiesTooltipEl);
    }
    return storiesTooltipEl;
  }

  function isStoriesLabelVisible() {
    if (!storiesNavItem || !storiesNavItem.isConnected) return false;
    if (storiesNavItem.getAttribute('data-ig-stories-collapsed') === '1') return false;
    const labelEl = storiesNavItem.querySelector('[data-ig-stories-label="1"]');
    if (!labelEl) return false;
    const textNode = findLabelTextNode(labelEl);
    return Boolean(textNode && isLabelTextVisiblyShown(textNode, storiesNavItem));
  }

  function showStoriesTooltip() {
    if (!storiesNavItem || !storiesNavItem.isConnected) return;
    if (storiesNavItem.dataset.igNavMode !== 'desktop-sidebar') return;
    if (isStoriesLabelVisible()) return;

    const anchor = storiesNavItem.tagName === 'A' ? storiesNavItem : storiesNavItem.querySelector('a');
    if (!anchor) return;

    const tooltip = ensureTooltipElement();
    if (!tooltip) return;

    const rect = anchor.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    tooltip.style.display = 'block';
    tooltip.style.left = `${Math.round(rect.right + 10)}px`;
    tooltip.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
    tooltip.style.transform = 'translateY(-50%)';
    tooltip.setAttribute('data-visible', '1');
    storiesTooltipVisible = true;
  }

  function hideStoriesTooltip() {
    if (!storiesTooltipVisible || !storiesTooltipEl) return;
    storiesTooltipVisible = false;
    storiesTooltipEl.removeAttribute('data-visible');
    storiesTooltipEl.style.display = 'none';
  }

  function pickTemplateNavItem(nav) {
    const curPath = location.pathname;
    const candidates = [];

    if (nav.exploreItem && curPath !== '/explore/' && curPath !== '/explore') {
      candidates.push(nav.exploreItem);
    }
    if (nav.homeItem && !isHomepagePath()) {
      candidates.push(nav.homeItem);
    }
    if (nav.homeItem) {
      candidates.push(nav.homeItem);
    }
    if (nav.exploreItem) {
      candidates.push(nav.exploreItem);
    }
    if (nav.messagesItem) {
      candidates.push(nav.messagesItem);
    }

    for (const item of candidates) {
      if (!isElementDisplayed(item)) continue;
      const anchor = item.tagName === 'A' ? item : item.querySelector('a');
      if (anchor && anchor.querySelector('svg')) {
        return item;
      }
    }
    return nav.homeItem;
  }

  function createStoriesNavItem(nav, isActive) {
    const template = pickTemplateNavItem(nav);
    const clone = template.cloneNode(true);

    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    clone.querySelectorAll('[data-testid]').forEach((el) => el.removeAttribute('data-testid'));
    clone.querySelectorAll('[aria-current]').forEach((el) => el.removeAttribute('aria-current'));
    clone.removeAttribute('data-ig-home-inactive-for-stories');

    clone.id = 'ig-blocker-stories-nav';
    clone.dataset.igBlockerUi = '1';
    clone.dataset.igBlockerStoriesNav = '1';
    clone.dataset.igNavMode = nav.mode;

    const anchor = clone.tagName === 'A' ? clone : clone.querySelector('a');
    if (!anchor) return null;

    anchor.setAttribute('href', `/${STORIES_HASH}`);
    anchor.setAttribute('role', 'link');
    anchor.setAttribute('tabindex', '0');
    anchor.setAttribute('aria-label', 'Stories');
    anchor.removeAttribute('title');

    const oldSvg = anchor.querySelector('svg');
    if (oldSvg) {
      // Remove any extra badge/dot siblings inside an icon-only wrapper
      const iconParent = oldSvg.parentElement;
      if (iconParent && iconParent !== anchor && !findLabelTextNode(iconParent)) {
        Array.from(iconParent.children).forEach((child) => {
          if (child !== oldSvg) child.remove();
        });
      }
      oldSvg.replaceWith(buildStoriesNavIconSVG(isActive));
    }
    clone.dataset.igStoriesSvgActive = isActive ? '1' : '0';

    const labelTextNode = findLabelTextNode(anchor);
    if (labelTextNode) {
      labelTextNode.nodeValue = 'Stories';
      const labelWrapper = getLabelWrapperInNavItem(clone);
      if (labelWrapper) {
        labelWrapper.setAttribute('data-ig-stories-label', '1');
      }
    }

    // Enable CSS hover fallback if cloned row does not carry Instagram's padding/radius styling
    const svgNow = anchor.querySelector('svg');
    let hasRowStyling = false;
    let checkEl = svgNow ? svgNow.parentElement : anchor;
    while (checkEl) {
      const cs = getComputedStyle(checkEl);
      if (parseFloat(cs.paddingLeft) >= 6 || parseFloat(cs.borderRadius) >= 4) {
        hasRowStyling = true;
        break;
      }
      if (checkEl === anchor) break;
      checkEl = checkEl.parentElement;
    }
    if (!hasRowStyling) {
      clone.dataset.igStoriesHoverFallback = '1';
    }

    anchor.addEventListener('click', (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      hideStoriesTooltip();
      navigateToStoriesView();
    });
    anchor.addEventListener('mouseenter', showStoriesTooltip);
    anchor.addEventListener('focusin', showStoriesTooltip);
    anchor.addEventListener('mouseleave', hideStoriesTooltip);
    anchor.addEventListener('focusout', hideStoriesTooltip);
    anchor.addEventListener('pointerdown', hideStoriesTooltip);

    return clone;
  }

  function syncStoriesNavLabelFromNative(nav) {
    if (!storiesNavItem || nav.mode !== 'desktop-sidebar') return;
    if (storiesNavItem.querySelector('[data-ig-stories-label="1"]')) return;

    const nativeItems = [nav.exploreItem, nav.homeItem, nav.messagesItem].filter(Boolean);
    for (const nativeItem of nativeItems) {
      const nativeLabel = getLabelWrapperInNavItem(nativeItem);
      const nativeText = nativeLabel ? findLabelTextNode(nativeLabel) : null;
      if (!nativeLabel || !nativeText || !isLabelTextVisiblyShown(nativeText, nativeItem)) continue;

      const anchor = storiesNavItem.tagName === 'A' ? storiesNavItem : storiesNavItem.querySelector('a');
      const svg = anchor ? anchor.querySelector('svg') : null;
      if (!anchor || !svg) continue;

      const nativeAnchor = nativeItem.tagName === 'A' ? nativeItem : nativeItem.querySelector('a');
      const nativeSvg = nativeItem.querySelector('svg');
      const nativeRow = nativeSvg ? lowestCommonAncestor(nativeSvg, nativeLabel) : null;

      let stepsFromAnchor = 0;
      let walk = nativeRow;
      while (walk && nativeAnchor && walk !== nativeAnchor) {
        stepsFromAnchor += 1;
        walk = walk.parentElement;
      }

      let storiesRow = anchor;
      for (let i = 0; i < stepsFromAnchor && storiesRow; i += 1) {
        const next = directChildContaining(storiesRow, svg);
        if (!next) break;
        storiesRow = next;
      }

      const labelClone = nativeLabel.cloneNode(true);
      labelClone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      const clonedText = findLabelTextNode(labelClone);
      if (clonedText) {
        clonedText.nodeValue = 'Stories';
      }
      labelClone.setAttribute('data-ig-stories-label', '1');
      storiesRow.appendChild(labelClone);
      return;
    }
  }

  function removeAllStoriesNavItems() {
    document
      .querySelectorAll('#ig-blocker-stories-nav, [data-ig-blocker-stories-nav="1"]')
      .forEach((el) => el.remove());
    storiesNavItem = null;
    hideStoriesTooltip();
  }

  function clearInactiveHomeMarkers(keepLink) {
    document.querySelectorAll('[data-ig-home-inactive-for-stories="1"]').forEach((el) => {
      if (el !== keepLink) {
        el.removeAttribute('data-ig-home-inactive-for-stories');
      }
    });
  }

  function observeNavContainer(nav) {
    if (typeof ResizeObserver !== 'function' || !nav || !nav.commonList) return;
    if (observedNavRoot === nav.commonList && navResizeObserver) return;

    if (navResizeObserver) {
      navResizeObserver.disconnect();
    }
    observedNavRoot = nav.commonList;
    navResizeObserver = new ResizeObserver(() => {
      scheduleNavSync();
    });
    navResizeObserver.observe(nav.commonList);
    const navEl = nav.commonList.closest('nav');
    if (navEl && navEl !== nav.commonList) {
      navResizeObserver.observe(navEl);
    }
  }

  function canIntegrateInMobileBottomBar(nav) {
    if (!nav || nav.mode !== 'mobile-bottom') return false;
    const children = Array.from(nav.commonList.children).filter(
      (child) => child !== storiesNavItem && child.id !== 'ig-blocker-stories-nav'
    );
    let visibleCount = 0;
    for (const child of children) {
      if (isElementDisplayed(child)) {
        visibleCount += 1;
      }
    }
    const barWidth = nav.commonList.getBoundingClientRect().width || window.innerWidth;
    return visibleCount <= 4 && barWidth / (visibleCount + 1) >= 44;
  }

  function syncStoriesToggleUI(allowMobileFallback) {
    const isMobileViewport = window.innerWidth < 768;
    const shouldShow =
      allowMobileFallback &&
      isMobileViewport &&
      CONFIG.followingOnlyHomepage &&
      CONFIG.allowStoriesAccess &&
      isHomepagePath() &&
      !isAuthOrChallengePage() &&
      !STATE.redirectInProgress &&
      Boolean(document.body);

    if (!shouldShow) {
      if (storiesToggleButton) {
        storiesToggleButton.remove();
        storiesToggleButton = null;
      }
      return;
    }

    if (!storiesToggleButton) {
      storiesToggleButton = document.createElement('button');
      storiesToggleButton.id = 'ig-blocker-stories-toggle';
      storiesToggleButton.type = 'button';
      storiesToggleButton.dataset.igBlockerUi = '1';

      storiesToggleButton.addEventListener('click', (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        if (isStoriesModeActive()) {
          navigateToFollowingFeed();
        } else {
          navigateToStoriesView();
        }
      });
    }

    storiesToggleButton.textContent = '';
    if (isStoriesModeActive()) {
      storiesToggleButton.appendChild(document.createTextNode('← Following feed'));
      storiesToggleButton.setAttribute('aria-label', 'Return to Following feed');
      storiesToggleButton.title = 'Return to Following feed';
    } else {
      storiesToggleButton.appendChild(buildStoriesIconSVG());
      storiesToggleButton.appendChild(document.createTextNode('Stories'));
      storiesToggleButton.setAttribute('aria-label', 'View Stories from accounts you follow');
      storiesToggleButton.title = 'View Stories from accounts you follow';
    }

    if (!storiesToggleButton.isConnected && document.body) {
      document.body.appendChild(storiesToggleButton);
    }
  }

  function getValidNav() {
    const isMobileViewport = window.innerWidth < 768;
    if (
      cachedNav &&
      cachedNav.viewportMobile === isMobileViewport &&
      cachedNav.commonList.isConnected &&
      cachedNav.homeItem.isConnected &&
      cachedNav.homeLink.isConnected
    ) {
      return cachedNav;
    }
    const nav = detectInstagramNav();
    if (nav) {
      nav.viewportMobile = isMobileViewport;
    }
    cachedNav = nav;
    return nav;
  }

  function syncStoriesNavUI() {
    if (!document.documentElement.hasAttribute('data-ig-blocker-theme')) {
      syncThemeAttribute();
    }

    const enabled =
      CONFIG.followingOnlyHomepage &&
      CONFIG.allowStoriesAccess &&
      !isAuthOrChallengePage() &&
      !STATE.redirectInProgress &&
      Boolean(document.body);

    if (!enabled) {
      removeAllStoriesNavItems();
      clearInactiveHomeMarkers(null);
      detectedHomeLink = null;
      cachedNav = null;
      syncStoriesToggleUI(false);
      return;
    }

    const nav = getValidNav();
    if (!nav) {
      removeAllStoriesNavItems();
      clearInactiveHomeMarkers(null);
      detectedHomeLink = null;
      // On mobile, retain the floating button if bottom nav bar is not present
      syncStoriesToggleUI(true);
      return;
    }

    detectedHomeLink = nav.homeLink;
    observeNavContainer(nav);

    if (nav.mode === 'mobile-bottom' && !canIntegrateInMobileBottomBar(nav)) {
      removeAllStoriesNavItems();
      clearInactiveHomeMarkers(null);
      // Retain existing mobile floating button when bottom bar would be overcrowded
      syncStoriesToggleUI(true);
      return;
    }

    // Deduplicate any extra injected Stories tabs when not already attached to expected parent
    if (!storiesNavItem || !storiesNavItem.isConnected || storiesNavItem.parentElement !== nav.commonList) {
      const existingTabs = Array.from(
        document.querySelectorAll('#ig-blocker-stories-nav, [data-ig-blocker-stories-nav="1"]')
      );
      if (existingTabs.length > 1) {
        existingTabs.slice(1).forEach((el) => el.remove());
      }
      if (existingTabs.length >= 1 && existingTabs[0] !== storiesNavItem) {
        storiesNavItem = existingTabs[0];
      }
    }

    const active = isStoriesModeActive() && isHomepagePath() && !isFollowingFeedPage();

    if (storiesNavItem && storiesNavItem.dataset.igNavMode !== nav.mode) {
      removeAllStoriesNavItems();
    }

    if (!storiesNavItem) {
      storiesNavItem = createStoriesNavItem(nav, active);
      if (!storiesNavItem) {
        syncStoriesToggleUI(nav.mode === 'mobile-bottom');
        return;
      }
    }

    // Insert directly above Home on desktop sidebar; adjacent to Home on mobile bottom bar
    if (nav.mode === 'desktop-sidebar') {
      if (storiesNavItem.parentElement !== nav.commonList || storiesNavItem.nextElementSibling !== nav.homeItem) {
        nav.commonList.insertBefore(storiesNavItem, nav.homeItem);
      }
    } else {
      const expectedNext = nav.homeItem.nextElementSibling;
      if (storiesNavItem.parentElement !== nav.commonList || nav.homeItem.nextElementSibling !== storiesNavItem) {
        nav.commonList.insertBefore(storiesNavItem, expectedNext);
      }
    }

    // Sync active icon & label weight only when state changed
    const anchor = storiesNavItem.tagName === 'A' ? storiesNavItem : storiesNavItem.querySelector('a');
    if (active) {
      if (storiesNavItem.getAttribute('data-ig-stories-active') !== '1') {
        storiesNavItem.setAttribute('data-ig-stories-active', '1');
      }
      if (anchor && anchor.getAttribute('aria-current') !== 'page') {
        anchor.setAttribute('aria-current', 'page');
      }
    } else {
      storiesNavItem.removeAttribute('data-ig-stories-active');
      if (anchor) anchor.removeAttribute('aria-current');
    }

    const svgWasActive = storiesNavItem.dataset.igStoriesSvgActive === '1';
    if (svgWasActive !== active && anchor) {
      const currentSvg = anchor.querySelector('svg');
      if (currentSvg) {
        currentSvg.replaceWith(buildStoriesNavIconSVG(active));
      }
      storiesNavItem.dataset.igStoriesSvgActive = active ? '1' : '0';
    }

    // De-emphasize Home label bolding while Stories-only view is active
    if (active) {
      clearInactiveHomeMarkers(nav.homeLink);
      if (nav.homeLink.getAttribute('data-ig-home-inactive-for-stories') !== '1') {
        nav.homeLink.setAttribute('data-ig-home-inactive-for-stories', '1');
      }
    } else {
      clearInactiveHomeMarkers(null);
    }

    // Sync collapsed vs expanded label state
    if (nav.mode === 'desktop-sidebar') {
      const expanded = isDesktopSidebarExpanded(nav);
      if (expanded) {
        syncStoriesNavLabelFromNative(nav);
        storiesNavItem.removeAttribute('data-ig-stories-collapsed');
        hideStoriesTooltip();
      } else {
        storiesNavItem.setAttribute('data-ig-stories-collapsed', '1');
      }
    } else {
      storiesNavItem.setAttribute('data-ig-stories-collapsed', '1');
      hideStoriesTooltip();
    }

    // Never show floating button when native nav tab is active
    syncStoriesToggleUI(false);
  }

  function scheduleNavSync() {
    if (navSyncRafScheduled) return;
    navSyncRafScheduled = true;
    const run = () => {
      navSyncRafScheduled = false;
      syncStoriesNavUI();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 50);
    }
  }

  function bindNavHomeExitListener() {
    if (document.__igBlockerHomeNavBound) return;
    document.__igBlockerHomeNavBound = true;

    document.addEventListener(
      'click',
      (evt) => {
        if (!STATE.storiesMode) return;
        const target = evt.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest('#ig-blocker-stories-toggle, #ig-blocker-stories-nav')) return;

        const navHome =
          target.closest('nav a[href="/"], nav a[href="/?variant=following"]') ||
          (detectedHomeLink && detectedHomeLink.contains(target) ? detectedHomeLink : null);
        if (!navHome) return;

        STATE.storiesMode = false;
        syncStoriesState();
        if (isHomepagePath()) {
          evt.preventDefault();
          evt.stopPropagation();
          location.assign(getFollowingDestination());
        }
      },
      { capture: true }
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // HOMEPAGE SUGGESTED / SPONSORED CONTENT FILTERING
  // Runs ONLY on the homepage (pathname === '/'). Never runs on profiles, DMs,
  // search, saved posts, or individual post/reel permalinks.
  // ─────────────────────────────────────────────────────────────────────────────

  function hideNode(el, reason) {
    if (!el || el.dataset.igBlockerHidden) return;
    el.dataset.igBlockerHidden = '1';
    el.style.setProperty('display', 'none', 'important');
    dbg('Hidden element:', reason);
  }

  function checkArticleCandidateEl(el, article) {
    if (el.children.length > 0 && el.tagName !== 'A') return false;
    if (el.closest('ul, form, h1')) return false;

    const text = (el.textContent || '').trim();
    if (!text) return false;

    if (CONFIG.blockSponsoredPosts && (text === 'Sponsored' || el.getAttribute('aria-label') === 'Sponsored')) {
      hideNode(article, 'sponsored post');
      return true;
    }

    if (CONFIG.blockSuggestedPosts) {
      const lower = text.toLowerCase();
      if (
        lower === 'suggested for you' ||
        lower === 'suggested posts' ||
        lower === 'suggested reels'
      ) {
        hideNode(article, 'suggested post');
        return true;
      }
    }
    return false;
  }

  function evaluateArticle(article) {
    if (!article || article.dataset.igBlockerHidden || article.dataset.igBlockerChecked) return;

    const header = article.querySelector('header');
    if (header) {
      const headerCandidates = header.querySelectorAll('span, a, div[role="button"]');
      for (const el of headerCandidates) {
        if (checkArticleCandidateEl(el, article)) return;
      }
    }

    // Fallback for builds where the "Suggested for you" or "Sponsored" banner sits
    // in a top wrapper above the <header> or media element inside the article.
    const media = article.querySelector('img, video');
    if (media && typeof media.compareDocumentPosition === 'function') {
      const candidates = article.querySelectorAll('span, a, div[role="button"]');
      for (const el of candidates) {
        if (header && header.contains(el)) continue;
        const pos = el.compareDocumentPosition(media);
        // Node.DOCUMENT_POSITION_PRECEDING (2) means `media` comes BEFORE `el` in DOM order:
        // all subsequent elements in document order are also past `media`, so stop early.
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) break;
        if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (checkArticleCandidateEl(el, article)) return;
      }
    }

    if ((header && header.textContent && header.textContent.trim()) || media) {
      article.dataset.igBlockerChecked = '1';
    }
  }

  function hideSuggestedAccountPanelsInRoot(root) {
    if (!CONFIG.hideSuggestedAccounts || !root) return;

    const seeAllLinks = [];
    if (root.matches && root.matches('a[href="/explore/people/"], a[href="/explore/people"]')) {
      seeAllLinks.push(root);
    }
    if (root.firstElementChild && root.querySelectorAll) {
      root.querySelectorAll('a[href="/explore/people/"], a[href="/explore/people"]').forEach((el) => {
        seeAllLinks.push(el);
      });
    }
    for (const link of seeAllLinks) {
      if (link.closest('[data-ig-blocker-hidden="1"]')) continue;
      let cur = link.parentElement;
      let panel = null;
      for (let depth = 0; depth < 6 && cur; depth += 1) {
        if (cur.tagName === 'MAIN' || cur.tagName === 'BODY' || cur.tagName === 'HTML') break;
        if (cur.querySelector('article')) break;
        const txt = (cur.textContent || '').toLowerCase();
        if (txt.includes('suggested')) {
          panel = cur;
        }
        cur = cur.parentElement;
      }
      if (panel) {
        hideNode(panel, 'suggested accounts panel');
      }
    }
  }

  function collectStoryTraySignals(mainEl) {
    const signals = [];
    if (!mainEl || !mainEl.querySelectorAll) return signals;

    const isEligible = (el) =>
      el &&
      !el.closest('article, aside, nav, [data-ig-blocker-ui="1"]') &&
      !el.querySelector('a[href^="/explore/people"]');

    mainEl.querySelectorAll('[aria-label*="story" i], a[href^="/stories/"]').forEach((el) => {
      if (isEligible(el)) {
        signals.push(el);
      }
    });

    mainEl.querySelectorAll('[role="menu"]').forEach((el) => {
      if (isEligible(el) && el.querySelector('button, [role="button"], [role="menuitem"], a')) {
        signals.push(el);
      }
    });

    mainEl.querySelectorAll('ul').forEach((el) => {
      if (isEligible(el) && el.querySelector('canvas')) {
        signals.push(el);
      }
    });

    return signals;
  }

  function getCachedStorySignals(mainEl) {
    if (cachedMainEl === mainEl && cachedStorySignals.length > 0) {
      cachedStorySignals = cachedStorySignals.filter((s) => s.isConnected && mainEl.contains(s));
      if (cachedStorySignals.length > 0) return cachedStorySignals;
    }
    cachedMainEl = mainEl;
    cachedStorySignals = collectStoryTraySignals(mainEl);
    return cachedStorySignals;
  }

  function hideStoriesModeFeedInRoot(root) {
    if (!isStoriesModeActive() || !isHomepagePath() || isFollowingFeedPage()) return;

    const mainEl = document.querySelector('main, [role="main"]');
    if (!mainEl) return;

    const storySignals = getCachedStorySignals(mainEl);
    if (storySignals.length === 0) return;

    const containsAnyStorySignal = (el) => storySignals.some((s) => el === s || el.contains(s));
    const anchorSignal = storySignals[0];

    const scope = root && mainEl.contains(root) ? root : mainEl;
    const articles =
      scope.tagName === 'ARTICLE'
        ? [scope]
        : scope.firstElementChild && scope.querySelectorAll
          ? Array.from(scope.querySelectorAll('article'))
          : [];

    for (const article of articles) {
      let feedContainer = article;
      let cur = article.parentElement;
      while (cur && cur !== mainEl && cur.tagName !== 'BODY' && cur.tagName !== 'HTML') {
        if (containsAnyStorySignal(cur)) break;
        if (cur.dataset && cur.dataset.igBlockerUi) break;
        feedContainer = cur;
        cur = cur.parentElement;
      }
      hideNode(feedContainer, 'stories-mode feed container');
    }

    // Hide feed loading spinners strictly after the Stories tray
    const spinners = [];
    if (scope.matches && scope.matches('[role="progressbar"], svg[aria-label="Loading..."]')) {
      spinners.push(scope);
    }
    if (scope.firstElementChild && scope.querySelectorAll) {
      scope.querySelectorAll('[role="progressbar"], svg[aria-label="Loading..."]').forEach((s) => spinners.push(s));
    }
    for (const spinner of spinners) {
      if (containsAnyStorySignal(spinner) || spinner.closest('[role="menu"], ul')) continue;
      const isAfterTray =
        Boolean(anchorSignal.compareDocumentPosition(spinner) & Node.DOCUMENT_POSITION_FOLLOWING) &&
        !anchorSignal.contains(spinner);
      if (isAfterTray) {
        const container = spinner.closest('div') || spinner;
        if (!containsAnyStorySignal(container) && container !== mainEl) {
          hideNode(container, 'stories-mode feed spinner');
        }
      }
    }
  }

  function filterHomeRoot(root) {
    if (!isHomepagePath()) return;
    const storiesOnly = isStoriesModeActive() && !isFollowingFeedPage();
    if (
      !storiesOnly &&
      !CONFIG.blockSuggestedPosts &&
      !CONFIG.blockSponsoredPosts &&
      !CONFIG.hideSuggestedAccounts
    ) {
      return;
    }
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return;

    if (storiesOnly) {
      hideStoriesModeFeedInRoot(root);
    }

    if (CONFIG.blockSuggestedPosts || CONFIG.blockSponsoredPosts) {
      if (root.tagName === 'ARTICLE') {
        evaluateArticle(root);
      } else if (root.firstElementChild && root.querySelectorAll) {
        root.querySelectorAll('article').forEach(evaluateArticle);
      }
    }

    if (CONFIG.hideSuggestedAccounts) {
      hideSuggestedAccountPanelsInRoot(root);
    }
  }

  function scanHomepage() {
    if (!isHomepagePath()) return;
    filterHomeRoot(document.body || document.documentElement);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SPA NAVIGATION HANDLER
  // ─────────────────────────────────────────────────────────────────────────────

  function onNavigate() {
    ensureBaseCSS();

    const currentUrl = location.href;
    if (currentUrl === STATE.lastUrl) return;

    const prevPath = safePathname(STATE.lastUrl);
    STATE.cameFromDM = isDMPath(prevPath);
    STATE.lastUrl = currentUrl;
    STATE.redirectInProgress = false;
    cachedMainEl = null;
    cachedStorySignals = [];

    if (!isDefaultHomepage()) {
      STATE.homepageRedirectsInSession = 0;
    }

    hideStoriesTooltip();
    syncStoriesModeFromLocation();
    dbg('SPA navigation →', location.pathname);

    syncExploreState();
    syncStoriesState();
    handleHomepageRedirect();
    handleReelsDiscoveryBlock();
    syncReelScrollLock();
    syncStoriesNavUI();
    scanHomepage();
  }

  function onPageShow(evt) {
    if (!evt || !evt.persisted) return;
    ensureBaseCSS();
    STATE.lastUrl = location.href;
    STATE.redirectInProgress = false;
    cachedMainEl = null;
    cachedStorySignals = [];
    hideStoriesTooltip();
    syncStoriesModeFromLocation();
    syncExploreState();
    syncStoriesState();
    handleHomepageRedirect();
    handleReelsDiscoveryBlock();
    syncReelScrollLock();
    syncStoriesNavUI();
    scanHomepage();
  }

  function patchHistoryAPI() {
    if (history.__igBlockerPatched) return;
    history.__igBlockerPatched = true;

    const wrap = (original) =>
      function (...args) {
        const result = original.apply(this, args);
        window.dispatchEvent(new Event('ig-blocker-navigate'));
        return result;
      };

    history.pushState = wrap(history.pushState);
    history.replaceState = wrap(history.replaceState);

    window.addEventListener('popstate', onNavigate);
    window.addEventListener('ig-blocker-navigate', onNavigate);
    window.addEventListener('pageshow', onPageShow);
    dbg('History API patched for SPA navigation');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // MUTATIONOBSERVER – processes homepage additions synchronously before paint
  // (zero rAF flicker, no double-scan) and strictly gates nav sync.
  // ─────────────────────────────────────────────────────────────────────────────

  let themeObserver = null;
  let themeObservedRoot = false;
  let themeObservedBody = false;

  function ensureThemeObserver() {
    if (!themeObserver) {
      themeObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.attributeName === 'class') {
            syncThemeAttribute();
            break;
          }
          if (m.attributeName === 'style') {
            const root = document.documentElement;
            if (root && (root.classList.contains('__fb-dark-mode') || root.classList.contains('__fb-light-mode'))) {
              continue;
            }
            if (m.target && m.target.style && m.target.style.backgroundColor) {
              syncThemeAttribute();
              break;
            }
          }
        }
      });
    }

    if (!themeObservedRoot && document.documentElement) {
      themeObservedRoot = true;
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
    }
    if (!themeObservedBody && document.body) {
      themeObservedBody = true;
      themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
    }
  }

  function hasNonBlockerElement(nodes) {
    for (const node of nodes) {
      if (node.nodeType === Node.ELEMENT_NODE && (!node.dataset || node.dataset.igBlockerUi !== '1')) {
        return true;
      }
    }
    return false;
  }

  function startMutationObserver() {
    ensureThemeObserver();
    if (STATE.observerActive || !document.documentElement) return;
    STATE.observerActive = true;

    const observer = new MutationObserver((mutations) => {
      let needNavSync = Boolean(
        (storiesNavItem && !storiesNavItem.isConnected) ||
        (observedNavRoot && !observedNavRoot.isConnected)
      );
      const navReadyAndConnected = Boolean(
        observedNavRoot && observedNavRoot.isConnected && storiesNavItem && storiesNavItem.isConnected
      );

      const storiesOnly = isStoriesModeActive() && !isFollowingFeedPage();
      const filterHomepage =
        isHomepagePath() &&
        (storiesOnly ||
          CONFIG.blockSuggestedPosts ||
          CONFIG.blockSponsoredPosts ||
          CONFIG.hideSuggestedAccounts);

      const rootsToFilter = [];
      for (const m of mutations) {
        const targetEl = m.target && m.target.nodeType === Node.ELEMENT_NODE ? m.target : null;

        // Fast-path nav sync gating
        if (!needNavSync) {
          if (observedNavRoot && observedNavRoot.isConnected) {
            if (
              targetEl &&
              observedNavRoot.contains(targetEl) &&
              !targetEl.closest('[data-ig-blocker-ui="1"]') &&
              (hasNonBlockerElement(m.addedNodes) || hasNonBlockerElement(m.removedNodes))
            ) {
              needNavSync = true;
            }
          } else if (
            targetEl &&
            targetEl.tagName !== 'HEAD' &&
            targetEl.tagName !== 'SCRIPT' &&
            targetEl.tagName !== 'STYLE' &&
            !targetEl.closest('main, [role="main"], [data-ig-blocker-ui="1"]')
          ) {
            for (const node of m.addedNodes) {
              if (node.nodeType !== Node.ELEMENT_NODE || (node.dataset && node.dataset.igBlockerUi === '1')) {
                continue;
              }
              if (
                node.tagName === 'NAV' ||
                (node.matches && node.matches('a[href="/"], a[href="/?variant=following"]')) ||
                (node.firstElementChild &&
                  node.querySelector &&
                  node.querySelector('nav, a[href="/"], a[href="/?variant=following"]'))
              ) {
                needNavSync = true;
                break;
              }
            }
          } else if (!navReadyAndConnected && !targetEl) {
            needNavSync = true;
          }
        }

        if (!filterHomepage) continue;

        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.dataset && node.dataset.igBlockerUi === '1') continue;

          const hasChildren = Boolean(node.firstElementChild);
          if (node.tagName === 'ARTICLE') {
            if (!pendingAddedRoots.has(node)) {
              pendingAddedRoots.add(node);
              rootsToFilter.push(node);
            }
            continue;
          }

          if (hasChildren) {
            if (
              (node.querySelector && (node.querySelector('article') || node.querySelector('a[href^="/explore/people"]'))) ||
              (storiesOnly &&
                node.querySelector &&
                node.querySelector('[role="progressbar"], [aria-label*="story" i], a[href^="/stories/"], [role="menu"], ul'))
            ) {
              if (!pendingAddedRoots.has(node)) {
                pendingAddedRoots.add(node);
                rootsToFilter.push(node);
              }
              continue;
            }
          } else if (
            (node.matches && node.matches('a[href="/explore/people/"], a[href="/explore/people"]')) ||
            (storiesOnly && node.matches && node.matches('[role="progressbar"], [aria-label*="story" i], a[href^="/stories/"], [role="menu"], ul'))
          ) {
            if (!pendingAddedRoots.has(node)) {
              pendingAddedRoots.add(node);
              rootsToFilter.push(node);
            }
            continue;
          }

          // Catch skeleton <article> hydration when header/banner mounts in a later mutation
          if ((CONFIG.blockSuggestedPosts || CONFIG.blockSponsoredPosts) && targetEl && targetEl.closest) {
            const parentArticle = targetEl.closest('article');
            if (
              parentArticle &&
              !parentArticle.dataset.igBlockerHidden &&
              !parentArticle.dataset.igBlockerChecked &&
              !pendingAddedRoots.has(parentArticle)
            ) {
              pendingAddedRoots.add(parentArticle);
              rootsToFilter.push(parentArticle);
            }
          }
        }
      }
      pendingAddedRoots.clear();

      for (const root of rootsToFilter) {
        if (root.isConnected) {
          filterHomeRoot(root);
        }
      }

      if (needNavSync) {
        scheduleNavSync();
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
    dbg('Instagram Blocker initialising – version 1.3.1');

    syncThemeAttribute();
    syncStoriesModeFromLocation();
    ensureBaseCSS();
    syncExploreState();
    syncStoriesState();
    patchHistoryAPI();
    bindNavHomeExitListener();

    window.addEventListener('resize', scheduleNavSync, { passive: true });
    window.addEventListener('scroll', hideStoriesTooltip, { passive: true, capture: true });

    handleHomepageRedirect();
    handleReelsDiscoveryBlock();
    syncReelScrollLock();
    startMutationObserver();

    if (document.readyState === 'loading') {
      document.addEventListener('readystatechange', ensureBaseCSS, { passive: true });
      document.addEventListener('DOMContentLoaded', onDOMReady, { once: true });
    } else {
      onDOMReady();
    }
  }

  function onDOMReady() {
    syncThemeAttribute();
    ensureBaseCSS();
    syncExploreState();
    syncStoriesState();
    handleHomepageRedirect();
    syncReelScrollLock();
    syncStoriesNavUI();
    scanHomepage();
    startMutationObserver();
    dbg('DOM ready – all handlers active');
  }

  init();
})();
