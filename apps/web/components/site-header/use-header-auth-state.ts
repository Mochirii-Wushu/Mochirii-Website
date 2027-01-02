"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  canDeferGuestAuth,
  createDedupedLoader,
  scheduleDeferredTask,
} from "./deferred-task";
import type { HeaderAuthState } from "./header-navigation";

const signedOutState: HeaderAuthState = {
  signedIn: false,
  activeMember: false,
  moderator: false,
  spinnerViewer: false,
};

type HeaderAuthRuntime = typeof import("./header-auth-runtime");

const loadHeaderAuthRuntime = createDedupedLoader<HeaderAuthRuntime>(
  () => import("./header-auth-runtime"),
);

export function useHeaderAuthState() {
  const pathname = usePathname();
  const [authState, setAuthState] = useState<HeaderAuthState>(signedOutState);
  const authStateRef = useRef<HeaderAuthState>(signedOutState);
  const mountedRef = useRef(false);
  const lifecycleRef = useRef(0);
  const runtimeRef = useRef<HeaderAuthRuntime | null>(null);
  const subscriptionRef = useRef<(() => void) | null>(null);
  const startRef = useRef<Promise<void> | null>(null);
  const startAttemptRef = useRef<symbol | null>(null);
  const refreshSequenceRef = useRef(0);

  const publishAuthState = useCallback((nextState: HeaderAuthState) => {
    authStateRef.current = nextState;
    setAuthState(nextState);
  }, []);

  const failClosed = useCallback(() => {
    refreshSequenceRef.current += 1;
    publishAuthState(signedOutState);
  }, [publishAuthState]);

  const refreshAuthState = useCallback(async (runtime: HeaderAuthRuntime) => {
    const sequence = refreshSequenceRef.current + 1;
    refreshSequenceRef.current = sequence;

    try {
      const nextState = await runtime.readHeaderAuthState();
      if (!mountedRef.current || refreshSequenceRef.current !== sequence) return;
      publishAuthState(nextState);
    } catch {
      if (!mountedRef.current || refreshSequenceRef.current !== sequence) return;
      failClosed();
    }
  }, [failClosed, publishAuthState]);

  const ensureAuthLoaded = useCallback(() => {
    if (startRef.current) return startRef.current;
    const lifecycle = lifecycleRef.current;
    const attempt = Symbol("header-auth-load");
    startAttemptRef.current = attempt;

    const start = (async () => {
      try {
        const runtime = await loadHeaderAuthRuntime();
        if (!mountedRef.current || lifecycleRef.current !== lifecycle) return;
        runtimeRef.current = runtime;

        subscriptionRef.current = runtime.subscribeToHeaderAuthState(() => {
          if (!mountedRef.current || lifecycleRef.current !== lifecycle) return;
          failClosed();
          // Start network work outside the auth client's session callback.
          queueMicrotask(() => {
            if (mountedRef.current && lifecycleRef.current === lifecycle) void refreshAuthState(runtime);
          });
        });
      } catch {
        if (mountedRef.current && lifecycleRef.current === lifecycle) failClosed();
        if (startAttemptRef.current === attempt) startRef.current = null;
      }
    })();

    startRef.current = start;
    return start;
  }, [failClosed, refreshAuthState]);

  useEffect(() => {
    const lifecycle = lifecycleRef.current + 1;
    lifecycleRef.current = lifecycle;
    mountedRef.current = true;
    const coldGuest = () => canDeferGuestAuth(
      process.env.NEXT_PUBLIC_SUPABASE_URL, window.location, key => window.localStorage.getItem(key),
    );
    const wake = () => {
      if (!runtimeRef.current && !coldGuest()) void ensureAuthLoaded();
    };
    // A returning member should see account tasks as soon as verification completes.
    // Only a known guest can wait until interaction or a session change.
    const cancelDeferredLoad = coldGuest() ? scheduleDeferredTask(
      window,
      wake,
      1500,
    ) : undefined;
    if (!cancelDeferredLoad) void ensureAuthLoaded();

    const recheck = () => {
      if (document.hidden) return;
      if (!runtimeRef.current) return wake();
      failClosed();
      void refreshAuthState(runtimeRef.current);
    };
    window.addEventListener("storage", wake);
    window.addEventListener("focus", recheck);
    return () => {
      window.removeEventListener("storage", wake);
      window.removeEventListener("focus", recheck);
      mountedRef.current = false;
      lifecycleRef.current += 1;
      refreshSequenceRef.current += 1;
      cancelDeferredLoad?.();
      subscriptionRef.current?.();
      subscriptionRef.current = null;
      runtimeRef.current = null;
      startRef.current = null;
      startAttemptRef.current = null;
    };
  }, [ensureAuthLoaded, failClosed, refreshAuthState]);

  // Client-side navigation can reach sign-in without remounting the shell.
  useEffect(() => {
    if (pathname !== "/" && pathname !== "/perks/rewards") void ensureAuthLoaded();
  }, [pathname, ensureAuthLoaded]);

  const launchSpinnerViewer = useCallback(async () => {
    await ensureAuthLoaded();
    if (!mountedRef.current || !authStateRef.current.spinnerViewer) return false;

    try {
      const runtime = runtimeRef.current;
      if (!runtime) return false;
      const sequence = refreshSequenceRef.current;
      const opened = await runtime.openHeaderSpinnerViewer();
      return opened && mountedRef.current && sequence === refreshSequenceRef.current && authStateRef.current.spinnerViewer;
    } catch {
      return false;
    }
  }, [ensureAuthLoaded]);

  return { authState, ensureAuthLoaded, launchSpinnerViewer };
}
