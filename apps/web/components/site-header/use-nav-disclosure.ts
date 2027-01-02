import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

const fineHover = "(hover: hover) and (pointer: fine)";

export function useNavDisclosure(pathname: string, signedIn: boolean) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const mode = useRef<"hover" | "mouse" | "explicit">("explicit");
  const entryY = useRef(0);
  const lastPointer = useRef("");
  const focusFirst = useRef(false);
  const cancelClose = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  const dismiss = useCallback(() => {
    cancelClose();
    focusFirst.current = false;
    setOpenGroup(null);
  }, [cancelClose]);

  // A route or session change invalidates the old disclosure, including any pending exit.
  const [context, setContext] = useState({ pathname, signedIn });
  if (context.pathname !== pathname || context.signedIn !== signedIn) {
    setContext({ pathname, signedIn });
    setOpenGroup(null);
  }

  useLayoutEffect(() => {
    if (!openGroup) return;
    const panel = document.getElementById("nav-menu-" + openGroup);
    if (!panel) return;
    // Use the actual trigger position, including enlarged text and safe-area padding.
    panel.style.removeProperty("--shift");
    const rect = panel.getBoundingClientRect();
    const shift = Math.min(innerWidth - rect.right - 20, Math.max(20 - rect.left, 0));
    panel.style.setProperty("--shift", shift + "px");
    panel.style.setProperty("--panel-top", rect.top + "px");
    panel.scrollTop = 0;
    if (focusFirst.current) panel.querySelector("a")?.focus({ preventScroll: true });
    focusFirst.current = false;
    return cancelClose;
  }, [openGroup, cancelClose]);

  useEffect(() => {
    if (!openGroup) return;
    const group = headerRef.current?.querySelector('[data-dropdown][data-open="true"]');
    const outside = (event: Event) => {
      if (!group?.contains(event.target as Node)) dismiss();
    };
    const focus = (event: FocusEvent) => {
      if (group?.contains(event.target as Node)) cancelClose();
      else dismiss();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (group?.contains(document.activeElement)) {
        group.querySelector<HTMLButtonElement>("[data-dropdown-btn]")?.focus({ preventScroll: true });
      }
      dismiss();
    };
    const media = window.matchMedia(fineHover);
    media.addEventListener("change", dismiss);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("click", outside, true);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      media.removeEventListener("change", dismiss);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("click", outside, true);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [openGroup, dismiss, cancelClose]);

  const groupProps = (id: string) => ({
    // Keep native Tab order. Also support hosts where Tab skips links.
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const targets = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button, a[href]"));
      const index = targets.indexOf(event.target as HTMLElement);
      if (index <= 0) return;
      event.preventDefault();
      targets[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
    },
    onPointerEnter(event: PointerEvent<HTMLDivElement>) {
      if (event.pointerType !== "mouse" || event.buttons || !window.matchMedia(fineHover).matches) return;
      cancelClose();
      if (openGroup === id) {
        entryY.current = event.clientY;
        return;
      }
      if (headerRef.current?.querySelector("[data-dropdown-menu]:focus-within")) return;
      const triggerGroup = event.currentTarget;
      const headingDown = openGroup && event.clientY > entryY.current + 4;
      entryY.current = event.clientY;
      const open = () => {
        mode.current = "hover";
        setOpenGroup(id);
      };
      // Crossing a neighbouring trigger diagonally should still reach the original panel.
      if (headingDown) {
        timer.current = window.setTimeout(() => {
          if (triggerGroup.matches(":hover")) open();
          else dismiss();
        }, 90);
      } else {
        open();
      }
    },
    onPointerLeave(event: PointerEvent<HTMLDivElement>) {
      if (event.pointerType !== "mouse" || openGroup !== id || mode.current === "explicit") return;
      const panel = event.currentTarget.querySelector("[data-dropdown-menu]");
      cancelClose();
      timer.current = window.setTimeout(() => {
        if (!panel?.contains(document.activeElement) && mode.current !== "explicit") dismiss();
      }, 110);
    },
  });

  const triggerProps = (id: string) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      lastPointer.current = event.pointerType;
    },
    onClick(event: MouseEvent<HTMLButtonElement>) {
      cancelClose();
      // A mouse click following pointer entry confirms the open panel. Taps and keys toggle.
      const mouse = event.detail > 0 && lastPointer.current === "mouse"
        && window.matchMedia(fineHover).matches;
      const close = openGroup === id && !(mouse && mode.current === "hover");
      mode.current = mouse ? "mouse" : "explicit";
      setOpenGroup(close ? null : id);
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key === "Tab" && event.shiftKey) dismiss();
      if (event.key !== "ArrowDown" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      cancelClose();
      mode.current = "explicit";
      if (openGroup === id) {
        document.querySelector<HTMLAnchorElement>("#nav-menu-" + id + " a")?.focus();
      } else {
        focusFirst.current = true;
        setOpenGroup(id);
      }
    },
  });

  return { headerRef, openGroup, dismiss, groupProps, triggerProps };
}
