import { initScene } from "./world.js";
import { Soundscape } from "./audio.js";
import { initOpening } from "./opening.js";
import { initCinema } from "./cinema.js";
import { initGalleryRoom } from "./gallery.js";
import { initDeckRoom } from "./deck.js";

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  opening: null,
  scene: null,
  sceneReady: false,
  scenePaused: false,
  cinema: null,
  galleryRoom: null,
  deckRoom: null,
  doorJoltPlayed: false,
  floorInteracted: false,
  thirteenPresses: 0,
  booted: false,
  descentBusy: false,
  trailerOpen: false,
  trailerTimers: [],
  trailerRAF: 0,
  sound: new Soundscape(),
  lastToast: 0,
};

const boot = $("#boot");
const bootProgress = $("#boot-progress");
const bootFloor = $("#boot-floor");
const bootStatus = $("#boot-status-text");
const canvas = $("#scene");
const flash = $("#flash");
const transitionLabel = $("#transition-label");
const panel = $("#elevator-panel");
const panelResponse = $("#panel-response");
const floorDisplay = $("#floor-display");
const whisper = $("#door-whisper");
const soundToggle = $("#sound-toggle");
const teaser = $("#teaser");
const teaserStage = $("#teaser-stage");
const trailerProgress = $("#teaser-progress");
const toastEl = $("#toast");
const timecode = $("#timecode");
const railProgress = $("#rail-progress");
const stillFrame = $("#still-frame");

/* =========================================================================
   boot
   ========================================================================= */

const bootStarted = performance.now();
let scenePromise;

function updateBoot(percent) {
  if (bootProgress) bootProgress.style.width = `${clamp(percent, 0, 100)}%`;
}

function bootSequence() {
  if (state.booted) return;
  const t = performance.now() - bootStarted;
  const progress = Math.min(94, (t / 2500) * 92);
  updateBoot(progress);

  if (t > 380 && bootFloor.textContent !== "FLOOR 12") {
    bootFloor.textContent = "FLOOR 12";
    bootStatus.textContent = "엘리베이터는 멈추지 않았다";
  }
  if (t > 1050 && bootFloor.textContent !== "FLOOR 13") {
    bootFloor.textContent = "FLOOR 13";
    bootStatus.textContent = "존재하지 않는 문을 여는 중";
  }
  if (t > 1750 && !bootStatus.textContent.includes("연결됨")) {
    bootStatus.textContent = "연결됨 · 뒤돌아보지 마라";
  }

  if (t > 2300 && (state.sceneReady || t > 4600)) {
    finishBoot();
  } else {
    requestAnimationFrame(bootSequence);
  }
}

function finishBoot() {
  if (state.booted) return;
  state.booted = true;
  updateBoot(100);
  bootFloor.textContent = "FLOOR 13";
  bootStatus.textContent = "문이 열렸다";
  boot.classList.add("is-done");
  boot.setAttribute("aria-hidden", "true");
  document.body.classList.add("is-ready");
  setTimeout(() => {
    boot.style.display = "none";
    if (window.innerWidth > 720) {
      showToast("오른쪽 위 SOUND를 눌러 사운드를 켜세요 · 이어폰을 권장합니다", 4600);
    }
  }, 1200);
}

function syncScenePlayback() {
  if (!state.scene) return;
  const covering = Boolean(
    state.opening?.isActive() && state.opening.progress.fade > 0.96
  );
  const shouldPause = state.trailerOpen
    || covering
    || Boolean(state.cinema?.isActive())
    || Boolean(state.galleryRoom?.isOpen())
    || Boolean(state.deckRoom?.isOpen());
  if (shouldPause === state.scenePaused) return;
  state.scenePaused = shouldPause;
  state.scene.setPaused(shouldPause);
}

function startScene() {
  scenePromise = initScene(canvas)
    .then((scene) => {
      state.scene = scene;
      state.sceneReady = true;
      if (!state.booted) updateBoot(97);
      scene.setScroll(getScrollProgress());
      syncScenePlayback();
      return scene;
    })
    .catch((error) => {
      console.error("[13F] WebGL scene failed:", error);
      document.body.classList.add("no-webgl");
      state.sceneReady = true;
      updateBoot(90);
      return null;
    });
}

