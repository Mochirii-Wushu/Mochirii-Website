"use client";

import { Phrase } from "@/components/locale/Locale";

import Link from "next/link";
import { ShellIcon } from "../ShellIcon";
import type { MouseEvent } from "react";
import type { NavItem } from "@/lib/site-navigation";

export type HeaderAuthState = {
  signedIn: boolean;
  activeMember: boolean;
  moderator: boolean;
  spinnerViewer: boolean;
};

export function navKeyFromPath(pathname: string | null) {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/index.html") return "home";
  if (path === "/social") return "social-host";
  if (path === "/forums") return "forums-host";
  if (path === "/raffle" || path.startsWith("/raffle/")) return "raffle";
  return path.slice(1).replace(/\.html$/, "") || "home";
}

export function navItemHidden(item: NavItem, authState: HeaderAuthState) {
  if (item.auth === "signed-out") return authState.signedIn;
  if (item.auth === "signed-in") return !authState.signedIn;
  if (item.auth === "verified") return !authState.activeMember;
  if (item.auth === "moderator") return !authState.moderator;
  if (item.auth === "spinner-viewer") return !authState.spinnerViewer;
  return false;
}

export function SiteNavLink({
  item,
  activeKey,
  className,
  onClick,
  hidden = false,
}: {
  item: NavItem;
  activeKey?: string;
  className: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  hidden?: boolean;
}) {
  const isActive = !item.external && item.nav === activeKey;
  const authAttrs =
    item.auth === "signed-out"
      ? { "data-auth-signed-out": true }
      : item.auth === "signed-in"
        ? { "data-auth-signed-in": true }
        : item.auth === "verified"
          ? { "data-auth-verified": true }
          : item.auth === "moderator"
            ? { "data-auth-moderator": true }
            : item.auth === "spinner-viewer"
              ? { "data-auth-spinner-viewer": true }
            : {};

  // Load Shop in a fresh document without the previous page's analytics listeners.
  if (item.external || item.nav === "shop") {
    return (
      <a
        className={`${className}${isActive ? " is-active" : ""}`}
        aria-current={isActive ? "page" : undefined}
        href={item.href}
        data-nav={item.nav}
        onClick={onClick}
        hidden={hidden}
        {...authAttrs}
      >
        <ShellIcon name={item.nav} /> <Phrase id={item.label} />
      </a>
    );
  }

  return (
    <Link
      className={`${className}${isActive ? " is-active" : ""}`}
      href={item.href}
      prefetch={activeKey === "home" || item.href === "/" || item.auth ? false : null}
      data-nav={item.nav}
      aria-current={isActive ? "page" : undefined}
      onClick={onClick}
      hidden={hidden}
      {...authAttrs}
    >
      <ShellIcon name={item.nav} /> <Phrase id={item.label} />
    </Link>
  );
}
