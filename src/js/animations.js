/* OHO COFFE CO. — Motion layer (scroll reveals and small UI touches).
   Loaded in <head> without defer so the "anim" class exists before first paint.
   Works only by adding/removing classes; it never edits content or existing handlers. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  root.classList.add('anim');

  // Elements that exist in index.html and should fade up as they scroll into view.
  var STATIC_TARGETS = [
    '[data-view="home"] .story-band .split-grid > *',
    '[data-view="home"] .section-head',
    '[data-view="menu"] .page-header',
    '[data-view="menu"] .filter-bar',
    '[data-view="offers"] .page-header',
    '[data-view="about"] .story-intro > *',
    '[data-view="contact"] .page-header',
    '[data-view="contact"] .container > .grid-2 > *',
    '[data-view="reviews"] .page-header',
    '.footer-grid > div'
  ].join(',');

  // Containers filled by app.js through innerHTML. Their children are revealed as they appear.
  var DYNAMIC_GRIDS = [
    '#home-featured-grid',
    '#home-recommendations-grid',
    '#home-privileges-grid',
    '#menu-products-grid',
    '#offers-coupons-grid',
    '#reviews-page-grid'
  ];

  var HOLD = 1400; // ms the "rv-in" class stays on, so re-renders do not replay it
  var seen = Object.create(null); // keys of cards already revealed, per grid

  var io = new IntersectionObserver(function (entries) {
    var order = 0;
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      var el = entry.target;
      io.unobserve(el);
      el.style.setProperty('--rv-delay', Math.min(order++, 5) * 90 + 'ms');
      el.classList.remove('rv');
      el.classList.add('rv-in');
      setTimeout(function () {
        el.classList.remove('rv-in');
        el.style.removeProperty('--rv-delay');
      }, HOLD + order * 90);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });

  function track(el) {
    if (!el.isConnected || el.classList.contains('rv') || el.classList.contains('rv-in')) return;
    el.classList.add('rv');
    io.observe(el);
  }

  function cardKey(el) {
    var id = el.querySelector('[data-id]');
    return id ? id.getAttribute('data-id') : (el.textContent || '').trim().slice(0, 80);
  }

  function watchGrid(grid) {
    var gridId = grid.id;
    seen[gridId] = seen[gridId] || Object.create(null);

    function handle(nodes) {
      Array.prototype.forEach.call(nodes, function (node) {
        if (node.nodeType !== 1) return;
        var key = cardKey(node);
        // A card that was already revealed (e.g. the grid re-rendered after "Add to cart") stays put.
        if (seen[gridId][key]) return;
        seen[gridId][key] = true;
        track(node);
      });
    }

    handle(grid.children);
    new MutationObserver(function (records) {
      records.forEach(function (r) { handle(r.addedNodes); });
    }).observe(grid, { childList: true });
  }

  function init() {
    document.querySelectorAll(STATIC_TARGETS).forEach(track);
    DYNAMIC_GRIDS.forEach(function (sel) {
      var grid = document.querySelector(sel);
      if (grid) watchGrid(grid);
    });

    // Sticky navbar gets a soft shadow once the page scrolls.
    var nav = document.querySelector('.navbar');
    if (nav) {
      var onScroll = function () { nav.classList.toggle('is-scrolled', window.scrollY > 8); };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    // Page transitions only after the first in-app navigation (the hero has its own intro).
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-nav]')) root.classList.add('navigated');
    }, true);

    // Menu: replay a gentle entrance when the category changes (not on every keystroke or cart update).
    var menuGrid = document.getElementById('menu-products-grid');
    var filterBar = document.getElementById('menu-filter-bar');
    if (menuGrid && filterBar) {
      filterBar.addEventListener('click', function (e) {
        if (!e.target.closest('.filter-tab')) return;
        // app.js re-renders synchronously in its own handler; flag the new cards afterwards.
        requestAnimationFrame(function () {
          Array.prototype.forEach.call(menuGrid.children, function (c) {
            c.classList.remove('rv', 'rv-in');
            io.unobserve(c);
          });
          menuGrid.classList.add('grid-refresh');
          setTimeout(function () { menuGrid.classList.remove('grid-refresh'); }, 900);
        });
      });
    }

    // Hero caption and counter ease in when the slide changes.
    ['hero-caption', 'hero-number'].forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      new MutationObserver(function () {
        node.classList.remove('swap');
        void node.offsetWidth; // restart the animation
        node.classList.add('swap');
      }).observe(node, { childList: true, characterData: true, subtree: true });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
