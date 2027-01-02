/* Injected by the Mac app into every page, at document start. The app runs the site straight from
   the files inside the app (file:// addresses), so this script adapts the few things that only work
   on the live web server. It does nothing when the site is opened normally on the web. */
(function () {
  'use strict';
  if (location.protocol !== 'file:') return;
  var LIVE = 'https://games.multiportllc.com';
  var marker = '/Contents/Resources/site/';
  var at = location.href.indexOf(marker);
  var SITE = at > -1 ? location.href.slice(0, at + marker.length) : null;   // file:///.../site/

  try { localStorage.setItem('mp_desktop_app', '1'); } catch (e) {}

  // The page's root element may not exist yet when this runs, so wait for it.
  function withRoot(fn) {
    if (document.documentElement) { fn(document.documentElement); return; }
    var mo = new MutationObserver(function () {
      if (document.documentElement) { mo.disconnect(); fn(document.documentElement); }
    });
    mo.observe(document, { childList: true });
  }
  withRoot(function (root) {
    root.classList.add('app-mode');
    // Light mode for the Mac web view, for speed and for a readable top bar. Blurred "glass" panels over a running game, a
    // background fixed in place, and big soft shadows are what make games laggy on lighter Macs (and blurred panels could
    // make text and images in the top bar disappear). So the app uses plain translucent panels instead. Games themselves
    // are not touched.
    var st = document.createElement('style');
    st.textContent =
      'html.app-mode *,html.app-mode *::before,html.app-mode *::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' +
      'html.app-mode body,html.app-mode body.home{background-attachment:scroll!important}' +
      'html.app-mode .game-frame,html.app-mode .game-instructions,html.app-mode .back-btn,html.app-mode .sfx-toggle{box-shadow:none!important}' +
      'html.app-mode .game-frame{background:#0b0b14!important}' +
      'html.app-mode body.home .glass{background:rgba(255,255,255,.88)!important}' +
      'html.app-mode .glass::after{display:none}';
    root.appendChild(st);
  });

  // Menu item "Update App" in the site's own menu (the app answers through its message handler).
  document.addEventListener('DOMContentLoaded', function () {
    var bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mpgApp;
    var menu = document.getElementById('header-menu');
    if (!bridge || !menu || document.getElementById('update-app-btn')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'menu-item'; b.id = 'update-app-btn';
    var ic = document.createElement('span'); ic.className = 'menu-icon';
    if (window.Icons && window.Icons.html) ic.innerHTML = window.Icons.html('replay');
    var tx = document.createElement('span'); tx.textContent = 'Update App';
    b.appendChild(ic); b.appendChild(tx);
    b.addEventListener('click', function () { try { bridge.postMessage('update'); } catch (e) {} });
    menu.insertBefore(b, document.getElementById('auth-btns') || null);
  });

  // 1. The live site's API (leaderboards, bug reports, AI finder, sign-in) needs the internet.
  var realFetch = window.fetch;
  if (realFetch) {
    window.fetch = function (input, init) {
      try {
        if (typeof input === 'string' && input.charAt(0) === '/' && input.indexOf('//') !== 0) input = LIVE + input;
        else if (input && input.url && /^file:\/\/\/api\//.test(input.url)) input = new Request(LIVE + input.url.replace(/^file:\/\//, ''), input);
      } catch (e) {}
      return realFetch.call(this, input, init);
    };
  }

  // 2. Pages and links. The web server turns /games/snake into games/snake.html and /x/ into /x/index.html;
  //    a folder on disk does not, so add that here. Links starting with "/" mean "this site".
  function localTarget(attr, resolved) {
    if (/^\/api\//.test(attr)) return LIVE + attr;                       // API and sign-in start on the live site
    if (/^\/downloads\//.test(attr)) return LIVE + attr;
    var u;
    try { u = new URL(attr.charAt(0) === '/' && attr.indexOf('//') !== 0 && SITE ? SITE + attr.slice(1) : resolved); } catch (e) { return null; }
    if (u.protocol !== 'file:') return null;
    var p = u.pathname;
    if (/\/$/.test(p)) p += 'index.html';
    else if (!/\.[A-Za-z0-9]+$/.test(p.split('/').pop())) p += '.html';
    u.pathname = p;
    return u.toString();
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var attr = a.getAttribute('href');
    if (!attr || attr.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(attr)) return;
    var dest = null;
    if (/^https?:\/\//i.test(attr)) {
      // External link: open it in this window (the web view has no separate tabs)
      if (a.target === '_blank') dest = attr; else return;
    } else {
      dest = localTarget(attr, a.href);
    }
    if (dest && dest !== a.href) { e.preventDefault(); location.href = dest; }
    else if (dest && a.target === '_blank') { e.preventDefault(); location.href = dest; }
  }, true);
})();
