(() => {
const opticalSelector = [
  ".topbar",
  ".hero-panel.glass-primary",
  ".hero-caption",
  ".hero .primary-link",
  ".hero .nav-cta",
  ".services .glass-frost"
].join(",");
const surfaces = [...document.querySelectorAll(opticalSelector)].map((element) => ({
  element,
  canvas: null,
  context: null,
  scene: null,
  visible: false
}));
const page = document.documentElement;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lowPower = (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2) ||
  (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4 &&
    window.matchMedia("(max-width: 900px)").matches);

const fragmentSource = `
precision highp float;
uniform sampler2D scene;
uniform vec2 resolution;
uniform vec2 halfSize;
uniform vec4 sceneRect;
uniform vec4 scenePosition;
uniform float radius;
uniform float bevel;
uniform float strength;
uniform float sampleCount;
uniform float lightPhase;
uniform float heroTint;

float roundedBox(vec2 p) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec2 sceneUv(vec2 p) {
  vec2 local = vec2(p.x / resolution.x, 1.0 - p.y / resolution.y);
  return clamp(sceneRect.xy + local * sceneRect.zw, 0.001, 0.999);
}

vec3 sampleScene(vec2 p) {
  vec3 color = texture2D(scene, sceneUv(p)).rgb;
  if (heroTint > 0.5) {
    vec2 position = scenePosition.xy + vec2(p.x / resolution.x, p.y / resolution.y) * scenePosition.zw;
    float sideShade = 0.06 + 0.52 * smoothstep(0.39, 1.0, position.x);
    float bottomShade = 0.20 * (1.0 - smoothstep(0.0, 0.47, position.y));
    float skyGlow = 0.11 * (1.0 - smoothstep(0.55, 1.0, position.y));
    color = mix(color, vec3(0.10, 0.16, 0.12), sideShade + bottomShade);
    color = mix(color, vec3(0.97, 0.96, 0.92), skyGlow);
    float atmosphere = exp(-(
      pow((position.x - 0.28) * 2.5, 2.0) +
      pow((position.y - 0.30) * 3.0, 2.0)
    )) * 0.08;
    color += vec3(1.0, 0.78, 0.52) * atmosphere;
  }
  return color;
}

vec3 softened(vec2 p) {
  vec3 color = sampleScene(p) * 2.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) < sampleCount) {
      float angle = float(i) * 0.785398;
      color += sampleScene(p + vec2(cos(angle), sin(angle)) * 2.0);
    }
  }
  return color / (2.0 + sampleCount);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y);
  vec2 local = p - resolution * 0.5;
  float distance = roundedBox(local);
  vec2 normal = normalize(vec2(
    roundedBox(local + vec2(1.0, 0.0)) - roundedBox(local - vec2(1.0, 0.0)),
    roundedBox(local + vec2(0.0, 1.0)) - roundedBox(local - vec2(0.0, 1.0))
  ) + 0.00001);
  float bend = pow(clamp(1.0 + distance / bevel, 0.0, 1.0), 2.2);
  float refraction = min(12.0, min(resolution.x, resolution.y) * 0.035);
  vec2 refracted = p - normal * bend * refraction;
  vec3 base = sampleScene(p);
  vec3 glass = vec3(
    softened(refracted - normal * bend * 1.5).r,
    softened(refracted).g,
    softened(refracted + normal * bend * 1.5).b
  );
  glass = glass * 0.97 + vec3(0.025);
  glass *= 1.0 - 0.12 * smoothstep(-bevel * 0.62, -bevel * 0.08, distance)
    * (1.0 - smoothstep(-bevel * 0.08, 0.0, distance));

  float edge = 1.0 - smoothstep(-4.0, 1.0, distance);
  vec2 lightDirection = normalize(vec2(-0.6 + 0.08 * sin(lightPhase), -0.8));
  float light = abs(dot(normal, lightDirection));
  glass += vec3(edge * (0.025 + 0.17 * pow(light, 3.0)));
  glass = mix(base, glass, 0.82);

  float shape = 1.0 - smoothstep(-0.5, 0.5, distance);
  float alpha = shape * strength * (0.68 + edge * (0.18 + 0.18 * pow(light, 3.0)));
  gl_FragColor = vec4(glass, alpha);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const details = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(details || "WebGL shader compilation failed");
  }
  return shader;
}

function imageReady(image) {
  if (image.complete && image.naturalWidth > 0) return Promise.resolve(image);
  return new Promise((resolve, reject) => {
    image.addEventListener("load", () => resolve(image), { once: true });
    image.addEventListener("error", () => reject(new Error(`Unable to load glass scene: ${image.currentSrc || image.src}`)), { once: true });
  });
}

function makeImageSource(url) {
  const image = new Image();
  image.src = url;
  return imageReady(image).then(() => image);
}

function intersect(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function heroScene(element) {
  const hero = element.matches(".topbar") ? document.querySelector(".hero") : element.closest(".hero");
  const image = hero?.querySelector(".landscape-image");
  if (!hero || !image || !image.complete || image.naturalWidth === 0) return null;
  const bounds = element.getBoundingClientRect();
  const heroBounds = hero.getBoundingClientRect();
  if (!intersect(bounds, heroBounds)) return null;
  return { type: "image", element: image, container: hero };
}

function serviceScene(element, sectionImages) {
  const section = element.closest(".services");
  const source = section && sectionImages.get(section);
  return source?.image ? { type: "section", section, source } : null;
}

function sceneFor(element, sectionImages) {
  return heroScene(element) || serviceScene(element, sectionImages);
}

function objectPosition(value) {
  const parts = value.split(/\s+/);
  const toFraction = (part, fallback) => {
    if (!part) return fallback;
    if (part === "left" || part === "top") return 0;
    if (part === "right" || part === "bottom") return 1;
    if (part === "center") return 0.5;
    return part.endsWith("%") ? Number.parseFloat(part) / 100 : fallback;
  };
  return [toFraction(parts[0], 0.5), toFraction(parts[1], 0.5)];
}

function imageSceneRect(surface, image) {
  const target = surface.getBoundingClientRect();
  const imageBounds = image.getBoundingClientRect();
  const [positionX, positionY] = objectPosition(getComputedStyle(image).objectPosition);
  const scale = Math.max(
    imageBounds.width / image.naturalWidth,
    imageBounds.height / image.naturalHeight
  );
  const renderedWidth = image.naturalWidth * scale;
  const renderedHeight = image.naturalHeight * scale;
  const cropX = (renderedWidth - imageBounds.width) * positionX;
  const cropY = (renderedHeight - imageBounds.height) * positionY;
  const left = (target.left - imageBounds.left + cropX) / renderedWidth;
  const top = (target.top - imageBounds.top + cropY) / renderedHeight;
  return [left, 1 - top - target.height / renderedHeight, target.width / renderedWidth, target.height / renderedHeight];
}

function sectionSceneRect(surface, section) {
  const target = surface.getBoundingClientRect();
  const bounds = section.getBoundingClientRect();
  const left = (target.left - bounds.left) / bounds.width;
  const top = (target.top - bounds.top) / bounds.height;
  return [left, 1 - top - target.height / bounds.height, target.width / bounds.width, target.height / bounds.height];
}

function scenePosition(surface, scene) {
  if (scene.type !== "image") return [0, 0, 1, 1];
  const target = surface.getBoundingClientRect();
  const bounds = scene.container.getBoundingClientRect();
  return [
    (target.left - bounds.left) / bounds.width,
    (target.top - bounds.top) / bounds.height,
    target.width / bounds.width,
    target.height / bounds.height
  ];
}

function glassStrength(element) {
  if (element.matches(".hero-panel")) return 0.72;
  if (element.matches(".topbar")) return 0.42;
  if (element.matches(".hero-caption")) return 0.48;
  if (element.matches(".primary-link")) return 0.22;
  if (element.matches(".nav-cta")) return 0.28;
  return 0.34;
}

function surfaceInViewport(element) {
  const bounds = element.getBoundingClientRect();
  return bounds.bottom > -100 && bounds.top < innerHeight + 100 &&
    bounds.right > -100 && bounds.left < innerWidth + 100;
}

async function renderGlass() {
  if (!surfaces.length || !("WebGLRenderingContext" in window)) {
    page.classList.add("css-glass");
    return;
  }

  const sectionImages = new Map();
  const sections = new Set(surfaces.map(({ element }) => element.closest(".services")).filter(Boolean));
  for (const section of sections) {
    const background = getComputedStyle(section).backgroundImage;
    const match = background.match(/url\((?:"|')?(.*?)(?:"|')?\)/);
    if (match) sectionImages.set(section, { image: await makeImageSource(new URL(match[1], document.baseURI).href), canvas: document.createElement("canvas") });
  }

  const renderer = document.createElement("canvas");
  const gl = renderer.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true
  });
  if (!gl) throw new Error("WebGL is unavailable");

  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, "attribute vec2 point;void main(){gl_Position=vec4(point,0.0,1.0);}");
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "WebGL program linking failed");
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "point");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);

  const locations = {
    scene: gl.getUniformLocation(program, "scene"),
    resolution: gl.getUniformLocation(program, "resolution"),
    halfSize: gl.getUniformLocation(program, "halfSize"),
    sceneRect: gl.getUniformLocation(program, "sceneRect"),
    scenePosition: gl.getUniformLocation(program, "scenePosition"),
    radius: gl.getUniformLocation(program, "radius"),
    bevel: gl.getUniformLocation(program, "bevel"),
    strength: gl.getUniformLocation(program, "strength"),
    sampleCount: gl.getUniformLocation(program, "sampleCount"),
    lightPhase: gl.getUniformLocation(program, "lightPhase"),
    heroTint: gl.getUniformLocation(program, "heroTint")
  };
  const textures = new Map();
  let imageTexture = null;
  let resizeObserver;
  let removedObserver;
  let frame = 0;
  let animationTimer = 0;
  const imageLoadListeners = [];

  function textureFor(image, key, update = false) {
    let texture = textures.get(key);
    if (!texture) {
      texture = gl.createTexture();
      textures.set(key, texture);
      update = true;
    }
    if (update) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    }
    return texture;
  }

  function buildSectionTexture(scene) {
    const bounds = scene.section.getBoundingClientRect();
    const scale = Math.min(1, 1024 / Math.max(bounds.width, bounds.height));
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    const canvas = scene.source.canvas;
    if (canvas.width !== width || canvas.height !== height || !scene.source.drawn) {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const image = scene.source.image;
      const cover = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const imageWidth = image.naturalWidth * cover;
      const imageHeight = image.naturalHeight * cover;
      // Canvas textures reproduce the section's image and translucent CSS overlays.
      context.drawImage(image, (width - imageWidth) / 2, (height - imageHeight) * 0.55, imageWidth, imageHeight);
      const base = context.createLinearGradient(0, 0, width, 0);
      base.addColorStop(0, "rgba(233,232,223,.92)");
      base.addColorStop(1, "rgba(233,232,223,.80)");
      context.fillStyle = base;
      context.fillRect(0, 0, width, height);
      const overlay = context.createLinearGradient(0, 0, 0, height);
      overlay.addColorStop(0, "rgba(244,242,234,.23)");
      overlay.addColorStop(1, "rgba(244,242,234,.73)");
      context.fillStyle = overlay;
      context.fillRect(0, 0, width, height);
      scene.source.drawn = true;
      scene.source.dirty = true;
    }
    if (scene.source.dirty) {
      textureFor(canvas, scene.source, true);
      scene.source.dirty = false;
    }
    return canvas;
  }

  function ensureCanvas(entry) {
    if (entry.canvas) return;
    const canvas = document.createElement("canvas");
    canvas.className = "glass-shader";
    canvas.setAttribute("aria-hidden", "true");
    entry.element.prepend(canvas);
    entry.canvas = canvas;
    entry.context = canvas.getContext("2d");
  }

  function clearSurface(entry) {
    entry.element.classList.remove("glass-optical-surface");
    entry.canvas?.remove();
    entry.canvas = null;
    entry.context = null;
    entry.scene = null;
  }

  function drawSurface(entry, phase) {
    const { element } = entry;
    if (!element.isConnected || !surfaceInViewport(element) ||
      (element.matches(".topbar") && element.classList.contains("is-hidden"))) {
      clearSurface(entry);
      entry.visible = false;
      return false;
    }

    const scene = sceneFor(element, sectionImages);
    if (!scene) {
      clearSurface(entry);
      entry.visible = false;
      return false;
    }

    const bounds = element.getBoundingClientRect();
    const ratio = Math.min(1, 1024 / Math.max(bounds.width, bounds.height));
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    let image;
    let uv;
    let positionInScene;
    let key;
    let updateTexture = false;

    if (scene.type === "image") {
      image = scene.element;
      const sourceKey = image.currentSrc || image.src;
      if (sourceKey !== imageTexture?.key) {
        imageTexture = { key: sourceKey, image };
        updateTexture = true;
      }
      key = sourceKey;
      uv = imageSceneRect(element, image);
      positionInScene = scenePosition(element, scene);
      updateTexture = updateTexture || !textures.has(key);
    } else {
      image = buildSectionTexture(scene);
      key = scene.source;
      uv = sectionSceneRect(element, scene.section);
      positionInScene = scenePosition(element, scene);
      updateTexture = scene.source.dirty;
    }

    ensureCanvas(entry);
    if (entry.canvas.width !== width || entry.canvas.height !== height) {
      entry.canvas.width = width;
      entry.canvas.height = height;
    }
    if (renderer.width !== width || renderer.height !== height) {
      renderer.width = width;
      renderer.height = height;
    }
    const texture = textureFor(image, key, updateTexture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(locations.scene, 0);
    gl.uniform2f(locations.resolution, width, height);
    gl.uniform2f(locations.halfSize, width * 0.5, height * 0.5);
    gl.uniform4f(locations.sceneRect, ...uv);
    gl.uniform4f(locations.scenePosition, ...positionInScene);
    gl.uniform1f(locations.radius, Math.min(18, width * 0.12, height * 0.12));
    gl.uniform1f(locations.bevel, Math.max(1, Math.min(width, height) * 0.18));
    gl.uniform1f(locations.strength, glassStrength(element));
    gl.uniform1f(locations.sampleCount, lowPower ? 4 : 8);
    gl.uniform1f(locations.lightPhase, phase);
    gl.uniform1f(locations.heroTint, scene.type === "image" ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    entry.context.clearRect(0, 0, width, height);
    entry.context.drawImage(renderer, 0, 0, width, height);
    element.classList.add("glass-optical-surface");
    entry.scene = scene;
    entry.visible = true;
    return scene.type === "image";
  }

  const scheduleAnimation = () => {
    if (animationTimer || reducedMotion || document.hidden) return;
    animationTimer = window.setTimeout(() => {
      animationTimer = 0;
      redraw(performance.now() * 0.00035);
    }, lowPower ? 220 : 120);
  };
  const cancelAnimation = () => {
    if (animationTimer) window.clearTimeout(animationTimer);
    animationTimer = 0;
  };

  function redraw(phase = 0) {
    let animatedHero = false;
    for (const entry of surfaces) {
      animatedHero = drawSurface(entry, phase) || animatedHero;
    }
    if (animatedHero && !reducedMotion && !document.hidden) scheduleAnimation();
    else cancelAnimation();
  }

  const scheduleRedraw = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      redraw(performance.now() * 0.00035);
    });
  };
  resizeObserver = new ResizeObserver(scheduleRedraw);
  surfaces.forEach(({ element }) => resizeObserver.observe(element));
  sections.forEach((section) => resizeObserver.observe(section));
  window.addEventListener("scroll", scheduleRedraw, { passive: true });
  window.addEventListener("resize", scheduleRedraw, { passive: true });
  const handleVisibilityChange = () => {
    if (document.hidden) cancelAnimation();
    else scheduleRedraw();
  };
  document.addEventListener("visibilitychange", handleVisibilityChange);
  document.querySelectorAll(".landscape-image").forEach((image) => {
    image.addEventListener("load", scheduleRedraw);
    imageLoadListeners.push(image);
  });
  function cleanup() {
    cancelAnimation();
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener("scroll", scheduleRedraw);
    window.removeEventListener("resize", scheduleRedraw);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    imageLoadListeners.forEach((image) => image.removeEventListener("load", scheduleRedraw));
    resizeObserver.disconnect();
    removedObserver?.disconnect();
    textures.forEach((texture) => gl.deleteTexture(texture));
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    surfaces.forEach(clearSurface);
    page.classList.remove("webgl-glass");
  }
  removedObserver = new MutationObserver(() => {
    const remaining = surfaces.filter((entry) => entry.element.isConnected);
    if (remaining.length !== surfaces.length) {
      for (const entry of surfaces) {
        if (!entry.element.isConnected) {
          resizeObserver.unobserve(entry.element);
          clearSurface(entry);
        }
      }
      surfaces.splice(0, surfaces.length, ...remaining);
      if (!surfaces.length) cleanup();
    }
  });
  removedObserver.observe(document.body, { childList: true, subtree: true });
  glCanvasContextLoss(gl, surfaces, page, cancelAnimation);
  page.classList.add("webgl-glass");
  redraw();
}

function glCanvasContextLoss(gl, entries, root, stopAnimation) {
  gl.canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopAnimation();
    root.classList.remove("webgl-glass");
    root.classList.add("css-glass");
    entries.forEach(({ element, canvas }) => {
      element.classList.remove("glass-optical-surface");
      canvas?.remove();
    });
  });
}

if (surfaces.length && "WebGLRenderingContext" in window) {
  const ready = Promise.all(surfaces.map(({ element }) => {
    const hero = element.matches(".topbar") ? document.querySelector(".hero") : element.closest(".hero");
    const image = hero?.querySelector(".landscape-image");
    return image ? imageReady(image) : Promise.resolve();
  }));
  ready.then(renderGlass).catch((error) => {
    page.classList.add("css-glass");
    console.info("Using the CSS glass fallback.", error.message);
  });
} else {
  page.classList.add("css-glass");
}
})();