/* =========================================================================
   reveal on scroll
   ========================================================================= */

function setupReveals() {
  const groups = new Map();
  $$(".reveal").forEach((el) => {
    const parent = el.parentElement;
    const index = groups.get(parent) || 0;
    groups.set(parent, index + 1);
    el.style.setProperty("--reveal-delay", `${Math.min(index * 0.07, 0.28)}s`);
  });

  if (!("IntersectionObserver" in window)) {
    $$(".reveal").forEach((el) => el.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  $$(".reveal").forEach((el) => observer.observe(el));
}

/* =========================================================================
   scroll / chapter state
   ========================================================================= */

function getScrollProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
}

const chapterSections = [
  { id: "top", nav: 0 },
  { id: "log", nav: 1 },
  { id: "door", nav: 2 },
  { id: "cast", nav: 3 },
  { id: "still", nav: 4 },
  { id: "rules", nav: 5 },
  { id: "finale", nav: 6 },
]
  .map((item) => ({ ...item, el: document.getElementById(item.id) }))
  .filter((item) => item.el);

let activeChapter = 0;
let scrollRaf = 0;

function updateScrollFrame() {
  scrollRaf = 0;
  const progress = getScrollProgress();
  if (railProgress) railProgress.style.height = `${progress * 100}%`;
  document.documentElement.style.setProperty("--scroll", progress.toFixed(4));
  state.scene?.setScroll(progress);
  state.sound.setMood(progress);

  const marker = window.innerHeight * 0.43;
  let current = 0;
  chapterSections.forEach((section) => {
    const rect = section.el.getBoundingClientRect();
    if (rect.top <= marker) current = section.nav;
  });
  if (current !== activeChapter) {
    activeChapter = current;
    $$(".chapter-rail a").forEach((link) => {
      link.classList.toggle("is-active", Number(link.dataset.chapter) === current);
    });
  }

  const masthead = $(".masthead");
  if (masthead) {
    const deep = window.scrollY > window.innerHeight * 1.05;
    masthead.classList.toggle("is-deep", deep);
  }
}

function onScroll() {
  if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScrollFrame);
}

function scrollToSection(selector, delay = 0) {
  const target = typeof selector === "string" ? $(selector) : selector;
  if (!target) return;
  setTimeout(() => {
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }, delay);
}

/* =========================================================================
   cursor
   ========================================================================= */

