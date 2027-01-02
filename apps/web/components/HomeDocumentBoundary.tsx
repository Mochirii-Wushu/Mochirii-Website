"use client";

import { useEffect, useState, type ReactNode } from "react";

export function HomeDocumentBoundary({ pathname, children }: { pathname: string; children: ReactNode }) {
  const [initialHome] = useState(pathname === "/");
  const needsDocumentNavigation = initialHome !== (pathname === "/");

  useEffect(() => {
    // CSP belongs to the document, not a client-side route. Crossing Home's
    // player exception must obtain the destination's actual document policy.
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download") ||
        (anchor.target && anchor.target.toLowerCase() !== "_self")) return;
      // Only the verified viewer action may start this full-document transition.
      if (anchor.matches('a[data-auth-spinner-viewer][href="/spinner"]')) return;
      let destination: URL;
      try {
        destination = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (destination.origin !== window.location.origin || initialHome === (destination.pathname === "/")) return;
      event.preventDefault();
      window.location.assign(destination.href);
    };
    document.addEventListener("click", navigate, true);
    return () => document.removeEventListener("click", navigate, true);
  }, [initialHome]);

  useEffect(() => {
    if (needsDocumentNavigation) window.location.reload();
  }, [needsDocumentNavigation]);

  // Programmatic/history navigation cannot mount Home under another page's CSP
  // or retain Home's player permission while rendering a non-Home page.
  return needsDocumentNavigation ? null : children;
}
