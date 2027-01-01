"use client";

import { useCallback, useEffect, useRef, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";

type ElementRef<T extends HTMLElement> = {
  current: T | null;
};

type CloseMobileOptions = {
  returnFocus?: boolean;
};

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function getFocusable(root: HTMLElement | null) {
  if (!root) return [];

  return Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)).filter((el) => {
    if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
    if (el.tabIndex < 0 || el.closest("[hidden], [inert]") || getComputedStyle(el).visibility === "hidden") return false;
    return el.getClientRects().length > 0;
  });
}

export function useMobileMenuFocusTrap({
  mobileOpen,
  setMobileOpen,
  menuButtonRef,
  mobileShellRef,
  closeButtonRef,
}: {
  mobileOpen: boolean;
  setMobileOpen: Dispatch<SetStateAction<boolean>>;
  menuButtonRef: ElementRef<HTMLButtonElement>;
  mobileShellRef: ElementRef<HTMLDivElement>;
  closeButtonRef: ElementRef<HTMLButtonElement>;
}) {
  const lastFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return undefined;

    lastFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus({ preventScroll: true }), 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, [closeButtonRef, mobileOpen]);

  const closeMobile = useCallback(({ returnFocus = false }: CloseMobileOptions = {}) => {
    setMobileOpen(false);
    if (returnFocus) {
      window.setTimeout(() => {
        const focusTarget = lastFocusRef.current || menuButtonRef.current;
        focusTarget?.focus({ preventScroll: true });
        lastFocusRef.current = null;
      }, 0);
    }
  }, [menuButtonRef, setMobileOpen]);

  const trapMobileTab = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      closeMobile({ returnFocus: true });
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = getFocusable(mobileShellRef.current);
    if (!focusable.length) return;

    // Some mobile browsers skip anchors during native Tab navigation.
    // Move through the current visible list and scroll the next link into view.
    event.preventDefault();
    const current = focusable.findIndex((el) => el === document.activeElement);
    const start = current < 0 && event.shiftKey ? 0 : current;
    const next = (start + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
    focusable[next].focus();
  }, [closeMobile, mobileShellRef]);

  return { closeMobile, trapMobileTab };
}
