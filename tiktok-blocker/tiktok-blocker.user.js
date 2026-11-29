// ==UserScript==
// @name         TikTok – Following-Only Feed Blocker
// @namespace    https://github.com/local/tiktok-blocker
// @version      1.1.0
// @description  Removes the For You Page and algorithmically recommended content from TikTok while preserving the Following feed, DMs, search, profiles, and social interactions. Desktop Firefox only.
// @author       local
// @license      MIT
// @match        https://www.tiktok.com/*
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
 * Full audit: see SECURITY.md in the tiktok-blocker folder.
 */

(function () {
  'use strict';

  // Prevent double-initialisation if injected more than once
  if (window.__ttBlockerInitialized) return;
  window.__ttBlockerInitialized = true;

  // ─────────────────────────────────────────────────────────────────────────────
  // CONFIGURATION
  // Each restriction is independently togglable. Set to false to disable.
  // ─────────────────────────────────────────────────────────────────────────────
  const CONFIG = {
    // Redirect the bare homepage (/) and locale roots to /following
    followingOnlyHomepage: true,

    // Block access to /foryou if navigated there directly
    blockFYP: true,

    // Block the /explore and /discover recommendation pages
    blockExplore: true,

    // Block the /live discovery page and LIVE recommendation cards
    blockLiveDiscovery: true,

    // Hide TikTok Shop nav links, product cards, and /shop / /mall pages
    blockShop: true,

    // Hide nav sidebar items for restricted sections (FYP, LIVE, Explore, Shop)
    hideRestrictedNavItems: true,

    // Block auto-advance into recommended videos when watching a single
    // video opened via external link, DM, search, or profile
    blockRecommendedAutoAdvance: true,

    // Hide sponsored / promoted video cards in feeds, where identifiable
    blockSponsoredContent: true,

    // Hide "Suggested accounts" panels
    hideSuggestedAccounts: true,

    // Print non-personal diagnostic information to the browser console.
    // WARNING: Never logs video content, usernames, or message text.
    debugMode: false,
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // INTERNAL STATE  (never persisted, never transmitted)
  // ─────────────────────────────────────────────────────────────────────────────
  const STATE = {
    lastUrl: location.href,
    redirectInProgress: false,
    observerActive: false,
    scrollLockActive: false,
    cameFromFollowingFeed: false,
    fypRedirectsInSession: 0,
  };

  let baseStyleElement = null;
  let scrollLockHandlers = { wheel: null, keydown: null };
  let rafFlushScheduled = false;
  const pendingAddedRoots = new Set();

  // ─────────────────────────────────────────────────────────────────────────────
  // UTILITY HELPERS
  // ─────────────────────────────────────────────────────────────────────────────

  function dbg(...args) {
    if (CONFIG.debugMode) {
      console.log('[TT-Blocker]', ...args);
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

  /** Is this the bare homepage or a locale-prefixed root (e.g. /en/ or /en-US/)? */
  function isRootHomepage(p = location.pathname) {
    return p === '/' || /^\/(?:[a-z]{2}|[a-z]{2}-[A-Za-z]{2,4})\/?$/.test(p);
  }

  /** Is this the explicit /foryou route? */
  function isForYouRoute(p = location.pathname) {
    return p === '/foryou' || p === '/foryou/';
  }

  /** Should the current route redirect to /following? */
  function shouldRedirectToFollowing() {
    if (CONFIG.followingOnlyHomepage && isRootHomepage()) return true;
    if (CONFIG.blockFYP && isForYouRoute()) return true;
    return false;
  }

  /** Is this the Following feed? */
  function isFollowingFeed(p = location.pathname) {
    return p === '/following' || p === '/following/';
  }

  /** Is this a single-video or photo-post permalink? e.g. /@username/video/1234567 */
  function isVideoPermalink(p = location.pathname) {
    return /^\/@[^/]+\/(?:video|photo)\/\d+/.test(p);
  }

  /** Is this a creator profile page? e.g. /@username */
  function isProfilePage(p = location.pathname) {
    return /^\/@[^/]+\/?$/.test(p);
  }

  /** Is this a DM / inbox page? */
  function isDMPage(p = location.pathname) {
    return p.startsWith('/messages') || p.startsWith('/inbox');
  }

  /** Is this the Explore / Discover page? */
  function isExplorePage(p = location.pathname) {
    return p === '/explore' || p.startsWith('/explore/') || p === '/discover' || p.startsWith('/discover/');
  }

  /** Is this the LIVE discovery page? (Does not block /@username/live opened intentionally) */
  function isLivePage(p = location.pathname) {
    return p === '/live' || p.startsWith('/live/');
  }

  /** Is this a TikTok Shop / Mall page? */
  function isShopPage(p = location.pathname) {
    return p === '/shop' || p.startsWith('/shop/') || p === '/mall' || p.startsWith('/mall/');
  }

  /** Is the current page blocked by an overlay? */
  function isCurrentPageBlocked() {
    return (
      (CONFIG.blockExplore && isExplorePage()) ||
      (CONFIG.blockLiveDiscovery && isLivePage()) ||
      (CONFIG.blockShop && isShopPage())
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // BLOCKED PAGE OVERLAY & MEDIA SILENCING
  // ─────────────────────────────────────────────────────────────────────────────

  function pauseAndMuteMediaInRoot(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('video, audio').forEach((media) => {
      try {
        media.muted = true;
        media.pause();
      } catch {
        // Ignore media elements not yet ready
      }
    });
  }

  function showBlockedOverlay(message) {
    document.documentElement.setAttribute('data-tt-blocker-blocked', '1');
    pauseAndMuteMediaInRoot(document);

    if (!document.body) return;

    const existing = document.getElementById('tt-blocker-overlay');
    if (existing) {
      const heading = existing.querySelector('h1');
      if (heading) heading.textContent = message;
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'tt-blocker-overlay';
    overlay.setAttribute('role', 'main');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:999999',
      'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center',
      'background:#000', 'color:#fff', 'font-family:system-ui,sans-serif',
      'text-align:center', 'padding:2rem',
    ].join(';');

    overlay.innerHTML = `
      <div style="max-width:420px">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round"
            d="M18.364 18.364A9 9 0 1 1 5.636 5.636a9 9 0 0 1 12.728 12.728z"/>
          <path stroke-linecap="round" stroke-linejoin="round" d="M15 9l-6 6"/>
        </svg>
        <h1 style="font-size:1.3rem;font-weight:600;margin:1rem 0 0.5rem"></h1>
        <p style="color:#aaa;font-size:0.9rem;margin:0 0 1.5rem">
          This section has been restricted by the TikTok Blocker userscript.
        </p>
        <a href="/following"
           style="display:inline-block;background:#fe2c55;color:#fff;padding:0.6rem 1.4rem;border-radius:4px;text-decoration:none;font-weight:600">
          Go to Following feed
        </a>
      </div>
    `;

    overlay.querySelector('h1').textContent = message;
    document.body.appendChild(overlay);
    dbg('Blocked overlay shown:', message);
  }

  function removeBlockedOverlay() {
    document.documentElement.removeAttribute('data-tt-blocker-blocked');
    const existing = document.getElementById('tt-blocker-overlay');
    if (existing) existing.remove();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CSS INJECTION  (applied at document-start to minimise content flash)
  // Uses semantic selectors, data-e2e attributes, and href patterns.
  // ─────────────────────────────────────────────────────────────────────────────

  function buildBaseCSS() {
    const navSelectors = [];
    if (CONFIG.hideRestrictedNavItems) {
      if (CONFIG.blockFYP) {
        navSelectors.push(
          'a[href="/foryou"]',
          'a[href^="/foryou?"]',
          '[data-e2e="nav-foryou"]',
          '[data-e2e="foryou-tab"]',
          '[data-e2e="channel-item-for-you"]',
          '[data-e2e="recommend-tab"]',
          '[data-e2e="feed-recommend"]'
        );
      }
      if (CONFIG.blockLiveDiscovery) {
        navSelectors.push(
          'a[href="/live"]',
          'a[href^="/live/"]',
          'a[href^="/live?"]',
          '[data-e2e="nav-live"]',
          '[data-e2e="live-tab"]',
          '[data-e2e="live-card"]',
          '[data-e2e="room-card"]'
        );
      }
      if (CONFIG.blockExplore) {
        navSelectors.push(
          'a[href="/explore"]',
          'a[href^="/explore/"]',
          'a[href^="/explore?"]',
          'a[href="/discover"]',
          'a[href^="/discover/"]',
          '[data-e2e="nav-explore"]',
          '[data-e2e="explore-tab"]'
        );
      }
      if (CONFIG.blockShop) {
        navSelectors.push(
          'a[href="/shop"]',
          'a[href^="/shop/"]',
          'a[href^="/shop?"]',
          'a[href="/mall"]',
          'a[href^="/mall/"]',
          '[data-e2e="nav-shop"]',
          '[data-e2e="shop-tab"]',
          '[data-e2e="shop-product-card"]',
          '[data-e2e="mall-product-card"]'
        );
      }
    }

    return /* css */`
      /* ── Hide underlying page when a restricted overlay is active ── */
      html[data-tt-blocker-blocked="1"] main {
        display: none !important;
      }

      /* ── Hide related video sidebar & next-video buttons on individual videos ── */
      html[data-tt-blocker-scroll-lock="1"] [data-e2e="related-video-list"],
      html[data-tt-blocker-scroll-lock="1"] [data-e2e="recommend-video-list"],
      html[data-tt-blocker-scroll-lock="1"] button[aria-label*="next video" i],
      html[data-tt-blocker-scroll-lock="1"] button[aria-label*="previous video" i] {
        display: none !important;
      }

      /* ── Restricted navigation sidebar items & recommendation cards ── */
      ${navSelectors.length ? `${navSelectors.join(',\n')} { display: none !important; }` : ''}

      /* ── Sponsored / promoted content labels ── */
      ${CONFIG.blockSponsoredContent ? `
        [data-e2e="video-card"]:has([data-e2e="video-sponsored-label"]),
        [data-e2e="recommend-list-item-container"]:has([data-e2e="video-sponsored-label"]),
        [class*="DivVideoCard"]:has([data-e2e="video-sponsored-label"]),
        [class*="DivItemContainer"]:has([data-e2e="video-sponsored-label"]) {
          display: none !important;
        }
      ` : ''}

      /* ── "Suggested accounts" aside panels ── */
      ${CONFIG.hideSuggestedAccounts ? `
        [data-e2e="recommend-user-card"],
        [data-e2e="user-recommend-list"],
        [data-e2e="channel-item-suggested"],
        [data-e2e="suggested-accounts"] {
          display: none !important;
        }
      ` : ''}
    `;
  }

  function ensureBaseCSS() {
    if (baseStyleElement && baseStyleElement.isConnected) return;

    if (!baseStyleElement) {
      baseStyleElement = document.createElement('style');
      baseStyleElement.id = 'tt-blocker-base-css';
      baseStyleElement.textContent = buildBaseCSS();
    }

    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(baseStyleElement);
      dbg('Base CSS injected');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // FOLLOWING-FEED REDIRECT
  // Uses location.replace('/following') so TikTok loads the Following feed cleanly
  // without rendering FYP behind a fake URL or creating a Back-button trap.
  // ─────────────────────────────────────────────────────────────────────────────

  function handleFYPRedirect() {
    if (!shouldRedirectToFollowing()) return;
    if (STATE.redirectInProgress) return;
    if (STATE.fypRedirectsInSession >= 3) return;

    STATE.redirectInProgress = true;
    STATE.fypRedirectsInSession += 1;
    dbg('FYP detected – redirecting to /following');
    location.replace('/following');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // RESTRICTED PAGE HANDLER
  // ─────────────────────────────────────────────────────────────────────────────

  function handleRestrictedPage() {
    if (CONFIG.blockExplore && isExplorePage()) {
      showBlockedOverlay('Explore recommendations are disabled');
      return;
    }
    if (CONFIG.blockLiveDiscovery && isLivePage()) {
      showBlockedOverlay('LIVE discovery is disabled');
      return;
    }
    if (CONFIG.blockShop && isShopPage()) {
      showBlockedOverlay('TikTok Shop is disabled');
      return;
    }
    removeBlockedOverlay();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SCROLL-LOCK FOR INDIVIDUALLY OPENED VIDEOS
  // Applied only when viewing an individual permalink not opened from /following.
  // Normal scrolling inside /following and inside comment lists is preserved.
  // ─────────────────────────────────────────────────────────────────────────────

  function isCommentOrInputTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest(
        '[data-e2e="comment-list"], [class*="CommentList"], [class*="CommentContainer"], ' +
        'form, input, textarea, select, [contenteditable="true"], [role="textbox"]'
      )
    );
  }

  function isPlayerContainer(target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (isCommentOrInputTarget(target)) return false;
    return Boolean(
      target.closest('[data-e2e="browse-video"]') ||
      target.closest('[data-e2e="video-player"]') ||
      target.closest('[class*="DivVideoFeed"]') ||
      target.closest('[class*="DivSwiper"]') ||
      target.closest('[class*="DivVideoWrapper"]') ||
      target.closest('video')
    );
  }

  function activateScrollLock() {
    if (!CONFIG.blockRecommendedAutoAdvance) return;
    document.documentElement.setAttribute('data-tt-blocker-scroll-lock', '1');
    if (STATE.scrollLockActive) return;
    STATE.scrollLockActive = true;

    scrollLockHandlers.wheel = (evt) => {
      if (!isVideoPermalink()) return;
      if (isPlayerContainer(evt.target)) {
        evt.preventDefault();
        evt.stopPropagation();
        dbg('Scroll-lock: blocked wheel advance in video player');
      }
    };

    scrollLockHandlers.keydown = (evt) => {
      if (!isVideoPermalink()) return;
      if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(evt.key)) return;
      if (isCommentOrInputTarget(document.activeElement)) return;
      evt.preventDefault();
      evt.stopPropagation();
      dbg('Scroll-lock: blocked keyboard advance in video player');
    };

    document.addEventListener('wheel', scrollLockHandlers.wheel, { capture: true, passive: false });
    document.addEventListener('keydown', scrollLockHandlers.keydown, { capture: true });
    dbg('Scroll-lock activated for individually opened video');
  }

  function deactivateScrollLock() {
    document.documentElement.removeAttribute('data-tt-blocker-scroll-lock');
    if (!STATE.scrollLockActive) return;
    STATE.scrollLockActive = false;

    if (scrollLockHandlers.wheel) {
      document.removeEventListener('wheel', scrollLockHandlers.wheel, { capture: true });
    }
    if (scrollLockHandlers.keydown) {
      document.removeEventListener('keydown', scrollLockHandlers.keydown, { capture: true });
    }
    scrollLockHandlers = { wheel: null, keydown: null };
    dbg('Scroll-lock deactivated');
  }

  function handleVideoPermalink() {
    if (!isVideoPermalink()) {
      deactivateScrollLock();
      return;
    }

    if (STATE.cameFromFollowingFeed) {
      dbg('Video opened from Following feed – scroll-lock not applied');
      deactivateScrollLock();
      return;
    }

    activateScrollLock();
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // FEED CONTENT FILTERING (MutationObserver-driven)
  // ─────────────────────────────────────────────────────────────────────────────

  function evaluateVideoCard(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.dataset.ttBlockerChecked) return;
    node.dataset.ttBlockerChecked = '1';

    // Preserve profiles, DMs, and individual permalinks
    if (isVideoPermalink() || isProfilePage() || isDMPage()) return;

    if (CONFIG.blockSponsoredContent) {
      const sponsored = node.querySelector && node.querySelector('[data-e2e="video-sponsored-label"]');
      if (sponsored) {
        node.style.setProperty('display', 'none', 'important');
        dbg('Hidden a sponsored video card');
      }
    }
  }

  function processAddedRoot(root) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE || !root.isConnected) return;

    if (isCurrentPageBlocked()) {
      pauseAndMuteMediaInRoot(root);
      return;
    }

    if (!CONFIG.blockSponsoredContent) return;

    if (
      root.dataset &&
      (root.dataset.e2e === 'recommend-list-item-container' || root.dataset.e2e === 'video-card')
    ) {
      evaluateVideoCard(root);
    }

    if (root.querySelectorAll) {
      root
        .querySelectorAll('[data-e2e="recommend-list-item-container"], [data-e2e="video-card"]')
        .forEach(evaluateVideoCard);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // SPA NAVIGATION HANDLER
  // ─────────────────────────────────────────────────────────────────────────────

  function onNavigate() {
    const currentUrl = location.href;
    if (currentUrl === STATE.lastUrl) return;

    // Evaluate previous URL BEFORE updating STATE.lastUrl
    const prevPath = safePathname(STATE.lastUrl);
    STATE.cameFromFollowingFeed = isFollowingFeed(prevPath);
    STATE.lastUrl = currentUrl;
    STATE.redirectInProgress = false;

    if (isFollowingFeed()) {
      STATE.fypRedirectsInSession = 0;
    }

    dbg('SPA navigation →', location.pathname);

    handleFYPRedirect();
    handleRestrictedPage();
    handleVideoPermalink();
  }

  function patchHistoryAPI() {
    if (history.__ttBlockerPatched) return;
    history.__ttBlockerPatched = true;

    const wrap = (original) =>
      function (...args) {
        const result = original.apply(this, args);
        window.dispatchEvent(new Event('tt-blocker-navigate'));
        return result;
      };

    history.pushState = wrap(history.pushState);
    history.replaceState = wrap(history.replaceState);

    window.addEventListener('popstate', onNavigate);
    window.addEventListener('tt-blocker-navigate', onNavigate);
    dbg('History API patched for SPA navigation');
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // MUTATIONOBSERVER – batches added subtrees via rAF without dropping nodes
  // ─────────────────────────────────────────────────────────────────────────────

  function flushPendingMutations() {
    rafFlushScheduled = false;
    if (pendingAddedRoots.size === 0) return;

    const roots = Array.from(pendingAddedRoots);
    pendingAddedRoots.clear();

    for (const root of roots) {
      processAddedRoot(root);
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
    if (STATE.observerActive) return;
    STATE.observerActive = true;

    const observer = new MutationObserver((mutations) => {
      const blocked = isCurrentPageBlocked();
      if (!blocked && !CONFIG.blockSponsoredContent) return;

      let queued = false;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (
            blocked ||
            (node.dataset &&
              (node.dataset.e2e === 'recommend-list-item-container' ||
               node.dataset.e2e === 'video-card')) ||
            (node.querySelector &&
              node.querySelector('[data-e2e="video-sponsored-label"]'))
          ) {
            pendingAddedRoots.add(node);
            queued = true;
          }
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
    dbg('TikTok Blocker initialising – version 1.1.0');

    ensureBaseCSS();
    patchHistoryAPI();

    STATE.cameFromFollowingFeed = false;
    handleFYPRedirect();

    if (isCurrentPageBlocked()) {
      document.documentElement.setAttribute('data-tt-blocker-blocked', '1');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDOMReady, { once: true });
    } else {
      onDOMReady();
    }
  }

  function onDOMReady() {
    ensureBaseCSS();
    handleRestrictedPage();
    handleVideoPermalink();
    startMutationObserver();
    dbg('DOM ready – all handlers active');
  }

  init();
})();
