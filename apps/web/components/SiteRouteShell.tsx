"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SiteFooter } from "@/components/SiteFooter";
import { HomeDocumentBoundary } from "@/components/HomeDocumentBoundary";
import { GuildTrail } from "@/components/discovery/GuildTrail";
import { SiteHeader } from "@/components/SiteHeader";
import { useHeaderAuthState } from "@/components/site-header/use-header-auth-state";

function isIsolatedSpinnerPath(pathname: string) {
  return pathname === "/spinner" || pathname.startsWith("/spinner/");
}

type ShellProps = { children: ReactNode; reviewCakes: boolean; year: number };

export function SiteRouteShell({ children, reviewCakes, year }: ShellProps) {
  const pathname = usePathname();
  return (
    <HomeDocumentBoundary pathname={pathname}>
      {isIsolatedSpinnerPath(pathname)
        ? children
        : <OrdinarySiteShell reviewCakes={reviewCakes} year={year}>{children}</OrdinarySiteShell>}
    </HomeDocumentBoundary>
  );
}

function OrdinarySiteShell({ children, reviewCakes, year }: ShellProps) {
  const auth = useHeaderAuthState();
  const pathname = usePathname();

  return (
    <>
      <SiteHeader {...auth} reviewCakes={reviewCakes} />
      <div className="bg-photo" aria-hidden="true">
        <Image
          src="/assets/bg/wuxia-bg.webp"
          alt=""
          className="bg-photo__image"
          fill
          sizes="100vw"
          loading="eager"
          fetchPriority="low"
        />
      </div>
      <GuildTrail key={pathname} pathname={pathname} />
      {children}
      <SiteFooter authState={auth.authState} launchSpinnerViewer={auth.launchSpinnerViewer} reviewCakes={reviewCakes} year={year} />
      {process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW !== "1" && pathname && pathname !== "/shop" && (
        <>
          <Analytics />
          <SpeedInsights />
        </>
      )}
    </>
  );
}
