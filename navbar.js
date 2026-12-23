const navbar = document.querySelector(".topbar");
let previousScrollY = window.scrollY;
let scrollDirection = 0;
let directionTravel = 0;
let scrollTicking = false;

function showNavbar() {
  if (navbar.classList.contains("is-hidden")) {
    navbar.classList.remove("is-hidden");
  }
}

function hideNavbar() {
  if (!navbar.classList.contains("is-hidden")) {
    navbar.classList.add("is-hidden");
  }
}

navbar.addEventListener("focusin", showNavbar);
window.addEventListener("scroll", () => {
  if (scrollTicking) return;
  scrollTicking = true;

  window.requestAnimationFrame(() => {
    const currentScrollY = window.scrollY;
    const scrollDelta = currentScrollY - previousScrollY;

    if (currentScrollY <= 1 || navbar.contains(document.activeElement)) {
      scrollDirection = 0;
      directionTravel = 0;
      showNavbar();
    } else if (scrollDelta !== 0) {
      const nextDirection = Math.sign(scrollDelta);
      if (nextDirection !== scrollDirection) {
        scrollDirection = nextDirection;
        directionTravel = 0;
      }

      directionTravel += Math.abs(scrollDelta);
      if (directionTravel >= 1) {
        if (scrollDirection > 0) hideNavbar();
        else showNavbar();
        directionTravel = 0;
      }
    }

    previousScrollY = currentScrollY;
    scrollTicking = false;
  });
}, { passive: true });
