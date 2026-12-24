const hero = document.querySelector(".hero");
const background = hero?.querySelector(".landscape-image");
const title = hero?.querySelector(".hero-glass-title");
const glassImage = title?.querySelector("#hero-glass-image");

if (hero && background && title && glassImage) {
  const word = [...title.querySelectorAll(".hero-glass-type")];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function positionFraction(value, fallback) {
    if (value === "left" || value === "top") return 0;
    if (value === "right" || value === "bottom") return 1;
    if (value === "center") return 0.5;
    return value.endsWith("%") ? Number.parseFloat(value) / 100 : fallback;
  }

  function updateTitle() {
    const width = hero.clientWidth;
    const height = hero.clientHeight;
    if (!width || !height) return;

    title.setAttribute("viewBox", `0 0 ${width} ${height}`);
    title.setAttribute("width", width);
    title.setAttribute("height", height);

    const mobile = window.matchMedia("(max-width: 620px)").matches;
    const centerX = mobile ? width / 2 : width * 0.29;
    const baseline = height * (mobile ? 0.31 : 0.52);
    const fontSize = mobile
      ? clamp(width * 0.31, 92, 160)
      : clamp(width * 0.16, 120, 270);
    const textWidth = width * (mobile ? 0.94 : 0.55);
    const scaleY = mobile ? 1.2 : 1.32;

    word.forEach((text) => {
      text.setAttribute("x", centerX);
      text.setAttribute("y", baseline);
      text.setAttribute("font-size", fontSize);
      text.setAttribute("textLength", textWidth);
      text.setAttribute("transform", `translate(0 ${baseline * (1 - scaleY)}) scale(1 ${scaleY})`);
    });
    document.querySelector("#hero-glass-shadow")?.setAttribute("y", baseline + 3);

    if (!background.naturalWidth || !background.naturalHeight) return;
    const fit = Math.max(width / background.naturalWidth, height / background.naturalHeight);
    const imageWidth = background.naturalWidth * fit;
    const imageHeight = background.naturalHeight * fit;
    const [positionX = "50%", positionY = "50%"] = getComputedStyle(background).objectPosition.split(/\s+/);
    const cropX = (imageWidth - width) * positionFraction(positionX, 0.5);
    const cropY = (imageHeight - height) * positionFraction(positionY, 0.5);
    const refractionScale = 1.02;
    const refractedWidth = imageWidth * refractionScale;
    const refractedHeight = imageHeight * refractionScale;

    glassImage.setAttribute("href", background.currentSrc || background.src);
    glassImage.setAttribute("x", width / 2 - cropX - refractedWidth / 2 + 2);
    glassImage.setAttribute("y", height / 2 - cropY - refractedHeight / 2 - 2);
    glassImage.setAttribute("width", refractedWidth);
    glassImage.setAttribute("height", refractedHeight);
  }

  const resizeObserver = new ResizeObserver(updateTitle);
  resizeObserver.observe(hero);
  background.addEventListener("load", updateTitle);
  window.addEventListener("resize", updateTitle, { passive: true });
  updateTitle();
}
