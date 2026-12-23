const navbar = document.querySelector(".topbar");
let previousScrollY = window.scrollY;
let scrollTicking = false;

function showNavbar() {
  navbar.classList.remove("is-hidden");
}

navbar.addEventListener("focusin", showNavbar);
window.addEventListener("scroll", () => {
  if (scrollTicking) return;
  scrollTicking = true;

  window.requestAnimationFrame(() => {
    const currentScrollY = window.scrollY;
    const scrollDelta = currentScrollY - previousScrollY;

    if (currentScrollY <= 80 || navbar.contains(document.activeElement) || scrollDelta < -1) {
      showNavbar();
    } else if (scrollDelta > 1) {
      navbar.classList.add("is-hidden");
    }

    previousScrollY = currentScrollY;
    scrollTicking = false;
  });
}, { passive: true });
