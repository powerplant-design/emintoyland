var _navbarInitialized = false;
var _navbarScrollHandler = null;

function initNavbar() {
  var navbar = document.querySelector('.navbar');
  var toggle = document.querySelector('.navbar__toggle');
  var menu = document.querySelector('.navbar__menu');

  if (!toggle || !navbar) return;

  // Detach any previous splash-scroll handler
  if (_navbarScrollHandler) {
    window.removeEventListener('scroll', _navbarScrollHandler);
    _navbarScrollHandler = null;
  }

  var heroSplash = document.querySelector('.hero-splash');

  if (heroSplash) {
    // Homepage reveal: the nav appears once the splash has scrolled up
    // so that only the navbar's height of it remains visible — the
    // slide-down finishes right as the splash leaves the viewport.
    //
    // On mobile the splash is display:none and reports a zero-height
    // rect, which would pin the scrolled state on at page top — there,
    // fall back to the same scrollY rule the other pages use.
    var navHeight = navbar.offsetHeight;
    _navbarScrollHandler = function() {
      if (heroSplash.offsetParent === null) {
        navbar.classList.toggle('scrolled', window.scrollY > 0);
        return;
      }
      var rect = heroSplash.getBoundingClientRect();
      navbar.classList.toggle('scrolled', rect.bottom <= navHeight);
    };
    window.addEventListener('scroll', _navbarScrollHandler, { passive: true });
    _navbarScrollHandler();
  }

  if (!_navbarInitialized) {
    _navbarInitialized = true;

    // Single always-attached scroll handler — bails when observer takes over
    window.addEventListener('scroll', function() {
      if (document.querySelector('.hero-splash')) return;
      navbar.classList.toggle('scrolled', window.scrollY > 0);
    }, { passive: true });

    // Call once to set initial state on non-homepage pages
    if (!heroSplash) {
      navbar.classList.toggle('scrolled', window.scrollY > 0);
    }

    var animTimeout = null;

    function closeMenu(callback) {
      if (navbar.getAttribute('data-state') !== 'active') {
        if (callback) callback();
        return;
      }
      navbar.setAttribute('data-state', 'closing');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.classList.remove('is-active');
      clearTimeout(animTimeout);
      animTimeout = setTimeout(function() {
        navbar.setAttribute('data-state', 'idle');
        if (callback) callback();
      }, 350);
    }

    toggle.addEventListener('click', function() {
      if (navbar.getAttribute('data-state') === 'active') {
        closeMenu();
      } else {
        clearTimeout(animTimeout);
        navbar.setAttribute('data-state', 'active');
        toggle.setAttribute('aria-expanded', 'true');
        toggle.classList.add('is-active');
      }
    });

    if (menu) {
      menu.addEventListener('click', function(e) {
        var link = e.target.closest('.navbar__link');
        if (link && navbar.getAttribute('data-state') === 'active') {
          e.preventDefault();
          e.stopPropagation();
          closeMenu(function() {
            window.location.href = link.getAttribute('href');
          });
        }
      });
    }

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && navbar.getAttribute('data-state') === 'active') {
        closeMenu();
      }
    });
  }
}

export { initNavbar };
