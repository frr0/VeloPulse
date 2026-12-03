// @ts-check
/*
 * Recovery from bundles the browser cache holds in a wrong form.
 *
 * A deploy can leave the cache holding index.html under a bundle's URL, with
 * the year-long immutable cache of /assets/*, so a plain reload fails the same
 * way. This finds those entries and fetches them again, bypassing the cache,
 * then reloads.
 *
 * A plain script outside the hashed bundles (served with revalidation), loaded
 * before the entry module, so it still runs when the entry bundle itself is
 * the broken file. The app calls window.velobergRepair from its
 * vite:preloadError handler (src/main.tsx) when a lazy view fails to load.
 */
(function () {
  var RELOAD_KEY = 'veloberg_preload_reload_at';
  var RELOAD_GAP_MS = 15000;
  var TIMEOUT_MS = 10000;
  // Bundle file names as they appear inside the built bundles ("./FitnessView-abc.js", "./map-abc.css").
  var BUNDLE_REF = /["'`](\.\/[\w.-]+\.(?:js|css))["'`]/g;
  var started = false;

  /** @param {string} url */
  function isOwnBundle(url) {
    try {
      var parsed = new URL(url, location.href);
      return parsed.origin === location.origin && /\/assets\/[^/]+\.(?:js|css)$/.test(parsed.pathname);
    } catch (e) {
      return false;
    }
  }

  /** @param {string} url */
  function isScript(url) {
    return /\.js$/.test(new URL(url).pathname);
  }

  /** The bundles index.html names: entry scripts, preloaded modules, stylesheets. */
  function pageBundles() {
    var urls = [];
    var nodes = document.querySelectorAll(
      'script[type="module"][src], link[rel="modulepreload"][href], link[rel="stylesheet"][href]',
    );
    for (var i = 0; i < nodes.length; i++) {
      var node = /** @type {HTMLScriptElement & HTMLLinkElement} */ (nodes[i]);
      var url = node.src || node.href;
      if (isOwnBundle(url)) urls.push(new URL(url, location.href).href);
    }
    return urls;
  }

  /**
   * True when a bundle's response is not what the bundle should be (index.html
   * or an error page in place of the script or stylesheet).
   * @param {Response} response
   * @param {string} url
   */
  function isBroken(response, url) {
    var type = response.headers.get('content-type') || '';
    return !response.ok || (isScript(url) ? type.indexOf('javascript') < 0 : type.indexOf('css') < 0);
  }

  /** @param {Response} response @param {string} url */
  async function bundleRefs(response, url) {
    if (!isScript(url)) return [];
    var code = await response.text();
    return Array.from(code.matchAll(BUNDLE_REF), function (match) {
      return new URL(match[1], url).href;
    });
  }

  /**
   * How to read a bundle from the browser cache without the network:
   * 'only-if-cached' where supported (the entry bundle, just loaded, is in the
   * cache), else 'force-cache' (the network only for what is not cached).
   * @param {string | undefined} probe
   * @param {AbortSignal} signal
   * @returns {Promise<RequestCache>}
   */
  async function cacheReadMode(probe, signal) {
    if (!probe) return 'force-cache';
    try {
      await fetch(probe, { cache: 'only-if-cached', mode: 'same-origin', signal: signal });
      return 'only-if-cached';
    } catch (e) {
      return 'force-cache';
    }
  }

  /**
   * Walks the bundles from `start` through the ones they name, reading each
   * from the browser cache, and fetches again (bypassing the cache) only those
   * the cache holds in a wrong form. Reading the cache is local, so the walk is
   * quick even over the whole app; the network is used for the broken files.
   * @param {string[]} start
   * @param {AbortSignal} signal
   */
  async function repairCache(start, signal) {
    var mode = await cacheReadMode(start[start.length - 1], signal);
    var seen = new Set();
    var level = start;
    while (level.length > 0) {
      level = level.filter(function (url) {
        if (seen.has(url)) return false;
        seen.add(url);
        return true;
      });
      var found = await Promise.all(
        level.map(async function (url) {
          try {
            var cached = await fetch(url, { cache: mode, mode: 'same-origin', signal: signal });
            if (!isBroken(cached, url)) return bundleRefs(cached, url);
          } catch (e) {
            // Not in the cache: nothing to repair here (it loads from the network).
            return [];
          }
          try {
            var fresh = await fetch(url, { cache: 'reload', signal: signal });
            return fresh.ok ? bundleRefs(fresh, url) : [];
          } catch (e) {
            return [];
          }
        }),
      );
      level = found.flat();
    }
  }

  /**
   * Whether the page reloaded for a repair moments ago. Kept in sessionStorage
   * and in history.state, which survives a reload too, so a missing file does
   * not reload the page in a loop when storage is blocked.
   */
  function reloadedRecently() {
    var last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    } catch (e) {
      // storage blocked
    }
    var state = history.state;
    if (state && typeof state[RELOAD_KEY] === 'number') last = Math.max(last, state[RELOAD_KEY]);
    return Date.now() - last < RELOAD_GAP_MS;
  }

  function markReload() {
    var now = Date.now();
    try {
      sessionStorage.setItem(RELOAD_KEY, String(now));
    } catch (e) {
      // storage blocked: history.state below still holds it
    }
    try {
      var state = Object.assign({}, history.state);
      state[RELOAD_KEY] = now;
      history.replaceState(state, '');
    } catch (e) {
      // no history state either: at worst one more reload
    }
  }

  /** Covers the page while the bundles load again, so the broken view does not show. */
  function showUpdating() {
    if (!document.body) return;
    var it = (document.documentElement.lang || navigator.language || '').toLowerCase().indexOf('it') === 0;
    var cover = document.createElement('div');
    cover.setAttribute('role', 'status');
    cover.textContent = it ? "Aggiornamento dell'app..." : 'Updating the app...';
    cover.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
      'background:#090a0e;color:#989dab;font:14px system-ui,sans-serif;';
    document.body.appendChild(cover);
  }

  /**
   * Repairs the cached bundles, starting from the failed one when its URL is
   * known (Safari's import error carries none) and from the page's own, then
   * reloads. At most once every 15 s.
   * @param {string | undefined} failedUrl
   * @returns {boolean} false when a reload already happened moments ago
   */
  function repair(failedUrl) {
    if (started) return true;
    if (reloadedRecently()) return false;
    started = true;
    markReload();
    showUpdating();
    var start = (failedUrl && isOwnBundle(failedUrl) ? [new URL(failedUrl, location.href).href] : []).concat(
      pageBundles(),
    );
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, TIMEOUT_MS);
    repairCache(start, controller.signal)
      .catch(function () {})
      .then(function () {
        clearTimeout(timer);
        location.reload();
      });
    return true;
  }

  // @ts-ignore: global read by src/main.tsx
  window.velobergRepair = repair;

  // A script, preloaded module or stylesheet of ours that fails to load: the
  // ones of index.html (also when a module they import is the broken file) and
  // the ones Vite adds for a lazy view.
  window.addEventListener(
    'error',
    function (event) {
      var target = /** @type {any} */ (event.target);
      if (!target || (target.tagName !== 'SCRIPT' && target.tagName !== 'LINK')) return;
      var url = target.src || target.href;
      if (isOwnBundle(url)) repair(url);
    },
    true,
  );

  /** @param {HTMLLinkElement} link */
  function isEmptySheet(link) {
    try {
      return !link.sheet || link.sheet.cssRules.length === 0;
    } catch (e) {
      return false;
    }
  }

  // A stylesheet with the wrong content is dropped without an error event (the
  // browser keeps an empty sheet): once the page has loaded, a stylesheet of
  // ours with no rules is broken.
  window.addEventListener('load', function () {
    var links = document.querySelectorAll('link[rel="stylesheet"][href]');
    for (var i = 0; i < links.length; i++) {
      var link = /** @type {HTMLLinkElement} */ (links[i]);
      if (isOwnBundle(link.href) && isEmptySheet(link)) {
        repair(link.href);
        return;
      }
    }
  });
})();
