(function () {
  "use strict";

  /* ------------------------[Modal / Focus]------------------------ */
  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  interface ModalEntry {
    overlay: HTMLElement;
    previousFocus: Element | null;
    options: AriesModalOptions;
  }

  const modalStack: ModalEntry[] = [];

  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function focusableIn(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.hidden && el.getAttribute("aria-hidden") !== "true"
    );
  }

  function openModal(overlay: HTMLElement, options: AriesModalOptions = {}) {
    if (modalStack.some((entry) => entry.overlay === overlay)) {
      return {close: () => closeModal(overlay)};
    }
    const entry = {
      overlay,
      previousFocus: document.activeElement,
      options
    };
    modalStack.push(entry);

    overlay.setAttribute("role", options.role || "dialog");
    overlay.setAttribute("aria-modal", "true");
    if (options.labelledBy) {
      overlay.setAttribute("aria-labelledby", options.labelledBy);
    }
    overlay.style.display = "";
    overlay.classList.remove("open");

    if (!overlay.dataset.ariesBackdrop) {
      overlay.dataset.ariesBackdrop = "true";
      overlay.addEventListener("click", (event: MouseEvent) => {
        if (event.target === overlay) {
          closeModal(overlay, "backdrop");
        }
      });
    }

    requestAnimationFrame(() => {
      overlay.classList.add("open");
      const target = options.initialFocus || focusableIn(overlay)[0];
      if (target) {
        target.focus();
      }
    });

    return {close: () => closeModal(overlay)};
  }

  function closeModal(overlay: HTMLElement, reason = "api") {
    const index = modalStack.findIndex((entry) => entry.overlay === overlay);
    if (index === -1) {
      return;
    }
    const [entry] = modalStack.splice(index, 1);
    overlay.classList.remove("open");

    const finalize = () => {
      // A rapid re-open cancels the pending hide/remove.
      if (modalStack.some((existing) => existing.overlay === overlay)) {
        return;
      }
      overlay.style.display = "none";
      if (entry.options.removeOnClose && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      const previous = entry.previousFocus as HTMLElement | null;
      if (previous && previous.isConnected && typeof previous.focus === "function") {
        previous.focus();
      }
      if (entry.options.onClosed) {
        entry.options.onClosed(reason);
      }
    };

    if (prefersReducedMotion()) {
      finalize();
    } else {
      setTimeout(finalize, 180);
    }

    if (reason === "escape" || reason === "backdrop") {
      if (entry.options.onDismiss) {
        entry.options.onDismiss(reason);
      }
    }
  }

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    const top = modalStack[modalStack.length - 1];
    if (!top) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeModal(top.overlay, "escape");
      return;
    }
    if (event.key !== "Tab") {
      return;
    }

    const items = focusableIn(top.overlay);
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function confirmDialog(title: unknown, message: unknown, options: AriesConfirmOptions = {}) {
    return new Promise<boolean>((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "modal-overlay aries-confirm-overlay";
      const box = document.createElement("div");
      box.className = "modal";

      const head = document.createElement("div");
      head.className = "modal-head";
      const heading = document.createElement("h3");
      heading.id = `aries-confirm-${Date.now()}`;
      heading.textContent = String(title || "Are you sure?");
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "modal-close";
      dismiss.setAttribute("aria-label", "Close");
      dismiss.textContent = "×";
      head.append(heading, dismiss);

      const body = document.createElement("p");
      body.className = "toast-message";
      body.textContent = String(message || "");

      const actions = document.createElement("div");
      actions.className = "modal-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn";
      cancel.textContent = options.cancelLabel || "Cancel";
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = options.danger ? "btn btn-danger" : "btn";
      accept.textContent = options.confirmLabel || "Confirm";
      actions.append(cancel, accept);

      box.append(head, body, actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);

      let settled = false;
      const finish = (value: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        closeModal(overlay);
        resolve(value);
      };

      dismiss.addEventListener("click", () => finish(false));
      cancel.addEventListener("click", () => finish(false));
      accept.addEventListener("click", () => finish(true));

      openModal(overlay, {
        initialFocus: cancel,
        labelledBy: heading.id,
        removeOnClose: true,
        onDismiss: () => finish(false)
      });
    });
  }

  /* ------------------------[Toast]------------------------ */
  function showToast(
    type: string,
    title: unknown,
    message: unknown,
    options: AriesToastOptions = {}
  ) {
    let root = document.getElementById("aries-toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "aries-toast-root";
      root.setAttribute("aria-live", "polite");
      root.setAttribute("aria-atomic", "false");
      document.body.appendChild(root);
    }

    const isError = type !== "ok";
    const duration = options.duration ?? (isError ? 0 : 1600);
    const overlay = document.createElement("div");
    overlay.className = `modal-overlay aries-toast-overlay ${
      isError ? "toast-error-overlay" : "toast-success-overlay"
    }`;
    const modal = document.createElement("div");
    modal.className = `modal aries-toast ${isError ? "toast-err" : "toast-ok"}`;

    const head = document.createElement("div");
    head.className = "modal-head";
    const heading = document.createElement("h3");
    heading.textContent = String(title ?? "");
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "modal-close";
    dismiss.setAttribute("aria-label", "Close");
    dismiss.textContent = "×";
    head.append(heading, dismiss);

    const body = document.createElement("p");
    body.className = "toast-message";
    body.textContent = String(message ?? "");

    modal.append(head, body);
    overlay.appendChild(modal);
    root.appendChild(overlay);

    let timer: number | null = null;
    let closed = false;
    const close = () => {
      if (closed) {
        return;
      }
      closed = true;
      if (timer) {
        clearTimeout(timer);
      }
      if (isError) {
        closeModal(overlay);
      } else {
        overlay.classList.remove("open");
        setTimeout(() => overlay.remove(), prefersReducedMotion() ? 0 : 180);
      }
    };

    dismiss.addEventListener("click", close);
    overlay.addEventListener("click", (event: MouseEvent) => {
      if (event.target === overlay) {
        close();
      }
    });

    if (isError) {
      openModal(overlay, {initialFocus: dismiss, onDismiss: close});
    } else {
      requestAnimationFrame(() => overlay.classList.add("open"));
    }
    if (duration > 0) {
      timer = setTimeout(close, duration);
    }

    // Keep the stack short without wiping unrelated toasts.
    while (root.children.length > 3) {
      const oldest = root.firstElementChild as HTMLElement;
      if (oldest.classList.contains("toast-error-overlay")) {
        closeModal(oldest);
        setTimeout(() => oldest.remove(), prefersReducedMotion() ? 0 : 200);
      } else {
        oldest.remove();
      }
    }

    return {close};
  }

  window.AriesModal = {
    showToast,
    openModal,
    closeModal,
    confirmDialog
  };
})();
