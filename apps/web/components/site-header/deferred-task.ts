export type DeferredTaskHost = {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
  setTimeout: (callback: () => void, delay: number) => number;
  clearTimeout: (handle: number) => void;
};

export function createDedupedLoader<T>(load: () => Promise<T>) {
  let activeLoad: Promise<T> | null = null;

  return () => {
    if (activeLoad) return activeLoad;

    activeLoad = Promise.resolve()
      .then(load)
      .catch((error) => {
        activeLoad = null;
        throw error;
      });

    return activeLoad;
  };
}

export function scheduleDeferredTask(
  host: DeferredTaskHost,
  task: () => void,
  timeout: number,
) {
  if (typeof host.requestIdleCallback === "function") {
    const handle = host.requestIdleCallback(task, { timeout });
    return () => host.cancelIdleCallback?.(handle);
  }

  const handle = host.setTimeout(task, timeout);
  return () => host.clearTimeout(handle);
}

// A hint for scheduling only. A session is never accepted from storage here.
export function canDeferGuestAuth(
  url: string | undefined,
  location: Pick<Location, "pathname" | "search" | "hash">,
  read: (key: string) => string | null,
) {
  if (!url || location.search || location.hash ||
    (location.pathname !== "/" && location.pathname !== "/perks/rewards" && location.pathname !== "/shop")) return false;
  try {
    const project = new URL(url).hostname.split(".")[0];
    return Boolean(project) && read(`sb-${project}-auth-token`) === null;
  } catch {
    return false;
  }
}
