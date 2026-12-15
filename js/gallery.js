/* -------------------------------------------------------------------------
   13F — FLOOR 12
   The brand archive: posters and title logos, entered from floor 12.
   ------------------------------------------------------------------------- */

export function initGalleryRoom() {
  const room = document.getElementById("gallery-room");
  const scroll = document.getElementById("gallery-scroll");
  if (!room || !scroll) {
    return { open: () => {}, close: () => {}, isOpen: () => false };
  }

  const progress = document.getElementById("gallery-progress");
  const closeButton = document.getElementById("gallery-close");
  const leaveButton = document.getElementById("gallery-leave");
  const lightbox = document.getElementById("gallery-lightbox");
  const lightboxImage = document.getElementById("gallery-lightbox-image");
  const lightboxCaption = document.getElementById("gallery-lightbox-caption");
  const lightboxClose = document.getElementById("gallery-lightbox-close");
  const lightboxBackdrop = document.getElementById("gallery-lightbox-backdrop");
  const revealEls = [...room.querySelectorAll(".gallery-reveal")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let isOpen = false;
  let previousFocus = null;
  let ticking = false;
  let lightboxOpen = false;
  let lightboxTrigger = null;

  // Warm the poster and transparent-logo files before the room fades in.
  [
    "assets/poster-11-17-1.jpg",
    "assets/poster-11-17-2.jpg",
    "assets/poster-11-17-3.jpg",
    "assets/poster-11-17-4.jpg",
    "assets/logo-1117.png",
    "assets/logo-eleven-seventeen.png",
  ].forEach((src) => {
    const img = new Image();
    img.src = src;
  });

  function revealVisible() {
    if (!isOpen) return;
    const view = scroll.getBoundingClientRect();
    const trigger = view.bottom - view.height * 0.07;
    for (const el of revealEls) {
      if (el.classList.contains("is-visible")) continue;
      if (el.getBoundingClientRect().top < trigger) el.classList.add("is-visible");
    }
  }

  function updateChrome() {
    const max = Math.max(1, scroll.scrollHeight - scroll.clientHeight);
    if (progress) progress.style.width = `${Math.min(1, scroll.scrollTop / max) * 100}%`;
    revealVisible();
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      updateChrome();
    });
  }

  function setupReveals() {
    revealEls.forEach((el) => el.classList.remove("is-visible"));
    if (reduceMotion) {
      revealEls.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    requestAnimationFrame(revealVisible);
  }

  function openLightbox(image, trigger) {
    if (!isOpen || lightboxOpen || !lightbox || !lightboxImage) return;
    lightboxOpen = true;
    lightboxTrigger = trigger;
    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt || "";
    const isLogo = Boolean(image.closest(".logo-card, .gallery-logo-hero"));
    lightboxImage.classList.toggle("logo-glow", isLogo);
    lightboxImage.classList.toggle("is-logo", isLogo);
    if (lightboxCaption) lightboxCaption.textContent = image.alt || "";
    lightbox.classList.add("is-open");
    lightbox.setAttribute("aria-hidden", "false");
    lightboxClose?.focus({ preventScroll: true });
  }

  function closeLightbox(restoreFocus = true) {
    if (!lightboxOpen) return;
    lightboxOpen = false;
    lightbox?.classList.remove("is-open");
    lightbox?.setAttribute("aria-hidden", "true");
    if (lightboxImage) {
      lightboxImage.removeAttribute("src");
      lightboxImage.alt = "";
      lightboxImage.classList.remove("logo-glow", "is-logo");
    }
    if (lightboxCaption) lightboxCaption.textContent = "";
    const returnTo = lightboxTrigger;
    lightboxTrigger = null;
    if (restoreFocus && returnTo?.focus) returnTo.focus({ preventScroll: true });
  }

  function registerZoom(trigger, image) {
    if (!trigger || !image) return;
    trigger.setAttribute("role", "button");
    trigger.setAttribute("tabindex", "0");
    trigger.setAttribute("aria-label", `크게 보기 ${image.alt || "이미지"}`);
    trigger.addEventListener("click", () => openLightbox(image, trigger));
    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openLightbox(image, trigger);
    });
  }

  room.querySelectorAll(".poster-card, .logo-card").forEach((card) => {
    registerZoom(card, card.querySelector("img"));
  });
  room.querySelectorAll(".gallery-logo-hero img").forEach((image) => {
    registerZoom(image, image);
  });

  function open() {
    if (isOpen) return;
    isOpen = true;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add("is-gallery");
    room.classList.add("is-open");
    room.setAttribute("aria-hidden", "false");
    scroll.scrollTop = 0;
    if (progress) progress.style.width = "0%";
    setupReveals();
    updateChrome();
    requestAnimationFrame(() => {
      scroll.scrollTop = 0;
      updateChrome();
      scroll.focus({ preventScroll: true });
    });
  }

  function close() {
    if (!isOpen) return;
    closeLightbox(false);
    isOpen = false;
    room.classList.remove("is-open");
    room.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-gallery");
    scroll.scrollTop = 0;
    if (progress) progress.style.width = "0%";
    if (previousFocus) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }

  closeButton?.addEventListener("click", close);
  leaveButton?.addEventListener("click", close);
  lightboxClose?.addEventListener("click", () => closeLightbox());
  lightboxBackdrop?.addEventListener("click", () => closeLightbox());
  scroll.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  window.addEventListener("keydown", (event) => {
    if (!isOpen || event.key !== "Escape") return;
    if (document.body.classList.contains("is-cinema")) return;
    event.preventDefault();
    if (lightboxOpen) closeLightbox();
    else close();
  });

  return { open, close, isOpen: () => isOpen };
}