function setupCursor() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const dot = $("#cursor-dot");
  const ring = $("#cursor-ring");
  if (!dot || !ring) return;
  let cursorActivated = false;

  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const ringPos = { x: mouse.x, y: mouse.y };
  let hovering = false;
  let down = false;

  window.addEventListener("pointermove", (event) => {
    if (!cursorActivated) {
      cursorActivated = true;
      document.body.classList.add("has-cursor");
    }
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    dot.style.transform = `translate3d(${mouse.x}px, ${mouse.y}px, 0) translate(-50%, -50%)`;
    const target = event.target.closest?.("a, button, [role='button'], .person, .still-frame, .rule");
    const nextHover = Boolean(target);
    if (nextHover !== hovering) {
      hovering = nextHover;
      ring.classList.toggle("is-hover", hovering);
    }
    const nx = (mouse.x / window.innerWidth) * 2 - 1;
    const ny = -((mouse.y / window.innerHeight) * 2 - 1);
    if (!document.body.classList.contains("is-cinema-inline")) {
      state.scene?.setPointer(nx, ny);
    }
  });

  window.addEventListener("pointerdown", () => {
    down = true;
    ring.classList.add("is-down");
  });
  window.addEventListener("pointerup", () => {
    down = false;
    ring.classList.remove("is-down");
  });
  document.documentElement.addEventListener("pointerleave", () => {
    state.scene?.setPointerActive(false);
  });
  window.addEventListener("blur", () => {
    state.scene?.setPointerActive(false);
  });

  function loop() {
    ringPos.x += (mouse.x - ringPos.x) * 0.17;
    ringPos.y += (mouse.y - ringPos.y) * 0.17;
    ring.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) translate(-50%, -50%)`;
    requestAnimationFrame(loop);
  }
  loop();
}

/* =========================================================================
   sound
   ========================================================================= */

function setSoundUI(enabled) {
  if (!soundToggle) return;
  soundToggle.setAttribute("aria-pressed", String(enabled));
  soundToggle.setAttribute("aria-label", enabled ? "사운드 끄기" : "사운드 켜기");
  const label = $(".sound-copy b", soundToggle);
  const sub = $(".sound-copy em", soundToggle);
  if (label) label.textContent = enabled ? "SOUND ON" : "SOUND OFF";
  if (sub) sub.textContent = enabled ? "사운드 켜짐" : "클릭하여 사운드 켜기";
}

async function enableSound(showMessage = true, allowSticky = false) {
  if (navigator.userActivation) {
    const canStart = navigator.userActivation.isActive
      || (allowSticky && navigator.userActivation.hasBeenActive);
    if (!canStart) return;
  }
  try {
    await state.sound.start();
    setSoundUI(true);
    if (showMessage) showToast("사운드가 켜졌습니다 · 엘리베이터 소리가 들리면 뒤돌아보지 마세요");
  } catch (error) {
    console.warn("[13F] audio unavailable:", error);
    if (showMessage) showToast("사운드를 켤 수 없습니다 · 브라우저 오디오 권한을 확인하세요");
  }
}

async function toggleSound() {
  try {
    const enabled = await state.sound.toggle();
    setSoundUI(enabled);
    showToast(enabled ? "사운드가 켜졌습니다 · 조용히 해 주세요" : "사운드가 꺼졌습니다");
    state.sound.click?.();
  } catch (error) {
    console.warn("[13F] audio unavailable:", error);
    showToast("사운드를 켤 수 없습니다 · 브라우저 오디오 권한을 확인하세요");
  }
}

/* =========================================================================
   toast
   ========================================================================= */

let toastTimer = 0;
function showToast(text, duration = 3000) {
  if (!toastEl) return;
  clearTimeout(toastTimer);
  toastEl.textContent = text;
  toastEl.classList.add("is-live");
  toastTimer = window.setTimeout(() => toastEl.classList.remove("is-live"), duration);
}

/* =========================================================================
   elevator / descent
   ========================================================================= */

function setWhisper(text, live = true) {
  if (!whisper) return;
  whisper.innerHTML = `<span>${text}</span>`;
  whisper.classList.toggle("is-live", live);
}

function lightButton(floor) {
  $$(".floor-btn", panel).forEach((button) => {
    button.classList.toggle("is-lit", button.dataset.floor === String(floor));
  });
}

function triggerFlash() {
  if (!flash) return;
  flash.classList.remove("is-live");
  void flash.offsetWidth;
  flash.classList.add("is-live");
  window.setTimeout(() => flash.classList.remove("is-live"), 750);
}

function showDescentLabel() {
  if (!transitionLabel) return;
  transitionLabel.classList.remove("is-live");
  void transitionLabel.offsetWidth;
  transitionLabel.classList.add("is-live");
  window.setTimeout(() => transitionLabel.classList.remove("is-live"), 2400);
}

function handleDescent({ scroll = false, source = "panel" } = {}) {
  if (state.descentBusy) return;
  state.descentBusy = true;
  enableSound(false);

  if (panel) {
    panel.classList.add("is-awake", "is-glitch");
    lightButton(13);
    if (floorDisplay) floorDisplay.textContent = "13";
  }
  setWhisper(source === "hero" ? "당신이 직접 13층을 눌렀다." : "누군가 대신 13층을 눌렀다.");
  if (panelResponse) {
    panelResponse.innerHTML = "엘리베이터는 멈추지 않았다.<br /><em>그것은 이미 13층에서 당신을 기다리고 있다.</em>";
    panelResponse.style.color = "var(--ink)";
  }

  document.body.classList.add("is-descent");
  triggerFlash();
  showDescentLabel();
  state.sound.rumble(2.7);
  setTimeout(() => state.sound.chime(), 650);
  setTimeout(() => state.sound.whisper(), 1700);
  state.scene?.triggerDescent();

  if (scroll) scrollToSection("#log", 1150);
  else showToast("13F · 문이 열렸다. 규칙을 기억하라.", 3600);

  window.setTimeout(() => {
    panel?.classList.remove("is-glitch");
    document.body.classList.remove("is-descent");
    state.descentBusy = false;
  }, 3400);
}

function launchThirteen(message = "세 번째. 문이 열렸다.") {
  state.thirteenPresses = 0;
  state.floorInteracted = true;
  enableSound(false);
  state.sound.click();
  if (floorDisplay) floorDisplay.textContent = "13";
  lightButton(13);
  panel?.classList.add("is-awake");
  setWhisper(message, false);
  if (panelResponse) {
    panelResponse.innerHTML = "문이 열렸다.<br /><em>들어간 뒤에는 뒤돌아보지 마라.</em>";
  }
  state.cinema?.playThirteen(() => {
    setWhisper("당신은 13층으로 돌아왔다.", true);
    if (panelResponse) {
      panelResponse.innerHTML = "엘리베이터 문이 다시 닫혔다.<br />13층은, 여전히 존재하지 않는다.";
    }
    panel?.classList.remove("is-awake", "is-glitch");
  });
}

function setupElevator() {
  $$(".floor-btn", panel).forEach((button) => {
    button.addEventListener("click", () => {
      const floor = button.dataset.floor;
      if (state.cinema?.isActive()) return;

      if (floor === "13") {
        state.floorInteracted = true;
        if (state.thirteenPresses === 0) {
          state.thirteenPresses = 1;
          if (floorDisplay) floorDisplay.textContent = "13";
          lightButton(13);
          panel.classList.add("is-awake", "is-glitch");
          setWhisper("13층. 신호가 잠시 끊겼다.", false);
          if (panelResponse) {
            panelResponse.innerHTML = "13층.<br /><em>한 번 더 눌러라.</em>";
          }
          enableSound(false).then(() => state.cinema?.glitchFlash());
          window.setTimeout(() => panel.classList.remove("is-glitch"), 620);
          return;
        }

        if (state.thirteenPresses === 1) {
          state.thirteenPresses = 2;
          // No light, no sound, no response. That is the point.
          return;
        }

        launchThirteen();
        return;
      }

      state.thirteenPresses = 0;
      state.floorInteracted = true;
      enableSound(false);
      state.sound.click();
      floorDisplay.textContent = floor;
      lightButton(floor);
      panel.classList.add("is-awake");
      setWhisper(`${floor}층. 엘리베이터 문이 열리고 있다.`, false);
      if (panelResponse) {
        panelResponse.innerHTML = `${floor}층에 도착했다.<br /><em>문이 열렸다.</em>`;
      }
      let floorOptions;
      if (floor === "12") {
        floorOptions = { openRoom: () => state.galleryRoom?.open() };
      } else if (Number(floor) >= 1 && Number(floor) <= 11) {
        floorOptions = { openRoom: () => state.deckRoom?.open(Number(floor)) };
      }
      state.cinema?.playFloor(Number(floor), () => {
        setWhisper(`${floor}층. 문이 당신의 등 뒤에서 닫힌다.`, true);
        if (panelResponse) {
          panelResponse.innerHTML = "엘리베이터가 13층으로 돌아왔다.<br />당신은 정말 원래 층에 있는 걸까?";
        }
        panel.classList.remove("is-awake");
      }, floorOptions);
    });
  });

  const summon = $("#summon-elevator");
  summon?.addEventListener("click", () => {
    scrollToSection("#door");
    showToast("13층. 엘리베이터 문이 움직이지 않는다.", 2600);
  });
}

function setupRoomNavigation() {
  $$("[data-room-next]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.cinema?.isActive()) return;
      const nextFloor = Number(button.dataset.roomNext);
      if (!Number.isFinite(nextFloor) || nextFloor < 1 || nextFloor > 13) return;

      state.deckRoom?.close();
      state.galleryRoom?.close();

      if (nextFloor === 13) {
        launchThirteen("13층. 문이 열렸다.");
        return;
      }

      const floorButton = panel?.querySelector(`.floor-btn[data-floor="${nextFloor}"]`);
      floorButton?.click();
    });
  });
}

function setupDoorJolt() {
  const door = document.getElementById("door");
  if (!door || !state.cinema) return;

  let armed = true;
  let retryTimer = 0;
  let lastScrollAt = performance.now();
  window.addEventListener("scroll", () => {
    lastScrollAt = performance.now();
  }, { passive: true });

  const scheduleRetry = (ms) => {
    if (retryTimer) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      trigger();
    }, ms);
  };

  const trigger = () => {
    if (!armed) return;
    if (state.floorInteracted || state.doorJoltPlayed) {
      armed = false;
      observer.disconnect();
      return;
    }
    if (state.trailerOpen || state.cinema.isActive()) {
      scheduleRetry(800);
      return;
    }
    if (state.opening?.isActive()) {
      scheduleRetry(600);
      return;
    }
    if (performance.now() - lastScrollAt < 220) {
      scheduleRetry(180);
      return;
    }
    armed = false;
    state.doorJoltPlayed = true;
    observer.disconnect();
    enableSound(false, true);
    window.setTimeout(() => {
      if (state.cinema?.isActive()) return;
      const rect = door.getBoundingClientRect();
      if (rect.top > window.innerHeight * 0.2 || rect.bottom < window.innerHeight * 0.6) return;
      const anchor = state.scene?.getDoorAnchor?.();
      state.scene?.setPaused(true);
      state.cinema.playDoorJolt(() => {
        setWhisper("문이 멈췄다. 패널이 당신을 기다린다.", true);
      }, { inline: true, anchor });
    }, 160);
  };

  const visibleRatio = Math.min(0.85, (window.innerHeight * 0.8) / door.offsetHeight);
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) trigger();
      }
    },
    { threshold: visibleRatio }
  );
  observer.observe(door);
}

/* =========================================================================
   interactions
   ========================================================================= */

function setupRules() {
  $$(".rule").forEach((rule) => {
    rule.addEventListener("click", () => {
      rule.classList.toggle("is-open");
      enableSound(false);
      state.sound.whisper();
      state.sound.click();
    });
  });
}

function setupStill() {
  if (!stillFrame || !window.matchMedia("(pointer: fine)").matches) return;
  stillFrame.addEventListener("pointermove", (event) => {
    const rect = stillFrame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    stillFrame.style.transform = `perspective(1100px) rotateY(${x * 2.6}deg) rotateX(${-y * 2.3}deg) translate3d(${x * 8}px, ${y * 7}px, 0)`;
  });
  stillFrame.addEventListener("pointerleave", () => {
    stillFrame.style.transform = "";
  });
}

function setupWorldEvents() {
  window.addEventListener("13f:opening-open", () => {
    if (state.sound.enabled) {
      state.sound.rumble(2.0);
      window.setTimeout(() => state.sound.chime(), 450);
    }
  });
}

function setupChapterNav() {
  $$(".chapter-rail a").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const target = document.getElementById(link.getAttribute("href").slice(1));
      scrollToSection(target || link.getAttribute("href"));
    });
  });
}

/* =========================================================================
   teaser
   ========================================================================= */

const trailerShots = $$(".teaser-shot");
const trailerDurations = [1700, 1900, 2100, 2100, 2100, 2300, 2300, 2700, 2800];
const trailerCues = [
  "none",
  "chime",
  "rumble",
  "whisper",
  "whisper",
  "sting",
  "rumble",
  "sting",
  "chime",
];

function clearTrailerTimers() {
  state.trailerTimers.forEach((timer) => clearTimeout(timer));
  state.trailerTimers = [];
  cancelAnimationFrame(state.trailerRAF);
}

function openTrailer() {
  if (state.trailerOpen) return;
  state.trailerOpen = true;
  document.body.classList.add("is-locked");
  teaser.classList.add("is-open");
  teaser.setAttribute("aria-hidden", "false");
  syncScenePlayback();
  enableSound(false);
  state.sound.rumble(1.5);

  trailerShots.forEach((shot) => shot.classList.remove("is-active"));
  let elapsed = 0;
  trailerDurations.forEach((duration, index) => {
    const timer = window.setTimeout(() => {
      trailerShots.forEach((shot) => shot.classList.remove("is-active"));
      trailerShots[index]?.classList.add("is-active");
      const cue = trailerCues[index];
      if (cue === "chime") state.sound.chime();
      else if (cue === "rumble") state.sound.rumble(1.8);
      else if (cue === "whisper") state.sound.whisper();
      else if (cue === "sting") state.sound.sting();
    }, elapsed);
    state.trailerTimers.push(timer);
    elapsed += duration;
  });

  const total = elapsed;
  const started = performance.now();
  const tick = () => {
    if (!state.trailerOpen) return;
    const progress = clamp((performance.now() - started) / total, 0, 1);
    trailerProgress.style.width = `${progress * 100}%`;
    if (progress < 1) state.trailerRAF = requestAnimationFrame(tick);
  };
  state.trailerRAF = requestAnimationFrame(tick);
}

function closeTrailer() {
  if (!state.trailerOpen) return;
  state.trailerOpen = false;
  clearTrailerTimers();
  teaser.classList.remove("is-open");
  teaser.setAttribute("aria-hidden", "true");
  document.body.classList.remove("is-locked");
  trailerProgress.style.width = "0%";
  window.setTimeout(() => {
    trailerShots.forEach((shot) => shot.classList.remove("is-active"));
  }, 500);
  syncScenePlayback();
}

function setupTrailer() {
  $("#play-teaser")?.addEventListener("click", openTrailer);
  $("#teaser-skip")?.addEventListener("click", closeTrailer);
  $("#teaser-close")?.addEventListener("click", closeTrailer);
  teaser?.addEventListener("click", (event) => {
    if (event.target === teaser || event.target === teaserStage) closeTrailer();
  });
}

/* =========================================================================
   misc
   ========================================================================= */

function setupClock() {
  let seconds = 0;
  window.setInterval(() => {
    seconds = (seconds + 1) % 60;
    timecode.textContent = `23:17:${String(seconds).padStart(2, "0")}`;
  }, 1000);
}

function setupSound() {
  soundToggle?.addEventListener("click", toggleSound);
  $("#footer-sound")?.addEventListener("click", toggleSound);
}

function setupKeyboard() {
  let recent = "";
  window.addEventListener("keydown", (event) => {
    if (state.galleryRoom?.isOpen() || state.deckRoom?.isOpen()) return;
    if (event.key === "Escape" && state.trailerOpen) {
      closeTrailer();
      return;
    }
    if (event.key.toLowerCase() === "s" && !event.metaKey && !event.ctrlKey) {
      toggleSound();
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      recent += event.key;
      if (recent.length > 4) recent = recent.slice(-4);
      if (recent.includes("13") && !state.descentBusy) {
        recent = "";
        showToast("존재하지 않는 층을 눌렀다.", 2500);
        if (state.opening?.isActive()) {
          enableSound(false);
          state.opening.enter(() => scrollToSection("#log"));
        } else {
          scrollToSection("#door");
        }
      }
    }
  });
}

function setupHeroReveal() {
  // Start the hero's own choreography as soon as the loading screen lifts.
  if ('requestAnimationFrame' in window) {
    requestAnimationFrame(() => {
      $$(".hero .reveal").forEach((el) => el.classList.add("is-visible"));
    });
  }
}

/* =========================================================================
   init
   ========================================================================= */

function init() {
  state.opening = initOpening();
  state.cinema = initCinema(state.sound);
  state.galleryRoom = initGalleryRoom();
  state.deckRoom = initDeckRoom();
  setupCursor();
  setupReveals();
  setupElevator();
  setupRoomNavigation();
  setupDoorJolt();
  setupRules();
  setupStill();
  setupWorldEvents();
  setupChapterNav();
  setupTrailer();
  setupClock();
  setupSound();
  setupKeyboard();
  setupHeroReveal();
  window.setInterval(syncScenePlayback, 180);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  updateScrollFrame();
  startScene();
  requestAnimationFrame(bootSequence);
  window.setTimeout(finishBoot, 4400);

  window.__13F = {
    state,
    openTrailer,
    closeTrailer,
    handleDescent,
    scrollToSection,
    showToast,
  };
}

init();
