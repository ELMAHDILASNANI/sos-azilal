const root = document.documentElement;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lowPower = (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2) ||
  (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4 &&
    window.matchMedia("(max-width: 900px)").matches) ||
  window.matchMedia("(max-width: 390px)").matches;

if (lowPower) root.classList.add("motion-lite");

document.addEventListener("visibilitychange", () => {
  root.classList.toggle("page-hidden", document.hidden);
});
root.classList.toggle("page-hidden", document.hidden);

const hero = document.querySelector(".hero");
const heroArt = hero?.querySelector(".hero-art-responsive");
const heroPicture = heroArt?.querySelector("picture");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

if (!reducedMotion && !lowPower && finePointer && heroArt && heroPicture) {
  let pointerFrame = 0;

  heroArt.addEventListener("pointermove", (event) => {
    if (pointerFrame) return;
    pointerFrame = requestAnimationFrame(() => {
      const bounds = heroArt.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      heroPicture.style.setProperty("--parallax-x", `${x * -12}px`);
      heroPicture.style.setProperty("--parallax-y", `${y * -8}px`);
      pointerFrame = 0;
    });
  }, { passive: true });

  heroArt.addEventListener("pointerleave", () => {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    heroPicture.style.setProperty("--parallax-x", "0px");
    heroPicture.style.setProperty("--parallax-y", "0px");
  });
}

if (!reducedMotion && "IntersectionObserver" in window) {
  const revealGroups = [
    [".section-intro", 0],
    [".service-grid .service-card", 90],
    [".steps .step-card", 100],
    [".request-section .request-copy", 0],
    [".request-section .request-card", 100],
    [".contact-section > *", 100],
    [".legal details", 0],
    ["footer > *", 80]
  ];

  revealGroups.forEach(([selector, stagger]) => {
    const items = [...document.querySelectorAll(selector)];
    const groups = new Map();

    items.forEach((item) => {
      const siblings = groups.get(item.parentElement) || [];
      siblings.push(item);
      groups.set(item.parentElement, siblings);
    });

    groups.forEach((siblings) => {
      siblings.forEach((item, index) => {
        item.dataset.reveal = "";
        item.style.setProperty("--reveal-delay", `${Math.min(index, 3) * stagger}ms`);
      });
    });
  });

  if (document.querySelector("[data-reveal]")) {
    root.classList.add("motion-ready");
    const observer = new IntersectionObserver((entries, activeObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        activeObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12 });

    document.querySelectorAll("[data-reveal]").forEach((item) => observer.observe(item));
  }
}
