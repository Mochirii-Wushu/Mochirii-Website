"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { useHeaderAuthState } from "@/components/site-header/use-header-auth-state";

function isIsolatedSpinnerPath(pathname: string) {
  return pathname === "/spinner" || pathname.startsWith("/spinner/");
}

export function SiteRouteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isIsolatedSpinnerPath(pathname)) return children;

  return <OrdinarySiteShell>{children}</OrdinarySiteShell>;
}

function OrdinarySiteShell({ children }: { children: ReactNode }) {
  const auth = useHeaderAuthState();

  return (
    <>
      <SiteHeader {...auth} />
      {children}
      <SiteFooter authState={auth.authState} launchSpinnerViewer={auth.launchSpinnerViewer} />
      <Analytics />
      <SpeedInsights />
    </>
  );
}
