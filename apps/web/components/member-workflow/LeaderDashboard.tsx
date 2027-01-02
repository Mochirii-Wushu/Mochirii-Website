"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  beginAuthLoadGeneration,
  invalidateAuthLoadGeneration,
  isCurrentAuthLoadGeneration,
} from "@/lib/auth-load-generation";
import { measureAuthenticatedRouteTask } from "@/lib/observability/authenticated-route-timing";
import { prepareGalleryDisplay } from "@/lib/supabase/gallery-submissions";
import {
  clearPrivateSpinnerSession,
  openPrivateSpinnerSession,
  requireAuth,
  onAuthStateChange,
} from "@/lib/supabase/auth";
import {
  checkInstagramApiStatus,
  checkLeaderGalleryModerationAccess,
  deleteRejectedGallerySubmission,
  deferSocialReview,
  listGalleryReviewQueue,
  listInstagramPublishQueue,
  moderateGallerySubmission,
  reviewMemberVerification,
} from "@/lib/supabase/moderation";
import {
  text,
  type GalleryReviewQueue,
  type GalleryReviewSubmission,
  type InstagramApiStatus,
  type InstagramPublishQueue,
  type MemberAccessVerification,
  type ModerationStatus,
} from "@/lib/supabase/types";
import {
  LeaderTasks,
  InstagramApiStatusCard,
  InstagramJobCard,
  MemberVerificationResult,
  QueueSummary,
  SubmissionCard,
  instagramStatusConfig,
  instagramStatuses,
  memberVerificationMethods,
  normalizeStatus,
  statusConfig,
  statuses,
  QueueTools,
  selectPageItems,
  initialPageFilter,
} from "./LeaderDashboardParts";
import { WorkflowEmptyState, WorkflowNotice } from "./WorkflowState";
import "./leader-dashboard-review.css";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type GalleryThumbnailState = "all" | "missing" | "ready";

