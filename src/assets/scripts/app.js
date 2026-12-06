import { initNavbar } from "./navbar.js";
import { initWorkFilters } from "./work-filters.js";
import { initBlogFilters } from "./blog-filters.js";
import { initLenis } from "./lenis.js";

function updateNavActive() {
  var path = window.location.pathname;
  var pathSegments = path.split('/').filter(Boolean);
  document.querySelectorAll('.navbar__link').forEach(function(link) {
    var href = link.getAttribute('href');
    var hrefSegments = href.split('/').filter(Boolean);
    var match = path === href || (hrefSegments.length && pathSegments.length && hrefSegments[0] === pathSegments[0]);
    link.toggleAttribute('aria-current', match);
  });
}

function updateNavbarBg() {
  var path = window.location.pathname;
  var page = path === '/' ? 'home' : path.split('/').filter(Boolean)[0] || 'home';
  var navbar = document.querySelector('.navbar');
  navbar.className = navbar.className.replace(/navbar--\w+/g, '').trim() + ' navbar--' + page;
}

// One init per page load — no page-swap lifecycle to manage
initNavbar();
initLenis();
initWorkFilters();
initBlogFilters();
updateNavActive();
updateNavbarBg();
