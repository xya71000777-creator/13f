/* -------------------------------------------------------------------------
   The opening lift plate.
   Scroll forward, the doors part, the camera gets closer.
   ------------------------------------------------------------------------- */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

export function initOpening() {
  const root = document.getElementById("opening");
  const stage = document.getElementById("opening-stage");
  const doorLeft = document.getElementById("opening-door-left");
  const doorRight = document.getElementById("opening-door-right");
  const spill = document.getElementById("opening-floor-spill");
  if (!root || !stage || !doorLeft || !doorRight) return null;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const imageRatio = 1920 / 1400;

  let stageW = 1920;
  let stageH = 1400;
  let raf = 0;
  let running = false;
  let last = 0;
  let forceStart = -1;
  let forced = false;
  let onEnterComplete = null;
  let announced = false;
  let pointerX = 0;
  let pointerY = 0;
  let targetPointerX = 0;
  let targetPointerY = 0;
  let current = { door: 0, dolly: 0, fade: 1 };
  let cycle = 0;

  function measure() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.max(vw / 1920, vh / 1400);
    stageW = 1920 * scale;
    stageH = 1400 * scale;
    stage.style.width = `${stageW}px`;
    stage.style.height = `${stageH}px`;
    stage.style.left = `${(vw - stageW) / 2}px`;
    stage.style.top = `${(vh - stageH) / 2}px`;
    applyStageTransform(pointerX, pointerY, 0.8 + current.dolly * 0.26);
    root.style.setProperty("--door-open", String(current.door));
  }

  function applyStageTransform(px, py, dollyScale) {
    const driftX = reduceMotion ? 0 : Math.sin(cycle * 0.13) * 0.7;
    const driftY = reduceMotion ? 0 : Math.cos(cycle * 0.11) * 0.5;
    const driftTilt = reduceMotion ? 0 : Math.sin(cycle * 0.09) * 0.06;
    stage.style.transform = `perspective(1500px) translate3d(${px * 5 + driftX}px, ${py * 3 + driftY}px, 0) scale(${dollyScale}) rotateX(${py * 0.22 + driftTilt}deg) rotateY(${px * 0.32}deg)`;
  }

  function readTargets(now) {
    const vh = window.innerHeight;
    const sc = window.scrollY;

    let dolly = smooth(sc / (vh * 0.82));
    let door = smooth((sc - vh * 0.07) / (vh * 0.55));

    if (forced) {
      const f = smooth((now - forceStart) / 2200);
      dolly = Math.max(dolly, f * 0.92);
      door = Math.max(door, f);
    }

    const fade = 1 - smooth((sc - vh * 0.92) / (vh * 0.5));
    return { dolly, door, fade };
  }

  function frame(now) {
    raf = 0;
    if (!running) return;
    const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
    last = now;

    const target = readTargets(now);
    const rate = reduceMotion ? 40 : 6.5;
    const ease = 1 - Math.exp(-rate * dt);
    current.door += (target.door - current.door) * ease;
    current.dolly += (target.dolly - current.dolly) * ease;
    current.fade += (target.fade - current.fade) * (1 - Math.exp(-8 * dt));
    if (current.fade < 0.002) current.fade = 0;

    const px = reduceMotion ? 0 : pointerX;
    const py = reduceMotion ? 0 : pointerY;
    const dollyScale = 0.8 + current.dolly * 0.26;
    applyStageTransform(px, py, dollyScale);

    // Each door slides into its own jamb. A tiny pause at the end gives the
    // motion the weight of old machinery.
    const slide = current.door * 98;
    doorLeft.style.transform = `translate3d(${-slide}%, 0, 0)`;
    doorRight.style.transform = `translate3d(${slide}%, 0, 0)`;
    root.style.setProperty("--door-open", current.door.toFixed(3));
    root.style.opacity = current.fade.toFixed(3);
    root.classList.toggle("is-off", current.fade < 0.01);
    document.body.classList.toggle("opening-visible", current.fade > 0.015);

    if (!announced && current.door > 0.48) {
      announced = true;
      window.dispatchEvent(new CustomEvent("13f:opening-open"));
    }
    if (current.door < 0.2) announced = false;

    // The stage is a fixed plate, so we need a gentle hand-held drift when not
    // scrolling. It is a tiny motion, enough to keep the still alive.
    cycle += dt;

    if (current.fade <= 0.001) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function onPointerMove(event) {
    targetPointerX = (event.clientX / window.innerWidth) * 2 - 1;
    targetPointerY = -((event.clientY / window.innerHeight) * 2 - 1);
    pointerX += (targetPointerX - pointerX) * 0.12;
    pointerY += (targetPointerY - pointerY) * 0.12;
    if (!running && current.fade > 0) start();
  }

  function enter(callback) {
    if (forced) return;
    forced = true;
    forceStart = performance.now();
    onEnterComplete = callback || null;
    if (!running) start();
    window.setTimeout(() => {
      forced = false;
      if (onEnterComplete) {
        const fn = onEnterComplete;
        onEnterComplete = null;
        fn();
      }
    }, 2360);
  }

  function isActive() {
    return current.fade > 0.01;
  }

  window.addEventListener("scroll", () => {
    if (!running) start();
  }, { passive: true });

  window.addEventListener("resize", () => {
    measure();
    if (!running && current.fade > 0) start();
  });

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (current.fade > 0) {
      start();
    }
  });

  measure();
  // Paint immediately and keep the tiny hand-held drift alive while the
  // opening is on screen.
  start();

  return {
    enter,
    isActive,
    get progress() {
      return current;
    },
  };
}