export function LeaderDashboard({ cakes = false }: { cakes?: boolean } = {}) {
  const [busy, setBusy] = useState(true);
  const [panel, setPanel] = useState<"signed-out" | "denied" | "review">("signed-out");
  const [activeStatus, setActiveStatus] = useState<ModerationStatus>("pending");
  const [queuePage, setQueuePage] = useState(1);
  const [queueThumbnailState, setQueueThumbnailState] = useState<GalleryThumbnailState>("all");
  const [queue, setQueue] = useState<GalleryReviewQueue | null>(null);
  const [reviewStatus, setReviewStatus] = useState("Loading pending submissions.");
  const [reviewError, setReviewError] = useState("");
  const [accessDeniedMessage, setAccessDeniedMessage] = useState("Gallery moderation requires Discord membership, completed onboarding, and the Moderator role.");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [cleanupConfirmations, setCleanupConfirmations] = useState<Record<string, boolean | undefined>>({});
  const [cleanupBusyId, setCleanupBusyId] = useState("");
  const [instagramActiveStatus, setInstagramActiveStatus] = useState("queued");
  const [instagramQueue, setInstagramQueue] = useState<InstagramPublishQueue | null>(null);
  const [instagramApiStatus, setInstagramApiStatus] = useState<InstagramApiStatus | null>(null);
  const [instagramBusy, setInstagramBusy] = useState(false);
  const [instagramApiBusy, setInstagramApiBusy] = useState(false);
  const [instagramStatus, setInstagramStatus] = useState("Instagram queue has not loaded yet.");
  const [instagramError, setInstagramError] = useState("");
  const [instagramCaptions, setInstagramCaptions] = useState<Record<string, string>>({});
  const [instagramAltTexts, setInstagramAltTexts] = useState<Record<string, string>>({});
  const [galleryFilter, setGalleryFilter] = useState(initialPageFilter);
  const [socialFilter, setSocialFilter] = useState(initialPageFilter);
  const galleryRequest = useRef(0);
  const socialRequest = useRef(0);
  const pendingActions = useRef(new Set<string>());
  const [memberVerificationUserId, setMemberVerificationUserId] = useState("");
  const [memberVerificationMethod, setMemberVerificationMethod] = useState("manual_review");
  const [memberVerificationReason, setMemberVerificationReason] = useState("");
  const [memberVerificationExpiresAt, setMemberVerificationExpiresAt] = useState("");
  const [memberVerificationBusy, setMemberVerificationBusy] = useState(false);
  const [memberVerificationStatus, setMemberVerificationStatus] = useState("Member verification review is ready.");
  const [memberVerificationError, setMemberVerificationError] = useState("");
  const [memberVerificationLast, setMemberVerificationLast] = useState<{
    userId?: string | null;
    verification?: MemberAccessVerification | null;
  } | null>(null);
  const [spinnerLaunchBusy, setSpinnerLaunchBusy] = useState(false);
  const [spinnerLaunchMessage, setSpinnerLaunchMessage] = useState("");
  const leaderLoadGenerationRef = useRef(0);

  const clearModeratorState = useCallback(() => {
    pendingActions.current = new Set();
    setActiveStatus("pending");
    setQueuePage(1);
    setQueueThumbnailState("all");
    setInstagramActiveStatus("queued");
    setQueue(null);
    setReviewStatus("");
    setReviewError("");
    setAccessDeniedMessage("Gallery moderation requires Discord membership, completed onboarding, and the Moderator role.");
    setReasons({});
    setCleanupConfirmations({});
    setCleanupBusyId("");
    setInstagramQueue(null);
    setInstagramApiStatus(null);
    setInstagramBusy(false);
    setInstagramApiBusy(false);
    setInstagramStatus("Instagram queue has not loaded yet.");
    setInstagramError("");
    setInstagramCaptions({});
    setInstagramAltTexts({});
    setGalleryFilter(initialPageFilter);
    setSocialFilter(initialPageFilter);
    setMemberVerificationMethod("manual_review");
    setMemberVerificationUserId("");
    setMemberVerificationReason("");
    setMemberVerificationExpiresAt("");
    setMemberVerificationBusy(false);
    setMemberVerificationStatus("Member verification review is ready.");
    setMemberVerificationError("");
    setMemberVerificationLast(null);
    setSpinnerLaunchBusy(false);
    setSpinnerLaunchMessage("");
  }, []);

  // A lost role on either queue must also remove the other queue and any drafts.
  const accessExpired = useCallback((status: number) => {
    if (status !== 401 && status !== 403) return false;
    invalidateAuthLoadGeneration(leaderLoadGenerationRef);
    clearModeratorState();
    void clearPrivateSpinnerSession();
    setPanel(status === 401 ? "signed-out" : "denied");
    setBusy(false);
    return true;
  }, [clearModeratorState]);

  async function runAction(scope: "gallery" | "verification", action: () => Promise<void>) {
    const pending = pendingActions.current;
    if (pending.has(scope)) return;
    pending.add(scope);
    try {
      await action();
    } finally {
      pending.delete(scope);
    }
  }

  const loadQueue = useCallback(async ({
    status = "pending",
    page = 1,
    thumbnailState = "all",
    successMessage = "",
    loadGeneration,
  }: {
    status?: ModerationStatus;
    page?: number;
    thumbnailState?: GalleryThumbnailState;
    successMessage?: string;
    loadGeneration?: number;
  } = {}) => {
    const requestGeneration = loadGeneration ?? leaderLoadGenerationRef.current;
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration)) return;
    const nextStatus = normalizeStatus(status);
    const request = ++galleryRequest.current;
    const nextPage = Math.max(1, Math.trunc(page));
    const nextThumbnailState = nextStatus === "approved" ? thumbnailState : "all";
    const config = statusConfig(nextStatus);
    setActiveStatus(nextStatus);
    setQueuePage(nextPage);
    setQueueThumbnailState(nextThumbnailState);
    setQueue(null);
    setCleanupConfirmations({});
    setBusy(true);
    setReviewError("");
    setReviewStatus(`Loading ${config.label.toLowerCase()} submissions.`);

    const result = await listGalleryReviewQueue({
      status: nextStatus,
      page: nextPage,
      pageSize: 25,
      thumbnailState: nextThumbnailState,
    });
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration) || accessExpired(result.status) || request !== galleryRequest.current) return;
    if (!result.ok) {
      setQueue(null);
      setReviewError(result.message || "Gallery moderation submissions could not be loaded.");
      setReviewStatus("");
      setBusy(false);
      return;
    }

    const data = result.data || { submissions: [] };
    setQueue(data);
    setReviewStatus(
      successMessage ||
        (data.submissions?.length
          ? `${data.submissions.length} ${config.label.toLowerCase()} submission${data.submissions.length === 1 ? "" : "s"} loaded.`
          : config.empty),
    );
    setBusy(false);
  }, [accessExpired]);

  const loadInstagramQueue = useCallback(async ({
    status = "queued",
    page = 1,
    loadGeneration,
  }: {
    status?: string;
    page?: number;
    loadGeneration?: number;
  } = {}) => {
    const requestGeneration = loadGeneration ?? leaderLoadGenerationRef.current;
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration)) return;
    const nextStatus = instagramStatusConfig(status).id;
    const config = instagramStatusConfig(nextStatus);
    const request = ++socialRequest.current;
    setInstagramQueue(null);
    setInstagramActiveStatus(nextStatus);
    setInstagramBusy(true);
    setInstagramError("");
    setInstagramStatus(`Loading ${config.label.toLowerCase()} Instagram jobs.`);

    const result = await listInstagramPublishQueue({ status: nextStatus, page });
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration) || accessExpired(result.status) || request !== socialRequest.current) return;
    if (!result.ok) {
      setInstagramQueue(null);
      setInstagramError(result.message || "Instagram publishing queue could not be loaded.");
      setInstagramStatus("");
      setInstagramBusy(false);
      return;
    }

    const data = result.data || { jobs: [] };
    setInstagramQueue(data);
    setInstagramStatus(data.jobs?.length ? `${data.jobs.length} Instagram records loaded.` : config.empty);
    setInstagramBusy(false);
  }, [accessExpired]);

  const loadInstagramApiStatus = useCallback(async () => {
    if (window.location.origin !== "https://mochirii.com") return;
    const requestGeneration = leaderLoadGenerationRef.current;
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration)) return;
    setInstagramApiBusy(true);
    const result = await checkInstagramApiStatus();
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, requestGeneration)) return;
    if (accessExpired(result.status)) return;
    if (!result.ok) {
      setInstagramApiStatus(null);
      setInstagramError(result.message || "Meta API status could not be checked.");
      setInstagramApiBusy(false);
      return;
    }

    const data = result.data || null;
    setInstagramApiStatus(data);
    setInstagramError("");
    setInstagramStatus("Account check completed. Publishing remains on hold.");
    setInstagramApiBusy(false);
  }, [accessExpired]);

  const checkAccess = useCallback(async () => {
    const loadGeneration = beginAuthLoadGeneration(leaderLoadGenerationRef);
    clearModeratorState();
    setPanel("signed-out");
    setBusy(true);
    setReviewError("");
    setReviewStatus("Checking moderator access.");
    const auth = await requireAuth();
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
    if (!auth.ok) {
      void clearPrivateSpinnerSession();
      setPanel("signed-out");
      setBusy(false);
      return;
    }

    const access = await checkLeaderGalleryModerationAccess();
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
    if (!access.ok || access.data?.hasAccess !== true || !auth.data?.user?.id || access.data.moderatorId !== auth.data.user.id) {
      void clearPrivateSpinnerSession();
      setAccessDeniedMessage(access.message || "Gallery moderation requires Discord membership, completed onboarding, and the Moderator role.");
      setPanel("denied");
      setBusy(false);
      return;
    }

    setPanel("review");
    setBusy(false);

    // Load internal records independently. External diagnostics require an explicit request.
    void Promise.allSettled([
      loadQueue({ status: "pending", page: 1, thumbnailState: "all", loadGeneration }),
      loadInstagramQueue({ status: "queued", loadGeneration }),
    ]);
  }, [clearModeratorState, loadInstagramQueue, loadQueue]);

  useEffect(() => {
    const subscription = onAuthStateChange(() => {
      void measureAuthenticatedRouteTask("leader-dashboard", checkAccess);
    });
    if (!subscription.ok) {
      const generation = leaderLoadGenerationRef.current;
      queueMicrotask(() => {
        if (isCurrentAuthLoadGeneration(leaderLoadGenerationRef, generation)) setBusy(false);
      });
    }
    const recheck = () => {
      if (document.visibilityState === "visible") void checkAccess();
    };
    document.addEventListener("visibilitychange", recheck);
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      invalidateAuthLoadGeneration(leaderLoadGenerationRef);
      subscription.data?.subscription?.unsubscribe();
    };
  }, [checkAccess]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("spinner") !== "expired") return;
    url.searchParams.delete("spinner");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    void Promise.resolve().then(() => {
      setSpinnerLaunchMessage("The private draw session ended. Open it again when you are ready.");
    });
  }, []);

  async function openSpinner() {
    if (spinnerLaunchBusy) return;
    const loadGeneration = leaderLoadGenerationRef.current;
    setSpinnerLaunchBusy(true);
    setSpinnerLaunchMessage("Opening the private draw stage.");

    try {
      const result = await openPrivateSpinnerSession("controller");
      if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) {
        void clearPrivateSpinnerSession();
        return;
      }
      if (!result.ok || result.mode !== "controller") throw new Error("Access unavailable.");
      window.location.assign("/spinner");
    } catch {
      if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) {
        void clearPrivateSpinnerSession();
        return;
      }
      setSpinnerLaunchMessage("Private draw access could not be opened. Refresh your session and try again.");
      setSpinnerLaunchBusy(false);
    }
  }

  async function defer(item: GalleryReviewSubmission, platform: "facebook" | "tiktok", reason: string) {
    if (!item.id || !reason.trim() || busy || !diagnosticsAvailable || item.status !== "approved") return;
    const loadGeneration = leaderLoadGenerationRef.current;
    setBusy(true);
    setReviewStatus("Deferring review.");
    setReviewError("");
    const result = await deferSocialReview(item.id, platform, reason);
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration) || accessExpired(result.status)) return;
    if (!result.ok) {
      setReviewError(result.message || "Review changed. Refresh before continuing.");
      setReviewStatus("");
      setBusy(false);
      return;
    }
    await loadQueue({ status: activeStatus, page: queuePage, thumbnailState: queueThumbnailState, successMessage: "Sharing deferred.", loadGeneration });
  }

  async function prepareDisplay(item: GalleryReviewSubmission) {
    if (busy || activeStatus !== "pending" || !item.id || !item.canPrepare) return;
    const loadGeneration = leaderLoadGenerationRef.current;
    setBusy(true);
    setReviewError("");
    setReviewStatus("Preparing the display image.");
    const result = await prepareGalleryDisplay(item.id);
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration) || accessExpired(result.status)) return;
    if (!result.ok) {
      setReviewStatus("");
      setReviewError("This image is still private. Refresh the queue before trying again.");
      setBusy(false);
      return;
    }
    await loadQueue({ status: activeStatus, page: queuePage, thumbnailState: queueThumbnailState, loadGeneration,
      successMessage: "Image prepared. Review it before approval." });
  }

  async function moderate(item: GalleryReviewSubmission, action: "approved" | "rejected" | "thumbnail") {
    if (busy || activeStatus !== (action === "thumbnail" ? "approved" : "pending") || item.status !== activeStatus) return;
    const loadGeneration = leaderLoadGenerationRef.current;
    const previousSocialRequest = socialRequest.current;
    if (action === "approved" && item.mediaReady === false) {
      setReviewError("Wait for the display image before approving this submission.");
      return;
    }
    const submissionId = text(item.id);
    const reason = text(reasons[submissionId]);

    if (action === "rejected" && reason.length < 2) {
      setReviewError("Add a decline reason before rejecting this submission.");
      return;
    }

    setBusy(true);
    setReviewError("");
    setReviewStatus(
      action === "rejected"
        ? "Declining submission."
        : action === "thumbnail"
          ? "Preparing the gallery thumbnail."
          : "Preparing the gallery thumbnail before approval.",
    );

    let thumbnail = null;
    if (action !== "rejected" && !item.preparedPair) {
      const previewUrl = text(item.signedPreviewUrl);
      if (!previewUrl) {
        setReviewError("The image preview must be available before preparing its gallery thumbnail.");
        setReviewStatus("");
        setBusy(false);
        return;
      }

      try {
        const { createGalleryThumbnail } = await import("@/lib/gallery-thumbnail");
        if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
        thumbnail = await createGalleryThumbnail(previewUrl);
        if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
      } catch (error) {
        if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
        setReviewError(error instanceof Error ? error.message : "The gallery thumbnail could not be prepared.");
        setReviewStatus("");
        setBusy(false);
        return;
      }
    }

    const result = await moderateGallerySubmission(submissionId, action, reason, thumbnail);
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration) || accessExpired(result.status)) return;
    if (!result.ok) {
      setReviewError(result.message || "The submission could not be moderated.");
      setReviewStatus("");
      setBusy(false);
      return;
    }

    await loadQueue({
      loadGeneration,
      status: activeStatus,
      page: queuePage,
      thumbnailState: queueThumbnailState,
      successMessage: result.message || "Submission moderated.",
    });
    if (action === "approved" && previousSocialRequest === socialRequest.current) {
      void loadInstagramQueue({ status: instagramActiveStatus, loadGeneration });
    }
  }

  function armRejectedCleanup(item: GalleryReviewSubmission) {
    const submissionId = text(item.id);
    if (!submissionId) {
      setReviewError("Choose a rejected gallery submission before cleanup.");
      return;
    }

    setReviewError("");
    setReviewStatus("Ready to permanently clean up this rejected submission. Confirm only with the owner’s approval.");
    setCleanupConfirmations((current) => ({ ...current, [submissionId]: true }));
  }

  function cancelRejectedCleanup(item: GalleryReviewSubmission) {
    const submissionId = text(item.id);
    if (!submissionId) return;
    setCleanupConfirmations((current) => ({ ...current, [submissionId]: undefined }));
    setReviewStatus("Rejected submission cleanup canceled.");
  }

  async function cleanupRejectedSubmission(item: GalleryReviewSubmission) {
    if (busy || activeStatus !== "rejected" || item.status !== "rejected") return;
    const loadGeneration = leaderLoadGenerationRef.current;
    const submissionId = text(item.id);
    if (!submissionId) {
      setReviewError("Choose a rejected gallery submission before cleanup.");
      return;
    }

    if (!cleanupConfirmations[submissionId]) {
      armRejectedCleanup(item);
      return;
    }

    setBusy(true);
    setCleanupBusyId(submissionId);
    setReviewError("");
    setReviewStatus("Deleting rejected submission and its Storage object.");

    const result = await deleteRejectedGallerySubmission(submissionId, true);
    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration) || accessExpired(result.status)) return;
    if (!result.ok) {
      setReviewError(result.message || "Rejected submission cleanup failed.");
      setReviewStatus("");
      setCleanupBusyId("");
      setBusy(false);
      return;
    }

    setCleanupConfirmations((current) => ({ ...current, [submissionId]: undefined }));
    setCleanupBusyId("");
    await loadQueue({
      loadGeneration,
      status: activeStatus,
      page: queuePage,
      thumbnailState: queueThumbnailState,
      successMessage: result.message || "Rejected submission cleaned up.",
    });
  }

  async function reviewVerification(action: "approve" | "reject" | "revoke") {
    if (memberVerificationBusy) return;
    const loadGeneration = leaderLoadGenerationRef.current;
    const userId = memberVerificationUserId.trim();
    const reason = memberVerificationReason.trim();

    if (!UUID_RE.test(userId)) {
      setMemberVerificationError("Enter a valid Member user ID before reviewing member verification.");
      return;
    }

    if ((action === "reject" || action === "revoke") && reason.length < 2) {
      setMemberVerificationError("Add a redacted note before rejecting or revoking member verification.");
      return;
    }

    setMemberVerificationBusy(true);
    setMemberVerificationError("");
    setMemberVerificationStatus(
      action === "approve"
        ? "Approving member verification."
        : action === "reject"
          ? "Rejecting member verification."
          : "Revoking member verification.",
    );

    const result = await reviewMemberVerification({
      userId,
      action,
      method: memberVerificationMethod,
      reason,
      expiresAt: memberVerificationExpiresAt ? memberVerificationExpiresAt + "+08:00" : "",
    });

    if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration) || accessExpired(result.status)) return;
    if (!result.ok) {
      setMemberVerificationError(result.message || "Member verification review could not be saved.");
      setMemberVerificationStatus("");
      setMemberVerificationBusy(false);
      return;
    }

    setMemberVerificationLast(result.data || { userId, verification: null });
    setMemberVerificationStatus(result.message || "Member verification review saved.");
    setMemberVerificationBusy(false);
  }

  async function copyInstagramText(value: string, label: string) {
    const loadGeneration = leaderLoadGenerationRef.current;
    const clean = value.trim();
    if (!clean) {
      setInstagramError(`${label} is empty.`);
      return;
    }

    try {
      await navigator.clipboard.writeText(clean);
      if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
      setInstagramError("");
      setInstagramStatus(`${label} copied.`);
    } catch {
      if (!isCurrentAuthLoadGeneration(leaderLoadGenerationRef, loadGeneration)) return;
      setInstagramError(`${label} could not be copied by this browser.`);
    }
  }

  if (panel === "signed-out") {
    return (
      <section className="glass-card glass-card--primary glass-pad auth-panel" id="signedOutPanel" aria-busy={busy}>
        <p className="kicker">Sign In Required</p>
        <h2 className="section-title">Sign In Required</h2>
        <WorkflowNotice>Moderator access is checked against Discord after website sign-in.</WorkflowNotice>
        <div className="auth-actions">
          <Link className="hero-cta hero-cta--primary" href="/auth">Login</Link>
          <Link className="hero-cta" href="/account">Account</Link>
        </div>
      </section>
    );
  }

  if (panel === "denied") {
    return (
      <section className="glass-card glass-card--primary glass-pad auth-panel" id="accessDeniedPanel" aria-busy={busy}>
        <p className="kicker">Access Denied</p>
        <h2 className="section-title">Moderator Role Required</h2>
        <WorkflowNotice id="accessDeniedMessage" tone="warning">{accessDeniedMessage}</WorkflowNotice>
        <div className="auth-actions">
          <Link className="hero-cta hero-cta--primary" href="/account">Open Account</Link>
        </div>
      </section>
    );
  }

  const submissions = selectPageItems(queue?.submissions, galleryFilter);
  const config = statusConfig(activeStatus);
  const instagramJobs = selectPageItems(instagramQueue?.jobs, socialFilter);
  const socialPage = instagramQueue?.pagination?.page ?? 1;
  const diagnosticsAvailable = typeof window !== "undefined" && window.location.origin === "https://mochirii.com";
  const instagramConfig = instagramStatusConfig(instagramActiveStatus);

  return (
    <>
    <LeaderTasks cakes={cakes} />
    <QueueSummary queue={queue} social={instagramQueue?.summary} />
    <section className="glass-card glass-card--primary glass-pad auth-panel" id="spinnerLaunchPanel" aria-busy={spinnerLaunchBusy}>
      <div className="auth-panel__head">
        <div>
          <p className="kicker">Leader Tool</p>
          <h2 className="section-title">Raffle Spinner</h2>
        </div>
        <span className="status-pill">Moderator only</span>
      </div>
      <p className="lede">Open the private full-screen draw stage for the current gathering.</p>
      <div className="auth-actions">
        <button className="hero-cta hero-cta--primary" type="button" disabled={spinnerLaunchBusy} onClick={openSpinner}>
          {spinnerLaunchBusy ? "Opening…" : "Open Spinner"}
        </button>
      </div>
      <WorkflowNotice hidden={!spinnerLaunchMessage}>{spinnerLaunchMessage}</WorkflowNotice>
    </section>
    <section className="glass-card glass-card--primary glass-pad auth-panel" id="reviewPanel" aria-busy={busy}>
      <div className="auth-panel__head">
        <div>
          <p className="kicker">Moderation Queue</p>
          <h2 className="section-title">Member Submissions</h2>
        </div>
        <button className="hero-cta" type="button" onClick={() => loadQueue({ status: activeStatus, page: queuePage, thumbnailState: queueThumbnailState })} disabled={busy}>Refresh</button>
      </div>

      <div className="queue-tabs" id="queueTabs" role="group" aria-label="Gallery moderation queues">
        {statuses.map((status) => (
          <button
            className="queue-tab"
            type="button"
            data-status={status.id}
            aria-pressed={status.id === activeStatus}
            disabled={busy}
            key={status.id}
            onClick={() => loadQueue({ status: status.id, page: 1, thumbnailState: "all" })}
          >
            {status.label} · {queue?.summary?.[status.id] ?? "—"}
          </button>
        ))}
      </div>

      {activeStatus === "approved" ? (
        <div className="queue-tabs" role="group" aria-label="Approved thumbnail filter">
          {([
            ["all", "All approved"],
            ["missing", "Needs thumbnail"],
            ["ready", "Thumbnail ready"],
          ] as Array<[GalleryThumbnailState, string]>).map(([state, label]) => (
            <button
              className="queue-tab"
              type="button"
              aria-pressed={state === queueThumbnailState}
              disabled={busy}
              key={state}
              onClick={() => loadQueue({ status: "approved", page: 1, thumbnailState: state })}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      <QueueTools name="gallery" filter={galleryFilter} onChange={setGalleryFilter} shown={submissions.length} />

      <WorkflowNotice id="reviewStatus" hidden={!reviewStatus}>{reviewStatus}</WorkflowNotice>
      <WorkflowNotice id="reviewError" tone="danger" role="alert" hidden={!reviewError}>{reviewError}</WorkflowNotice>

      <div className="review-list" id="reviewList" aria-live="polite">
        {submissions.length ? (
          submissions.map((item) => {
            const id = text(item.id, "unknown");
            return (
              <SubmissionCard
                item={item}
                activeStatus={activeStatus}
                busy={busy || cleanupBusyId === id}
                reason={reasons[id] || ""}
                cleanupArmed={Boolean(cleanupConfirmations[id])}
                key={id}
                onReasonChange={(value) => setReasons((current) => ({ ...current, [id]: value.slice(0, 500) }))}
                onModerate={(submission, action) => runAction("gallery", () => moderate(submission, action))}
                onPrepare={() => runAction("gallery", () => prepareDisplay(item))}
                onDefer={diagnosticsAvailable ? (platform, reason) => runAction("gallery", () => defer(item, platform, reason)) : undefined}
                onArmCleanup={armRejectedCleanup}
                onCancelCleanup={cancelRejectedCleanup}
                onDeleteRejected={(submission) => runAction("gallery", () => cleanupRejectedSubmission(submission))}
              />
            );
          })
        ) : (
          <WorkflowEmptyState title={busy ? "Loading submissions" : "No submissions shown"}>
            {busy ? "Checking the moderation queue." : reviewError ? "Refresh to try again." : queue?.submissions.length ? "Clear the search or choose another page." : config.empty}
          </WorkflowEmptyState>
        )}
      </div>
      {(queue?.pagination?.hasPrevious || queue?.pagination?.hasNext) ? (
        <nav className="auth-actions" aria-label="Gallery moderation pages">
          <button
            className="hero-cta"
            type="button"
            disabled={busy || !queue?.pagination?.hasPrevious}
            onClick={() => loadQueue({ status: activeStatus, page: queuePage - 1, thumbnailState: queueThumbnailState })}
          >
            Previous page
          </button>
          <span className="review-action-note">
            Page {Number(queue?.pagination?.page || queuePage)} of {Math.max(1, Number(queue?.pagination?.totalPages || 1))} · {queue?.pagination?.total ?? "—"} submissions
          </span>
          <button
            className="hero-cta"
            type="button"
            disabled={busy || !queue?.pagination?.hasNext}
            onClick={() => loadQueue({ status: activeStatus, page: queuePage + 1, thumbnailState: queueThumbnailState })}
          >
            Next page
          </button>
        </nav>
      ) : null}
    </section>
    <section className="glass-card glass-card--primary glass-pad auth-panel" id="memberVerificationPanel" aria-busy={memberVerificationBusy}>
      <div className="auth-panel__head">
        <div>
          <p className="kicker">Member Verification</p>
          <h2 className="section-title">Review Gallery Access</h2>
        </div>
        <span className="status-pill">Moderator only</span>
      </div>

      <div className="review-details">
        <label className="form-field">
          <span>Member user ID</span>
          <input
            value={memberVerificationUserId}
            autoComplete="off"
            onChange={(event) => {
              setMemberVerificationUserId(event.target.value);
              setMemberVerificationLast(null);
              setMemberVerificationReason("");
              setMemberVerificationExpiresAt("");
              setMemberVerificationMethod("manual_review");
              setMemberVerificationStatus("");
              setMemberVerificationError("");
            }}
            placeholder="00000000-0000-0000-0000-000000000000"
            disabled={memberVerificationBusy}
          />
        </label>
        <label className="form-field">
          <span>Verification method</span>
          <select
            value={memberVerificationMethod}
            onChange={(event) => setMemberVerificationMethod(event.target.value)}
            disabled={memberVerificationBusy}
          >
            {memberVerificationMethods.map((method) => (
              <option value={method.id} key={method.id}>{method.label}</option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>Expiry (SGT, UTC+8)</span>
          <input
            type="datetime-local"
            value={memberVerificationExpiresAt}
            onChange={(event) => setMemberVerificationExpiresAt(event.target.value)}
            disabled={memberVerificationBusy}
          />
        </label>
        <label className="form-field">
          <span>Redacted note</span>
          <textarea
            maxLength={500}
            rows={3}
            value={memberVerificationReason}
            onChange={(event) => setMemberVerificationReason(event.target.value.slice(0, 500))}
            placeholder="Short approval, rejection, or revoke note. Do not paste private messages."
            disabled={memberVerificationBusy}
          />
        </label>
        <div className="auth-actions">
          <button className="hero-cta hero-cta--primary" type="button" onClick={() => runAction("verification", () => reviewVerification("approve"))} disabled={memberVerificationBusy}>
            Approve access
          </button>
          <button className="hero-cta" type="button" onClick={() => runAction("verification", () => reviewVerification("reject"))} disabled={memberVerificationBusy}>
            Reject
          </button>
          <button className="hero-cta" type="button" onClick={() => runAction("verification", () => reviewVerification("revoke"))} disabled={memberVerificationBusy}>
            Revoke
          </button>
        </div>
        <WorkflowNotice hidden={!memberVerificationStatus}>{memberVerificationStatus}</WorkflowNotice>
        <WorkflowNotice tone="danger" role="alert" hidden={!memberVerificationError}>{memberVerificationError}</WorkflowNotice>
        <MemberVerificationResult verification={memberVerificationLast?.verification} />
      </div>
    </section>
    <section className="glass-card glass-card--primary glass-pad auth-panel" id="instagramQueuePanel" aria-busy={instagramBusy}>
      <div className="auth-panel__head">
        <div>
          <p className="kicker">Instagram Queue</p>
          <h2 className="section-title">Approved Social Publishing</h2>
        </div>
        <button className="hero-cta" type="button" onClick={() => loadInstagramQueue({ status: instagramActiveStatus, page: socialPage })} disabled={instagramBusy}>Refresh social records</button>
      </div>
      <p className="review-action-note">
        Posting, scheduling and manual updates are on hold. A queued image may already be published.
        Verify the exact post and permissions before any future action. Facebook and TikTok permissions
        appear separately on each gallery submission.
      </p>
      <div className="queue-tabs" role="group" aria-label="Instagram publishing queues">
        {instagramStatuses.map((status) => (
          <button
            className="queue-tab"
            type="button"
            data-status={status.id}
            aria-pressed={status.id === instagramActiveStatus}
            disabled={instagramBusy}
            key={status.id}
            onClick={() => loadInstagramQueue({ status: status.id })}
          >
            {status.label} · {instagramQueue?.summary?.[status.id === "all" ? "total" : status.id] ?? "—"}
          </button>
        ))}
      </div>

      <WorkflowNotice hidden={!instagramStatus}>{instagramStatus}</WorkflowNotice>
      <WorkflowNotice tone="danger" role="alert" hidden={!instagramError}>{instagramError}</WorkflowNotice>

      {diagnosticsAvailable ? (
        <InstagramApiStatusCard status={instagramApiStatus} busy={instagramApiBusy} onRefresh={loadInstagramApiStatus} />
      ) : <p className="review-action-note">External account checks are unavailable in preview.</p>}
      <QueueTools name="Instagram" filter={socialFilter} onChange={setSocialFilter} shown={instagramJobs.length} />

      <div className="review-list" aria-live="polite">
        {instagramJobs.length ? (
          instagramJobs.map((job) => {
            const id = text(job.id, "unknown");
            return (
              <InstagramJobCard
                job={job}
                busy={instagramBusy}
                caption={instagramCaptions[id] ?? text(job.caption, "Shared from the Mōchirīī guild gallery.")}
                altText={instagramAltTexts[id] ?? text(job.altText)}
                key={id}
                onCaptionChange={(value) => setInstagramCaptions((current) => ({ ...current, [id]: value }))}
                onAltTextChange={(value) => setInstagramAltTexts((current) => ({ ...current, [id]: value }))}
                onCopyCaption={() => copyInstagramText(instagramCaptions[id] ?? text(job.caption, "Shared from the Mōchirīī guild gallery."), "Instagram caption")}
                onCopyAltText={() => copyInstagramText(instagramAltTexts[id] ?? text(job.altText), "Instagram alt text")}
              />
            );
          })
        ) : (
          <WorkflowEmptyState title={instagramBusy ? "Loading Instagram jobs" : "No Instagram jobs shown"}>
            {instagramBusy ? "Checking Instagram records." : instagramError ? "Refresh to try again." : instagramQueue?.jobs.length ? "Clear the search or choose another page." : instagramConfig.empty}
          </WorkflowEmptyState>
        )}
      </div>
      {(instagramQueue?.pagination?.hasPrevious || instagramQueue?.pagination?.hasNext) ? (
        <nav className="auth-actions" aria-label="Instagram record pages">
          <button className="hero-cta" type="button" disabled={instagramBusy || !instagramQueue.pagination.hasPrevious}
            onClick={() => loadInstagramQueue({ status: instagramActiveStatus, page: socialPage - 1 })}>Previous page</button>
          <span className="review-action-note">Page {socialPage} of {instagramQueue.pagination.totalPages ?? "—"} · {instagramQueue.pagination.total ?? "—"} records</span>
          <button className="hero-cta" type="button" disabled={instagramBusy || !instagramQueue.pagination.hasNext}
            onClick={() => loadInstagramQueue({ status: instagramActiveStatus, page: socialPage + 1 })}>Next page</button>
        </nav>
      ) : null}
    </section>
    </>
  );
}
