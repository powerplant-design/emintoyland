// Image credit badges — reveal is CSS on hover (desktop) and focus (all).
// Click/tap toggling is touch-only: on hover-capable devices the mouse
// out already hides the badge, so a click must not pin it open.

export function initImgCredits() {
  const badges = document.querySelectorAll(".img-credit");
  if (!badges.length) return;

  // Touch screens report no hover capability for the primary input
  const isTouch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
  if (!isTouch) return;

  const closeAll = (except) => {
    badges.forEach((badge) => {
      if (badge !== except) {
        badge.classList.remove("is-open");
        badge.setAttribute("aria-expanded", "false");
      }
    });
  };

  badges.forEach((badge) => {
    badge.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = badge.classList.toggle("is-open");
      badge.setAttribute("aria-expanded", String(open));
      closeAll(badge);
    });
  });

  // Tapping anywhere else closes any open badge
  document.addEventListener("click", () => closeAll(null));
}
