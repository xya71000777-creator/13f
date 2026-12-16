/* -------------------------------------------------------------------------
   13F — FLOORS 01–11
   The complete Netflix proposal reader. Each floor opens one section of the
   document; floor 12 is the separate brand/poster archive.
   ------------------------------------------------------------------------- */

export function initDeckRoom() {
  const room = document.getElementById("deck-room");
  const scroll = document.getElementById("deck-scroll");
  if (!room || !scroll) {
    return { open: () => {}, close: () => {}, isOpen: () => false };
  }

  const progress = document.getElementById("deck-progress");
  const brand = document.getElementById("deck-brand");
  const closeButton = document.getElementById("deck-close");
  const leaveButton = document.getElementById("deck-leave");
  const footerLine = document.getElementById("deck-end-line");
  const nextButton = document.getElementById("deck-next-floor");
  const nextFloorNumber = document.getElementById("deck-next-floor-number");
  const pages = [...room.querySelectorAll(".deck-page")];
  const pageNumbers = pages
    .map((page) => Number(page.dataset.deckPage))
    .filter((number) => Number.isFinite(number));
  const revealEls = [...room.querySelectorAll(".deck-reveal")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let isOpen = false;
  let previousFocus = null;
  let ticking = false;
  let currentPage = pageNumbers[0] || 1;

  function activePageEl() {
    return pages.find((page) => page.classList.contains("is-active")) || null;
  }

  function revealVisible() {
    if (!isOpen) return;
    const view = scroll.getBoundingClientRect();
    const trigger = view.bottom - view.height * 0.07;
    const active = activePageEl();
    for (const el of revealEls) {
      if (el.classList.contains("is-visible")) continue;
      const owner = el.closest(".deck-page");
      if (owner && owner !== active) continue;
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
      const active = activePageEl();
      revealEls.forEach((el) => {
        const owner = el.closest(".deck-page");
        if (!owner || owner === active) el.classList.add("is-visible");
      });
      return;
    }
    requestAnimationFrame(revealVisible);
  }

  function open(pageNumber) {
    if (isOpen) return;
    const requested = Number(pageNumber);
    const page = pageNumbers.includes(requested) ? requested : currentPage;
    currentPage = page;
    isOpen = true;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pages.forEach((el) => el.classList.toggle("is-active", Number(el.dataset.deckPage) === page));
    if (brand) brand.innerHTML = `13F <i>·</i> FLOOR ${String(page).padStart(2, "0")}`;
    if (footerLine) {
      const nextPage = pages.find((el) => Number(el.dataset.deckPage) === page + 1);
      const nextTitle = nextPage?.querySelector(".deck-title")?.textContent.trim();
      footerLine.textContent = nextTitle
        ? `다음, FLOOR ${String(page + 1).padStart(2, "0")} — ${nextTitle}.`
        : "다음, FLOOR 12 — 브랜드 아카이브.";
    }
    const nextFloor = page < 11 ? page + 1 : 12;
    const nextFloorLabel = `FLOOR ${String(nextFloor).padStart(2, "0")}`;
    if (nextButton) {
      nextButton.dataset.roomNext = String(nextFloor);
      nextButton.setAttribute("aria-label", `다음 층 ${nextFloorLabel}로 이동`);
    }
    if (nextFloorNumber) nextFloorNumber.textContent = String(nextFloor).padStart(2, "0");
    document.body.classList.add("is-deck");
    room.classList.add("is-open");
    room.setAttribute("aria-hidden", "false");
    scroll.scrollTop = 0;
    if (progress) progress.style.width = "0%";
    setupReveals();
    updateChrome();
    requestAnimationFrame(() => {
      updateChrome();
      scroll.focus({ preventScroll: true });
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    room.classList.remove("is-open");
    room.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-deck");
    scroll.scrollTop = 0;
    if (progress) progress.style.width = "0%";
    if (previousFocus) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }

  closeButton?.addEventListener("click", close);
  leaveButton?.addEventListener("click", close);
  room.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const target = room.querySelector(link.getAttribute("href"));
    if (!target) return;
    event.preventDefault();
    const top = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    const previousBehavior = scroll.style.scrollBehavior;
    scroll.style.scrollBehavior = "auto";
    scroll.scrollTop = Math.max(0, top - 54);
    scroll.style.scrollBehavior = previousBehavior;
  });
  scroll.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  window.addEventListener("keydown", (event) => {
    if (!isOpen || event.key !== "Escape") return;
    if (document.body.classList.contains("is-cinema")) return;
    event.preventDefault();
    close();
  });

  return {
    open,
    close,
    isOpen: () => isOpen,
    page: () => currentPage,
  };
}
