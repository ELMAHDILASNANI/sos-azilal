const glassCards = [...document.querySelectorAll(".glass-primary")];
const fragmentSource = `
precision highp float;
uniform sampler2D scene;
uniform vec2 resolution;
uniform vec2 halfSize;
uniform vec4 sceneRect;
uniform float radius;
uniform float bevel;

float roundedBox(vec2 p) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec2 sceneUv(vec2 p) {
  vec2 uv = sceneRect.xy + (p / resolution) * sceneRect.zw;
  return clamp(uv, 0.001, 0.999);
}

vec3 sampleScene(vec2 p) {
  return texture2D(scene, sceneUv(p)).rgb;
}

vec3 softened(vec2 p) {
  vec3 color = sampleScene(p) * 2.0;
  for (int i = 0; i < 8; i++) {
    float angle = float(i) * 0.785398;
    color += sampleScene(p + vec2(cos(angle), sin(angle)) * 2.3);
  }
  return color / 10.0;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 local = p - resolution * 0.5;
  float distance = roundedBox(local);
  vec2 normal = normalize(vec2(
    roundedBox(local + vec2(1.0, 0.0)) - roundedBox(local - vec2(1.0, 0.0)),
    roundedBox(local + vec2(0.0, 1.0)) - roundedBox(local - vec2(0.0, 1.0))
  ) + 0.00001);

  float bend = pow(clamp(1.0 + distance / bevel, 0.0, 1.0), 2.2);
  vec2 refracted = resolution * 0.5 + local * 0.97 - normal * bend * 15.0;
  vec3 color = vec3(
    softened(refracted - normal * bend * 1.5).r,
    softened(refracted).g,
    softened(refracted + normal * bend * 1.5).b
  );
  color = color * 0.92 + vec3(0.025);
  color *= 1.0 - 0.12 * smoothstep(-bevel * 0.62, -bevel * 0.08, distance)
    * (1.0 - smoothstep(-bevel * 0.08, 0.0, distance));
  float edge = smoothstep(-max(1.0, min(resolution.x, resolution.y) * 0.009), 0.0, distance);
  float light = abs(dot(normal, normalize(vec2(-0.6, -0.8))));
  color += vec3(edge * (0.025 + 0.15 * pow(light, 3.0)));

  float shape = 1.0 - smoothstep(-0.5, 0.5, distance);
  float alpha = shape * (0.13 + edge * (0.11 + 0.17 * pow(light, 3.0)));
  gl_FragColor = vec4(color, alpha);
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

function renderGlass() {
  if (!glassCards.length) return;
  const image = document.querySelector(".landscape-image");
  if (!image) return;
  image.decode().then(() => {
    const renderer = document.createElement("canvas");
    const gl = renderer.getContext("webgl", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true
    });
    if (!gl) throw new Error("WebGL is unavailable");
    renderer.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      document.documentElement.classList.remove("webgl-glass");
      document.documentElement.classList.add("css-glass");
      glassCards.forEach((card) => card.querySelector(":scope > canvas.glass-shader")?.remove());
    });

    const program = gl.createProgram();
    const vertex = compile(gl, gl.VERTEX_SHADER, "attribute vec2 point;void main(){gl_Position=vec4(point,0.0,1.0);}");
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "WebGL program linking failed");
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "point");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform1i(gl.getUniformLocation(program, "scene"), 0);

    const resolution = gl.getUniformLocation(program, "resolution");
    const halfSize = gl.getUniformLocation(program, "halfSize");
    const sceneRect = gl.getUniformLocation(program, "sceneRect");
    const radius = gl.getUniformLocation(program, "radius");
    const bevel = gl.getUniformLocation(program, "bevel");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const landscape = document.querySelector(".hero-art");

    const redraw = () => {
      for (const card of glassCards) {
        const bounds = card.getBoundingClientRect();
        const background = landscape.getBoundingClientRect();
        if (bounds.width < 2 || bounds.height < 2 || background.width < 2 || background.height < 2) continue;
        const ratio = Math.min(window.devicePixelRatio || 1, 1);
        const width = Math.max(1, Math.round(bounds.width * ratio));
        const height = Math.max(1, Math.round(bounds.height * ratio));
        const imageScale = Math.max(background.width / image.naturalWidth, background.height / image.naturalHeight);
        const imageWidth = image.naturalWidth * imageScale;
        const imageHeight = image.naturalHeight * imageScale;
        const cropX = (imageWidth - background.width) * 0.5;
        const cropY = (imageHeight - background.height) * 0.5;
        const sourceLeft = (bounds.left - background.left + cropX) / imageWidth;
        const sourceTop = (bounds.top - background.top + cropY) / imageHeight;
        const sourceWidth = bounds.width / imageWidth;
        const sourceHeight = bounds.height / imageHeight;
        let canvas = card.querySelector(":scope > canvas.glass-shader");
        if (!canvas) {
          canvas = document.createElement("canvas");
          canvas.className = "glass-shader";
          canvas.setAttribute("aria-hidden", "true");
          card.prepend(canvas);
        }
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        renderer.width = width;
        renderer.height = height;
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(resolution, width, height);
        gl.uniform2f(halfSize, width * 0.5, height * 0.5);
        gl.uniform4f(sceneRect, sourceLeft, 1 - sourceTop - sourceHeight, sourceWidth, sourceHeight);
        gl.uniform1f(radius, Math.min(18 * ratio, width * 0.12, height * 0.12));
        gl.uniform1f(bevel, Math.max(1, Math.min(width, height) * 0.18));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, width, height);
        context.drawImage(renderer, 0, 0, width, height);
      }
    };
    let resizeFrame = 0;
    const scheduleRedraw = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(redraw);
    };
    image.addEventListener("load", () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      scheduleRedraw();
    });
    redraw();
    window.addEventListener("resize", scheduleRedraw, { passive: true });
    const observer = new ResizeObserver(scheduleRedraw);
    glassCards.forEach((card) => observer.observe(card));
    document.documentElement.classList.add("webgl-glass");
  }).catch((error) => {
    document.documentElement.classList.add("css-glass");
    console.info("Using the CSS glass fallback.", error.message);
  });
}

if (glassCards.length && "WebGLRenderingContext" in window) {
  if (document.readyState === "complete") renderGlass();
  else window.addEventListener("load", renderGlass, { once: true });
} else {
  document.documentElement.classList.add("css-glass");
}
