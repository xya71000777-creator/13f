import * as THREE from "three";

/* -------------------------------------------------------------------------
   13F — the room behind the door.
   One 360° equirectangular plate (front elevator from the supplied image,
   the rest of the floor painted out from the same space).  A full-screen
   shader lets the camera look freely around it, and the mouse / scroll can
   turn the view — no old atrium, no prop library.
   ------------------------------------------------------------------------- */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => x * x * (3 - 2 * x);
const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uAspect;
  uniform float uFov;
  uniform float uYaw;
  uniform float uPitch;

  const float PI = 3.141592653589793;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float tanHalf = tan(uFov * 0.5);
    vec3 d = vec3(p.x * uAspect * tanHalf, p.y * tanHalf, -1.0);

    // pitch (positive = look up), then yaw (positive = look right)
    float cp = cos(uPitch), sp = sin(uPitch);
    d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
    float cy = cos(uYaw), sy = sin(uYaw);
    d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);
    d = normalize(d);

    float lon = atan(d.x, -d.z);
    float lat = asin(clamp(d.y, -1.0, 1.0));
    vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
    vec3 col = texture2D(uMap, uv).rgb;

    // a very light edge curtain so the 360 room sits in the same grade as
    // the rest of the page (the CSS grade still does the heavy lifting).
    float r = length(p);
    float fade = 1.0 - smoothstep(0.88, 1.55, r) * 0.3;
    gl_FragColor = vec4(col * fade, 1.0);
  }
