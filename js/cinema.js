/* -------------------------------------------------------------------------
   13F — the lift, the corridor, and the third press.
   A small self-contained cinematic player used by the floor buttons and the
   scroll-triggered door jolt.
   ------------------------------------------------------------------------- */

export function initCinema(sound) {
  const cinema = document.getElementById("cinema");
  const skipButton = document.getElementById("cinema-skip");
  if (!cinema || !skipButton) {
    return {
      playDoorJolt: () => false,
      playThirteen: () => false,
      playFloor: () => false,
      glitchFlash: () => {},
      isActive: () => false,
      skip: () => {},
    };
  }

  const visionImage = document.getElementById("cinema-vision-img");
  const visionBlur = document.getElementById("cinema-vision-blur");
  const staticLayer = document.getElementById("cinema-static");
  const flashLayer = document.getElementById("cinema-flash");
  const caption = document.getElementById("cinema-caption");

  const P1 = "./assets/scene-p1-large.jpg";
  const P2 = "./assets/scene-p2-large.jpg";
  [P1, P2].forEach((src) => {
    const img = new Image();
    img.src = src;
  });

  let active = false;
  let ending = false;
  let currentDone = null;
  let timers = new Set();
  let fxTimers = new Set();
  let glitchTimers = new Set();
  let scrollLocked = false;
  let flashTimer = 0;
  let staticTimer = 0;
  let inlineMode = false;

  function at(ms, fn) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (active && !ending) fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function fx(ms, fn) {
    const id = window.setTimeout(() => {
      fxTimers.delete(id);
      if (!ending) fn();
    }, ms);
    fxTimers.add(id);
    return id;
  }

  function clearSet(set) {
    set.forEach((id) => clearTimeout(id));
    set.clear();
  }

  function clearAll() {
    clearSet(timers);
    clearSet(fxTimers);
    clearSet(glitchTimers);
    clearTimeout(flashTimer);
    clearTimeout(staticTimer);
    flashLayer.classList.remove("is-on");
    staticLayer.classList.remove("is-on");
  }

  function setDoor(value, duration = 0.2) {
    cinema.style.setProperty("--cinema-open", String(Math.max(0, Math.min(1, value))));
    cinema.style.setProperty("--door-speed", `${duration}s`);
  }

  function setScale(value) {
    cinema.style.setProperty("--lift-scale", String(value));
  }

  function setCaption(text, visible = true) {
    caption.textContent = text || "";
    caption.classList.toggle("is-on", Boolean(text) && visible);
  }

  function flash(color = "#efe5d4", hold = 90) {
    clearTimeout(flashTimer);
    flashLayer.style.setProperty("--flash-bg", color);
    flashLayer.classList.add("is-on");
    flashTimer = window.setTimeout(() => flashLayer.classList.remove("is-on"), hold);
  }

  function staticBurst(hold = 100) {
    clearTimeout(staticTimer);
    staticLayer.classList.add("is-on");
    staticTimer = window.setTimeout(() => staticLayer.classList.remove("is-on"), hold);
  }

  function shake(hold = 650) {
    cinema.classList.add("is-shaking");
    fx(hold, () => cinema.classList.remove("is-shaking"));
  }

  function showLift() {
    cinema.classList.remove("is-vision", "is-p1", "is-p2", "is-entering", "is-turning");
    cinema.classList.add("is-lift");
    setCaption("");
  }

  function showVision(src, kind, text = "") {
    cinema.classList.remove("is-lift", "is-p1", "is-p2");
    cinema.classList.add("is-vision", kind === "p1" ? "is-p1" : "is-p2");
    visionImage.src = src;
    visionBlur.style.backgroundImage = `url("${src}")`;
    setCaption(text);
  }

  function lockScroll() {
    if (scrollLocked) return;
    scrollLocked = true;
    window.addEventListener("wheel", blockScroll, { passive: false });
    window.addEventListener("touchmove", blockScroll, { passive: false });
    window.addEventListener("keydown", blockKeys, true);
  }

  function unlockScroll() {
    if (!scrollLocked) return;
    scrollLocked = false;
    window.removeEventListener("wheel", blockScroll);
    window.removeEventListener("touchmove", blockScroll);
    window.removeEventListener("keydown", blockKeys, true);
  }

  function blockScroll(event) {
    event.preventDefault();
  }

  function blockKeys(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      skip();
      return;
    }
    if (event.target === skipButton && (event.key === "Enter" || event.key === " ")) return;
    if ([" ", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
    }
  }

  function cancelGlitch() {
    clearSet(glitchTimers);
    cinema.classList.remove("is-open", "is-glitching");
    setCaption("");
    if (!active) {
      cinema.setAttribute("aria-hidden", "true");
      flashLayer.classList.remove("is-on");
      staticLayer.classList.remove("is-on");
    }
  }

  function start(done, options = {}) {
    if (active) return false;
    const inline = Boolean(options.inline);
    cancelGlitch();
    clearAll();
    active = true;
    ending = false;
    currentDone = done || null;
    cinema.classList.remove("is-out", "is-vision", "is-p1", "is-p2", "is-lift", "is-entering", "is-turning", "is-shaking");
    cinema.classList.toggle("is-inline", inline);
    cinema.classList.add("is-open");
    cinema.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-cinema");
    document.body.classList.toggle("is-cinema-inline", inline);
    document.body.classList.remove("is-floor-view");
    lockScroll();
    setDoor(0, 0);
    setScale(1);
    setCaption("");
    inlineMode = inline;
    if (!inline) skipButton.focus({ preventScroll: true });
    return true;
  }

  function finish(immediate = false) {
    if (!active || ending) return;
    ending = true;
    const done = currentDone;
    currentDone = null;
    clearAll();
    unlockScroll();
    cinema.classList.add("is-out");
    cinema.classList.remove("is-shaking");
    setCaption("");
    const close = () => {
      cinema.classList.remove("is-open", "is-out", "is-lift", "is-vision", "is-p1", "is-p2", "is-entering", "is-turning", "is-inline");
      cinema.setAttribute("aria-hidden", "true");
      document.body.classList.remove("is-cinema");
      document.body.classList.remove("is-cinema-inline");
      document.body.classList.remove("is-floor-view");
      setDoor(0, 0);
      setScale(1);
      cinema.style.removeProperty("--inline-x");
      active = false;
      ending = false;
      inlineMode = false;
      if (document.activeElement === skipButton) skipButton.blur();
      if (done) done();
    };
    if (immediate) close();
    else window.setTimeout(close, inlineMode ? 540 : 360);
  }

  function skip() {
    if (active) finish(true);
    else cancelGlitch();
  }

  /* -----------------------------------------------------------------------
     quick electrical fault used by the first press on 13
     ----------------------------------------------------------------------- */
  function glitchFlash() {
    if (active) return;
    cancelGlitch();
    cinema.classList.add("is-open", "is-glitching");
    cinema.setAttribute("aria-hidden", "false");
    flash("#e9dfcf", 55);
    staticBurst(110);
    sound?.staticBurst?.(0.24, 0.1);
    const timersLocal = glitchTimers;
    const close = window.setTimeout(() => {
      staticBurst(60);
      flash("#9f1018", 45);
      const shut = window.setTimeout(() => {
        cinema.classList.remove("is-open", "is-glitching");
        cinema.setAttribute("aria-hidden", "true");
        flashLayer.classList.remove("is-on");
        staticLayer.classList.remove("is-on");
        timersLocal.clear();
      }, 120);
      timersLocal.add(shut);
    }, 220);
    timersLocal.add(close);
  }

  /* -----------------------------------------------------------------------
     scroll-triggered door seizure
     ----------------------------------------------------------------------- */
  function alignInline(anchor) {
    if (!cinema.classList.contains("is-inline")) return;
    cinema.style.setProperty("--inline-x", "0px");
    if (!anchor) return;
    const doorway = cinema.querySelector(".cinema-doorway");
    if (!doorway) return;
    const rect = doorway.getBoundingClientRect();
    const offset = anchor.x - (rect.left + rect.width / 2);
    if (Number.isFinite(offset)) {
      cinema.style.setProperty("--inline-x", `${offset}px`);
    }
  }

  function playDoorJolt(done, options = {}) {
    const inline = Boolean(options.inline);
    if (!start(done, { inline })) return false;
    showLift();
    setScale(1.12);
    setDoor(0, 0);

    if (inline) {
      setCaption("");
      alignInline(options.anchor);
      at(360, () => setDoor(1, 0.7));
      at(1260, () => setDoor(0, 0.65));
      at(2060, () => setDoor(1, 0.7));
      at(2960, () => setDoor(0, 0.65));
      at(3760, () => finish());
      return true;
    }

    setCaption("13F");
    sound?.rumble?.(0.9);

    const hits = [120, 290, 460, 620, 790, 940, 1080, 1210];
    hits.forEach((time, index) => {
      at(time, () => {
        const opening = index % 2 === 0;
        setDoor(opening ? 1 : 0, opening ? 0.1 : 0.09);
      });
    });

    at(1430, () => {
      cinema.classList.add("is-shaking");
      sound?.staticBurst?.(0.28, 0.12);
    });
    at(1740, () => {
      setDoor(0, 0.035);
      shake(900);
    });
    at(2650, () => finish());
    return true;
  }

  /* -----------------------------------------------------------------------
     the third press on 13
     ----------------------------------------------------------------------- */
  function playThirteen(done) {
    if (!start(done)) return false;
    showLift();
    setScale(1.02);
    setDoor(0, 0);
    setCaption("13F");
    sound?.rumble?.(0.8);

    at(180, () => {
      setDoor(1, 1.05);
    });
    at(980, () => sound?.chime?.());
    at(1280, () => {
      cinema.classList.add("is-entering");
      sound?.rumble?.(1.3);
      sound?.footstep?.(0.09);
      at(380, () => sound?.footstep?.(0.08));
      at(760, () => sound?.footstep?.(0.1));
    });

    // the sharp turn-back
    at(2460, () => {
      cinema.classList.add("is-turning");
      staticBurst(90);
      flash("#d8cbb8", 55);
      sound?.staticBurst?.(0.16, 0.08);
    });
    at(2630, () => {
      showVision(P2, "p2");
      sound?.dreadDing?.();
      flash("#c2141f", 90);
    });
    at(2920, () => cinema.classList.remove("is-turning"));

    at(6200, () => {
      showLift();
      setDoor(1, 0.45);
      setScale(1.0);
      setCaption("13F");
      sound?.footstep?.(0.09);
      at(460, () => sound?.footstep?.(0.07));
    });
    at(7350, () => finish());
    return true;
  }

  /* -----------------------------------------------------------------------
     floors 1–12: open, glitch, enter, one of the corridors
     ----------------------------------------------------------------------- */
  function playFloor(floor, done, options = {}) {
    if (!start(done)) return false;
    const label = String(floor).padStart(2, "0");
    showLift();
    setScale(1.02);
    setDoor(0, 0);
    setCaption(`FLOOR ${label}`);
    sound?.rumble?.(0.45);

    at(150, () => {
      setDoor(1, 0.95);
    });
    at(780, () => sound?.chime?.());
    at(960, () => {
      staticBurst(170);
      flash("#e4d8c6", 70);
      shake(260);
      sound?.staticBurst?.(0.24, 0.11);
    });
    at(1250, () => {
      cinema.classList.add("is-entering");
      sound?.rumble?.(1.1);
      sound?.footstep?.(0.1);
      at(360, () => sound?.footstep?.(0.08));
    });
    at(2500, () => {
      document.body.classList.add("is-floor-view");
      if (options.openRoom) {
        options.openRoom();
        at(420, () => finish());
        return;
      }
      showVision(P1, "p1", `FLOOR ${label}`);
      sound?.rumble?.(2.8);
      sound?.whisper?.();
    });
    if (!options.openRoom) at(5900, () => finish());
    return true;
  }

  skipButton.addEventListener("click", skip);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && active) finish(true);
  });

  return {
    playDoorJolt,
    playThirteen,
    playFloor,
    glitchFlash,
    isActive: () => active,
    skip,
  };
}
