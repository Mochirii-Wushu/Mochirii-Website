"use client";

import { useEffect, useRef, useState } from "react";
import { cancelResponseBody, readBoundedResponseText } from "@/lib/bounded-response";
import {
  canActivateLiveStatus,
  isApprovedTwitchChannel,
  isOrderedLiveStatus,
  meetsTwitchPlayerMinimum,
  parseLiveStatus,
  twitchPlayerUrl,
  unknownLiveStatus,
  type LiveStatus,
} from "@/lib/twitch-live/status";

const POLL_MS = 30_000;
const ERROR_BACKOFF_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_024;

export function HomeTwitchLive({ channelUrl, parentHosts }: { channelUrl: string; parentHosts: string[] }) {
  const [status, setStatus] = useState<LiveStatus>(unknownLiveStatus);
  const [activatedKey, setActivatedKey] = useState<string | null>(null);
  const [hostname, setHostname] = useState("");
  const [area, setArea] = useState({ width: 0, height: 0 });
  const playerArea = useRef<HTMLDivElement>(null);
  const latestObservation = useRef<LiveStatus | null>(null);
  const observationFence = useRef<LiveStatus | null>(null);
  const channelApproved = isApprovedTwitchChannel(channelUrl);
  const live = channelApproved && status.state === "live";

  useEffect(() => {
    if (!channelApproved) return undefined;
    let stopped = false;
    let generation = 0;
    let pollTimer: number | undefined;
    let activeController: AbortController | null = null;

    const clearPollTimer = () => window.clearTimeout(pollTimer);
    const visible = () => document.visibilityState === "visible";
    const hide = () => {
      latestObservation.current = null;
      setStatus(unknownLiveStatus());
      setActivatedKey(null);
      setArea({ width: 0, height: 0 });
    };

    const poll = async () => {
      if (stopped || !visible() || activeController) return;
      const requestGeneration = generation;
      const controller = new AbortController();
      activeController = controller;
      const deadline = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let nextDelay = ERROR_BACKOFF_MS;

      try {
        const response = await fetch("/api/twitch/live", {
          method: "GET",
          credentials: "omit",
          cache: "default",
          redirect: "error",
          headers: { accept: "application/json" },
          signal: controller.signal,
        });
        if (
          response.status !== 200 || response.redirected ||
          response.url !== `${window.location.origin}/api/twitch/live` ||
          response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json"
        ) {
          await cancelResponseBody(response);
          throw new Error("status-unavailable");
        }
        const text = await readBoundedResponseText(response, MAX_RESPONSE_BYTES);
        const nextStatus = text === null ? null : parseLiveStatus(JSON.parse(text));
        if (!nextStatus || controller.signal.aborted) throw new Error("status-unavailable");
        if (stopped || requestGeneration !== generation || !visible()) return;
        if (!isOrderedLiveStatus(nextStatus, observationFence.current)) throw new Error("status-unavailable");
        const previousKey = latestObservation.current?.broadcastKey;
        latestObservation.current = nextStatus.state === "unknown" ? null : nextStatus;
        if (nextStatus.state !== "unknown") observationFence.current = nextStatus;
        if (nextStatus.state !== "live" || previousKey !== nextStatus.broadcastKey) setActivatedKey(null);
        setHostname(window.location.hostname);
        setStatus(nextStatus);
        if (nextStatus.state !== "live") {
          setArea({ width: 0, height: 0 });
        }
        if (nextStatus.state !== "unknown") nextDelay = POLL_MS;
      } catch {
        if (!stopped && requestGeneration === generation && visible()) hide();
      } finally {
        window.clearTimeout(deadline);
        activeController = null;
        if (!stopped && visible()) {
          pollTimer = window.setTimeout(poll, requestGeneration === generation ? nextDelay : 0);
        }
      }
    };

    const visibilityChanged = () => {
      generation += 1;
      clearPollTimer();
      hide();
      activeController?.abort();
      if (visible()) void poll();
    };

    document.addEventListener("visibilitychange", visibilityChanged);
    void poll();
    return () => {
      stopped = true;
      latestObservation.current = null;
      generation += 1;
      clearPollTimer();
      activeController?.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [channelApproved]);

  useEffect(() => {
    if (!live || !status.expiresAt) return undefined;
    // This deadline is independent of the next request, including a stalled body.
    const expiry = window.setTimeout(() => {
      if (latestObservation.current?.expiresAt !== status.expiresAt) return;
      latestObservation.current = null;
      setStatus(unknownLiveStatus());
      setActivatedKey(null);
      setArea({ width: 0, height: 0 });
    }, Math.max(0, Date.parse(status.expiresAt) - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [live, status.expiresAt]);

  useEffect(() => {
    const element = playerArea.current;
    if (!live || !element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setArea((previous) => previous.width === width && previous.height === height ? previous : { width, height });
      if (width < 400) setActivatedKey(null);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    const initialMeasure = window.setTimeout(measure, 0);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(initialMeasure);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [live, activatedKey]);

  if (!live) return null;
  const playerUrl = twitchPlayerUrl(channelUrl, parentHosts, hostname);
  const canActivate = playerUrl !== null && area.width >= 400;
  const playerActive = activatedKey !== null && activatedKey === status.broadcastKey && canActivate;
  const showPlayer = playerActive && meetsTwitchPlayerMinimum(area.width, area.height);

  return (
    <section className="glass-card glass-card--primary glass-pad home-twitch" aria-labelledby="homeTwitchTitle">
      <div className="home-twitch__header">
        <div className="home-twitch__identity">
          <span className="home-twitch__live"><span aria-hidden="true" />Live</span>
          <h2 id="homeTwitchTitle" className="section-title">Mōchirīī is live</h2>
        </div>
        <div className="home-twitch__actions">
          {canActivate && (
            <button
              className="hero-cta hero-cta--primary"
              type="button"
              aria-expanded={playerActive}
              aria-controls="homeTwitchPlayer"
              onClick={() => {
                const key = status.broadcastKey;
                if (!canActivateLiveStatus(latestObservation.current, key, document.visibilityState === "visible") ||
                  (playerArea.current?.getBoundingClientRect().width ?? 0) < 400) {
                  setActivatedKey(null);
                  return;
                }
                setActivatedKey((previous) => previous === key ? null : key);
              }}
            >
              {playerActive ? "Close player" : "Watch here"}
            </button>
          )}
          <a className="hero-cta" href={channelUrl} target="_blank" rel="noopener noreferrer">Watch on Twitch</a>
        </div>
      </div>
      <div
        id="homeTwitchPlayer"
        ref={playerArea}
        className={`home-twitch__player-area${playerActive ? " home-twitch__player-area--active" : ""}`}
      >
        {showPlayer && (
          <iframe
            title="Mōchirīī Twitch live stream"
            src={playerUrl}
            allow="autoplay; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
      </div>
    </section>
  );
}

export default HomeTwitchLive;