`;

export async function initScene(canvas) {
  const isMobile = window.matchMedia("(max-width: 760px)").matches;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  // The plate is already graded. Keep raw display colours (no filmic curve
  // or double sRGB conversion).
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x030606, 1);
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, isMobile ? 1.15 : 1.45);
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  // Render ignoring any camera; vertex precision avoids unnecessary work.
  const camera = new THREE.Camera();

  const texture = await new THREE.TextureLoader().loadAsync("./assets/world-360.jpg");
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;

  const uniforms = {
    uMap: { value: texture },
    uAspect: { value: window.innerWidth / window.innerHeight },
    uFov: { value: THREE.MathUtils.degToRad(69.0) },
    uYaw: { value: 0 },
    uPitch: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  scene.add(plane);

  let paused = false;
  let scrollProgress = 0;
  let pointerX = 0;
  let pointerY = 0;
  let pointerActive = true;
  let last = performance.now();
  let time = 0;
  let raf = 0;

  let yaw = 0;
  let pitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;

  // Drag-to-look state. Only mouse drags; touch dragging would fight the
  // page's scroll on phones.
  let dragYaw = 0;
  let dragPitch = 0;
  let dragging = false;
  let candidate = false;
  let started = false;
  let lastX = 0;
  let lastY = 0;

  // Descent pulse triggered by the floor panel.
  let descentStart = -99;
  let descentActive = false;

  const hint = document.querySelector(".world-hint");

  function scrollYaw(p) {
    // The opening panorama first; then a slow look left / right across the
    // extended floor as the story scrolls, and back to the elevator.
    const s = smooth;
    if (p < 0.18) return 0;
    if (p < 0.32) return s((p - 0.18) / 0.14) * -0.5;
    if (p < 0.46) return -0.5 + s((p - 0.32) / 0.14) * 0.5;
    if (p < 0.62) return s((p - 0.46) / 0.16) * 0.5;
    if (p < 0.80) return 0.5 - s((p - 0.62) / 0.18) * 0.5;
    return 0;
  }

  function setScroll(value) {
    scrollProgress = clamp(value, 0, 1);
  }

  function setPointer(x, y) {
    pointerX = clamp(x, -1, 1);
    pointerY = clamp(y, -1, 1);
    pointerActive = true;
  }

  function setPointerActive(active) {
    pointerActive = Boolean(active);
  }

  function setPaused(value) {
    paused = value;
    if (!value) last = performance.now();
  }

  function triggerDescent() {
    descentStart = time;
    descentActive = true;
    if (hint) hint.classList.add("is-hidden");
  }

  function isInteractiveTarget(target) {
    return Boolean(
      target?.closest?.(
        "a, button, input, textarea, select, label, .person, .still-frame, .rule, .floor-btn, .masthead, .chapter-rail, .teaser, .world-hint, #boot"
      )
    );
  }

  function onPointerDown(event) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    if (document.body.classList.contains("opening-visible")) return;
    if (document.body.classList.contains("is-cinema")) return;
    if (isInteractiveTarget(event.target)) return;
    candidate = true;
    started = false;
    dragging = false;
    lastX = event.clientX;
    lastY = event.clientY;
  }

  function onPointerMove(event) {
    if (!candidate) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (!started) {
      if (Math.hypot(dx, dy) < 5) return;
      started = true;
      dragging = true;
      document.body.classList.add("is-looking");
      if (hint) hint.classList.add("is-hidden");
    }
    lastX = event.clientX;
    lastY = event.clientY;
    // grab-the-world feel: drag right to pan the view left.
    dragYaw -= dx * 0.00235;
    dragPitch += dy * 0.00165;
    dragPitch = clamp(dragPitch, -0.95, 0.95);
    event.preventDefault?.();
  }

  function endDrag() {
    candidate = false;
    dragging = false;
    started = false;
    document.body.classList.remove("is-looking");
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    uniforms.uAspect.value = w / h;
  }

  function update(dt) {
    const p = scrollProgress;
    let auto = scrollYaw(p);
    // At the end and during the very first half of the scroll the elevator is
    // the anchor. Keep a gentle pointer parallax on top of the automatic pan.
    const pointerOffset = pointerActive ? pointerX : 0;
    const pointerPitch = pointerActive ? pointerY : 0;
    targetYaw = auto + dragYaw + pointerOffset * 0.055;
    targetPitch = dragPitch + pointerPitch * 0.028;

    yaw += (targetYaw - yaw) * (1 - Math.exp(-4.6 * dt));
    pitch += (targetPitch - pitch) * (1 - Math.exp(-4.6 * dt));

    let descentYaw = 0;
    let descentPitch = 0;
    let fov = 69.0;
    if (descentActive) {
      const elapsed = time - descentStart;
      if (elapsed < 2.6) {
        const k = 1 - Math.exp(-9 * dt);
        const shake = (1 - elapsed / 2.6);
        // punch in toward the open lift and shake the frame a little
        fov = 69.0 - 15 * smooth(clamp(elapsed / 0.85, 0, 1)) * (1 - smooth(clamp((elapsed - 1.4) / 1.2, 0, 1)));
        descentYaw = Math.sin(elapsed * 31) * 0.006 * shake;
        descentPitch = Math.cos(elapsed * 27) * 0.005 * shake;
        void k;
      } else {
        descentActive = false;
      }
    }
    uniforms.uYaw.value = yaw + descentYaw;
    uniforms.uPitch.value = pitch + descentPitch;
    uniforms.uFov.value = THREE.MathUtils.degToRad(fov);
  }

  function render(now) {
    raf = requestAnimationFrame(render);
    if (paused) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += dt;
    if (reduceMotion) {
      // still allow explicit drag/pointer updates, but no idle drift
      yaw = targetYaw;
      pitch = targetPitch;
    }
    update(dt);
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", resize);
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", endDrag);
  document.addEventListener("visibilitychange", () => {
    paused = document.hidden;
    if (!paused) last = performance.now();
  });

  if (hint) {
    // Show the look-around hint only after the opening has finished.
    const observer = new MutationObserver(() => {
      if (!document.body.classList.contains("opening-visible")) {
        hint.classList.add("is-ready");
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  if (reduceMotion) {
    update(0);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(render);

  function getDoorAnchor() {
    const yaw = uniforms.uYaw.value;
    const pitch = uniforms.uPitch.value;
    const tanHalf = Math.tan(uniforms.uFov.value * 0.5);
    const aspect = uniforms.uAspect.value;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    // The front elevator sits on the center meridian of the panorama.
    const wx = 0;
    const wy = 0;
    const wz = -1;
    // Invert the shader's yaw / pitch rotations.
    const ax = wx * cy + wz * sy;
    const ay = wy;
    const az = -wx * sy + wz * cy;
    const dx = ax;
    const dy = ay * cp + az * sp;
    const dz = -ay * sp + az * cp;
    if (dz > -0.0001) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5, visible: false };
    const ndcX = (dx / -dz) / (aspect * tanHalf);
    const ndcY = (dy / -dz) / tanHalf;
    return {
      x: (ndcX + 1) * 0.5 * window.innerWidth,
      y: (1 - ndcY) * 0.5 * window.innerHeight,
      visible: true,
    };
  }

  // compatibility with the old scene's public surface
  return {
    setScroll,
    setPointer,
    setPointerActive,
    triggerDescent,
    setPaused,
    getMarkers: () => [],
    getInteractionDebug: () => ({}),
    pulsePlate: () => {},
    pulseMap: () => {},
    setExternalHover: () => {},
    resize,
    get yaw() { return yaw; },
    getDoorAnchor,
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
      texture.dispose();
      material.dispose();
      plane.geometry.dispose();
      renderer.dispose();
    },
  };
}
