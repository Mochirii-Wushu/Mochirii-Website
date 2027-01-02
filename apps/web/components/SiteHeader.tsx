"use client";

import { LanguageControl, Phrase, useLanguage } from "@/components/locale/Locale";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OfficialGuildProfiles } from "@/components/OfficialGuildProfiles";
import { DISCORD_INVITE_URL } from "@/lib/public-urls";
import { accountWorkflowLinks, mochiCakesLink, navGroups, publicUtilityLinks } from "@/lib/site-navigation";
import { useEffect, useRef, useState } from "react";
import { ShellIcon } from "./ShellIcon";
import { useNavDisclosure } from "./site-header/use-nav-disclosure";
import {
  type HeaderAuthState,
  navItemHidden,
  navKeyFromPath,
  SiteNavLink,
} from "./site-header/header-navigation";
import { SpinnerViewerNavLink } from "./site-header/spinner-viewer-nav-link";
import { useMobileMenuFocusTrap } from "./site-header/use-mobile-menu-focus-trap";

export function SiteHeader({
  authState,
  ensureAuthLoaded,
  launchSpinnerViewer,
  reviewCakes,
}: {
  authState: HeaderAuthState;
  ensureAuthLoaded: () => Promise<void>;
  launchSpinnerViewer: () => Promise<boolean>;
  reviewCakes: boolean;
}) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const guildNavGroups = reviewCakes ? navGroups.map((group) => group.id === "guild" ? { ...group, items: [...group.items, mochiCakesLink] } : group) : navGroups;
  const activeKey = navKeyFromPath(pathname);
  const { headerRef, openGroup, dismiss, groupProps, triggerProps } = useNavDisclosure(pathname, authState.signedIn);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileShellRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { closeMobile, trapMobileTab } = useMobileMenuFocusTrap({
    mobileOpen,
    setMobileOpen,
    menuButtonRef,
    mobileShellRef,
    closeButtonRef,
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const viewport = window.matchMedia("(max-width: 980px)");
    const closeOnDesktop = () => {
      if (!viewport.matches) closeMobile();
    };
    viewport.addEventListener("change", closeOnDesktop);
    window.addEventListener("popstate", closeMobileOnHistory);
    function closeMobileOnHistory() { closeMobile(); }
    return () => {
      viewport.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("popstate", closeMobileOnHistory);
    };
  }, [mobileOpen, closeMobile]);

  return (
    <header
      id="site-header"
      ref={headerRef}
      className="site-header"
      onPointerEnter={() => void ensureAuthLoaded()}
      onPointerDown={() => void ensureAuthLoaded()}
      onFocusCapture={() => void ensureAuthLoaded()}
    >
      <a className="skip-link" href="#main">
        {t("Skip to main content")}
      </a>

      <div className="header-wrap">
        <Link className="brand" href="/" prefetch={false}>
          <span className="brand-mark" aria-hidden="true">
            <Image
              className="brand-emblem"
              src="/assets/img/brand/emblem.webp"
              alt=""
              width={56}
              height={56}
              sizes="56px"
              loading="eager"
              fetchPriority={pathname === "/perks/rewards" ? "high" : "low"}
            />
          </span>
          <span className="brand-text">
            <span className="brand-name">Mōchirīī</span>
            <span className="brand-sub">Asia Pacific Guild</span>
          </span>
        </Link>

        <nav className="nav" aria-label="Primary">
          {guildNavGroups.map((group) => {
            const isOpen = openGroup === group.id;

            return (
              <div
                className="nav-group"
                data-dropdown
                data-open={isOpen ? "true" : "false"}
                data-section={group.id}
                {...groupProps(group.id)}
                key={group.id}
              >
                <button
                  className="nav-link nav-trigger"
                  type="button"
                  data-dropdown-btn
                  aria-expanded={isOpen}
                  aria-controls={`nav-menu-${group.id}`}
                  {...triggerProps(group.id)}
                >
                  <ShellIcon name={group.id} />
                  {t(group.label)}
                  <ShellIcon name="chevron" />
                </button>
                <div
                  className="nav-menu"
                  id={`nav-menu-${group.id}`}
                  hidden={!isOpen}
                  data-dropdown-menu
                >
                  <div>
                    {group.items.filter((item) => !navItemHidden(item, authState)).map((item) => (
                      <SiteNavLink
                        className="nav-item"
                        item={item}
                        activeKey={activeKey}
                        key={item.nav}
                        onClick={dismiss}
                      />
                    ))}
                  </div>
                  {group.id === "guild" ? (
                    <OfficialGuildProfiles
                      placement="header"
                      onNavigate={dismiss}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}

          {publicUtilityLinks.filter((item) => !item.auth).map((item) => (
            <SiteNavLink
              className={`nav-link${item.auth ? " nav-auth-link" : ""}`}
              item={item}
              activeKey={activeKey}
              key={item.nav}
              hidden={navItemHidden(item, authState)}
            />
          ))}

          <div className="nav-auth-slot">
            {authState.signedIn ? (
              <div
                className="nav-group"
                data-dropdown
                data-section="account"
                {...groupProps("account")}
                data-open={openGroup === "account" ? "true" : "false"}
              >
                <button
                  className="nav-link nav-trigger"
                  type="button"
                  data-dropdown-btn
                  aria-expanded={openGroup === "account"}
                  aria-controls="nav-menu-account"
                  {...triggerProps("account")}
                >
                  <ShellIcon name="account" />
                  {t("Account")}
                  <ShellIcon name="chevron" />
                </button>
                <div
                  className="nav-menu"
                  id="nav-menu-account"
                  hidden={openGroup !== "account"}
                  data-dropdown-menu
                >
                  {accountWorkflowLinks.filter((item) => !navItemHidden(item, authState)).map((item) => (
                    item.auth === "spinner-viewer" ? (
                      <SpinnerViewerNavLink
                        className="nav-item"
                        item={item}
                        activeKey={activeKey}
                        key={item.nav}
                        onNavigate={dismiss}
                        hidden={navItemHidden(item, authState)}
                        launchSpinnerViewer={launchSpinnerViewer}
                      />
                    ) : (
                      <SiteNavLink
                        className="nav-item"
                        item={item}
                        activeKey={activeKey}
                        key={item.nav}
                        onClick={dismiss}
                        hidden={navItemHidden(item, authState)}
                      />
                    )
                  ))}
                </div>
              </div>
            ) : (
              publicUtilityLinks.filter((item) => item.auth === "signed-out").map((item) => (
                <SiteNavLink
                  className="nav-link nav-auth-link"
                  item={item}
                  activeKey={activeKey}
                  key={item.nav}
                />
              ))
            )}
          </div>
          <LanguageControl path={pathname} />
        </nav>

        <div className="utils">
          <a
            className="cta"
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Join Mōchirīī"
          >
            Join Mōchirīī <ShellIcon name="arrow" />
          </a>

          <button
            className="burger"
            type="button"
            id="menu-btn"
            ref={menuButtonRef}
            aria-label={t(mobileOpen ? "Close menu" : "Open menu")}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            onClick={() => {
              if (mobileOpen) {
                closeMobile({ returnFocus: true });
              } else {
                dismiss();
                setMobileOpen(true);
              }
            }}
          >
            <ShellIcon name="menu" />
          </button>
        </div>
      </div>

      <div
        className="mobile-shell"
        id="mobile-menu"
        ref={mobileShellRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        hidden={!mobileOpen}
        data-open={mobileOpen ? "true" : "false"}
        onKeyDown={trapMobileTab}
      >
        <div
          className="mobile-scrim"
          data-close
          aria-hidden="true"
          onClick={() => closeMobile({ returnFocus: true })}
        />
        <div className="mobile-sheet" role="document">
          <div className="mobile-top">
            <Link
              className="brand brand--mobile"
              href="/"
              prefetch={false}
              onClick={() => closeMobile()}
            >
              <span className="brand-mark" aria-hidden="true">
                <Image
                  className="brand-emblem"
                  src="/assets/img/brand/emblem.webp"
                  alt=""
                  width={44}
                  height={44}
                  sizes="44px"
                />
              </span>
              <span className="brand-text">
                <span className="brand-name">Mōchirīī</span>
                <span className="brand-sub">Asia Pacific Guild</span>
              </span>
            </Link>

            <button
              className="icon-btn"
              type="button"
              data-close
              aria-label={t("Close menu")}
              ref={closeButtonRef}
              onClick={() => closeMobile({ returnFocus: true })}
            >
              <ShellIcon name="close" />
            </button>
          </div>

          <LanguageControl mobile />
          <nav className="mobile-nav" aria-label="Primary mobile">
            {guildNavGroups.map((group) => (
              <div className="mobile-group" data-section={group.id} key={group.id}>
                <div className="mobile-group-title">{t(group.label)}</div>
                {group.items.filter((item) => !navItemHidden(item, authState)).map((item) => (
                  <SiteNavLink
                    className="mobile-link"
                    item={item}
                    activeKey={activeKey}
                    key={item.nav}
                    onClick={() => closeMobile()}
                  />
                ))}
              </div>
            ))}

            <div className="mobile-group">
              <div className="mobile-group-title"><Phrase id="Official Social Profiles" /></div>
              <OfficialGuildProfiles
                placement="mobile"
                onNavigate={() => closeMobile()}
              />
            </div>

            <div className="mobile-group">
              <div className="mobile-group-title"><Phrase id="Visit" /></div>
              {publicUtilityLinks.map((item) => (
                <SiteNavLink
                  className="mobile-link"
                  item={item}
                  activeKey={activeKey}
                  key={item.nav}
                  onClick={() => closeMobile()}
                  hidden={navItemHidden(item, authState)}
                />
              ))}
            </div>

            {authState.signedIn ? (
              <div className="mobile-group">
                <div className="mobile-group-title"><Phrase id="Account" /></div>
                {accountWorkflowLinks.filter((item) => !navItemHidden(item, authState)).map((item) => (
                  item.auth === "spinner-viewer" ? (
                    <SpinnerViewerNavLink
                      className="mobile-link"
                      item={item}
                      activeKey={activeKey}
                      key={item.nav}
                      onNavigate={() => closeMobile()}
                      hidden={navItemHidden(item, authState)}
                      launchSpinnerViewer={launchSpinnerViewer}
                    />
                  ) : (
                    <SiteNavLink
                      className="mobile-link"
                      item={item}
                      activeKey={activeKey}
                      key={item.nav}
                      onClick={() => closeMobile()}
                      hidden={navItemHidden(item, authState)}
                    />
                  )
                ))}
              </div>
            ) : null}
          </nav>
        </div>
      </div>
    </header>
  );
}
