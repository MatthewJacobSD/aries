(function (): void {
  "use strict";

  const scrollLocks = new Set<unknown>();

  function formatNum(n: unknown): string {
    if (n === undefined || n === null) {
      return "0";
    }
    return Number(n).toLocaleString("en-US", {minimumFractionDigits: 0});
  }

  function escapeHtml(str: unknown): string {
    if (!str) {
      return "";
    }
    const div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
  }

  function getParam(name: string): string | null {
    return new URLSearchParams(window.location.search).get(name);
  }

  function setScrollLock(owner: unknown, locked: boolean): void {
    if (locked) {
      scrollLocks.add(owner);
    } else {
      scrollLocks.delete(owner);
    }
    document.body.style.overflow = scrollLocks.size ? "hidden" : "";
  }

  function isCompactViewport(): boolean {
    return window.matchMedia("(max-width: 800px)").matches;
  }

  function toggleSiteNav(button: HTMLElement): void {
    const nav =
      button.parentElement?.querySelector("nav.primary") || document.querySelector("nav.primary");
    const isOpen = button.classList.toggle("open");
    if (nav) {
      nav.classList.toggle("open", isOpen);
    }
    button.setAttribute("aria-expanded", String(isOpen));
  }

  /* Native <select> popups are drawn by the OS and cannot be themed. On desktop
     pointers the Aries menu replaces the popup; the native element stays in the
     DOM (id, value, form submission, page CSS) and remains the source of truth. */
  let menuEl: HTMLElement | null = null;
  let openSelect: HTMLSelectElement | null = null;
  let activeIndex = -1;

  function usesAriesSelect(select: HTMLSelectElement): boolean {
    return (
      !select.multiple &&
      select.size <= 1 &&
      !select.disabled &&
      !select.hasAttribute("data-native-select")
    );
  }

  function isCoarsePointer(): boolean {
    return window.matchMedia("(pointer: coarse)").matches;
  }

  function menuItems(): HTMLElement[] {
    return menuEl ? Array.from(menuEl.querySelectorAll<HTMLElement>(".aries-select-option")) : [];
  }

  function ensureMenu(): HTMLElement {
    if (!menuEl) {
      menuEl = document.createElement("div");
      menuEl.className = "aries-select-menu";
      menuEl.setAttribute("role", "listbox");
      menuEl.hidden = true;
      document.body.appendChild(menuEl);
    }
    return menuEl;
  }

  function placeMenu(select: HTMLSelectElement, menu: HTMLElement): void {
    const rect = select.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = rect.bottom + 6;
    const above = rect.top - height - 6;
    const top = below + height > window.innerHeight - 8 && above > 8 ? above : below;
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${top}px`;
    menu.style.minWidth = `${rect.width}px`;
  }

  function setActive(index: number): void {
    const items = menuItems();
    if (!items.length) {
      return;
    }
    activeIndex = Math.max(0, Math.min(index, items.length - 1));
    items.forEach((item, i) => item.classList.toggle("is-active", i === activeIndex));
    items[activeIndex].scrollIntoView({block: "nearest"});
  }

  function closeAriesSelect(): void {
    if (!openSelect) {
      return;
    }
    if (menuEl) {
      menuEl.hidden = true;
    }
    openSelect = null;
    activeIndex = -1;
  }

  function openAriesSelect(select: HTMLSelectElement): void {
    closeAriesSelect();
    const menu = ensureMenu();
    menu.textContent = "";
    Array.from(select.options).forEach((option, index) => {
      const item = document.createElement("div");
      item.className = "aries-select-option";
      item.setAttribute("role", "option");
      item.dataset.index = String(index);
      item.textContent = option.text;
      item.setAttribute("aria-selected", String(option.selected));
      if (option.selected) {
        item.classList.add("is-selected");
      }
      if (option.disabled) {
        item.setAttribute("aria-disabled", "true");
      }
      menu.appendChild(item);
    });
    menu.hidden = false;
    openSelect = select;
    placeMenu(select, menu);
    setActive(Math.max(select.selectedIndex, 0));
  }

  function chooseIndex(index: number): void {
    const select = openSelect;
    if (!select) {
      return;
    }
    const option = select.options[index];
    closeAriesSelect();
    select.focus();
    if (!option || option.disabled || select.selectedIndex === index) {
      return;
    }
    select.selectedIndex = index;
    select.dispatchEvent(new Event("input", {bubbles: true}));
    select.dispatchEvent(new Event("change", {bubbles: true}));
  }

  document.addEventListener("mousedown", (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (menuEl && !menuEl.hidden && target && menuEl.contains(target)) {
      event.preventDefault();
      const item = target.closest<HTMLElement>(".aries-select-option");
      if (item && item.getAttribute("aria-disabled") !== "true") {
        chooseIndex(Number(item.dataset.index ?? -1));
      }
      return;
    }
    if (openSelect && target !== openSelect) {
      closeAriesSelect();
    }
    if (event.button !== 0 || isCoarsePointer()) {
      return;
    }
    const select = target?.closest("select");
    if (!(select instanceof HTMLSelectElement) || !usesAriesSelect(select)) {
      return;
    }
    event.preventDefault();
    select.focus();
    if (openSelect === select) {
      closeAriesSelect();
    } else {
      openAriesSelect(select);
    }
  });

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (openSelect) {
      const count = menuItems().length;
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          setActive(activeIndex + 1);
          return;
        case "ArrowUp":
          event.preventDefault();
          setActive(activeIndex - 1);
          return;
        case "Home":
          event.preventDefault();
          setActive(0);
          return;
        case "End":
          event.preventDefault();
          setActive(count - 1);
          return;
        case "Enter":
        case " ":
          event.preventDefault();
          chooseIndex(activeIndex);
          return;
        case "Escape": {
          const select = openSelect;
          event.preventDefault();
          closeAriesSelect();
          select?.focus();
          return;
        }
        case "Tab":
          closeAriesSelect();
          return;
        default:
          return;
      }
    }
    const target = event.target instanceof Element ? event.target : null;
    const select = target?.closest("select");
    if (!(select instanceof HTMLSelectElement) || !usesAriesSelect(select)) {
      return;
    }
    if (["ArrowDown", "ArrowUp", " ", "Enter"].includes(event.key)) {
      event.preventDefault();
      openAriesSelect(select);
    }
  });

  window.addEventListener("resize", closeAriesSelect);
  window.addEventListener(
    "scroll",
    (event: Event) => {
      if (!openSelect || !menuEl) {
        return;
      }
      if (event.target instanceof Node && menuEl.contains(event.target)) {
        return;
      }
      if (!openSelect.isConnected) {
        closeAriesSelect();
        return;
      }
      placeMenu(openSelect, menuEl);
    },
    true
  );

  window.AriesUtils = {
    scrollLocks,
    formatNum,
    escapeHtml,
    getParam,
    setScrollLock,
    isCompactViewport,
    toggleSiteNav
  };
})();
