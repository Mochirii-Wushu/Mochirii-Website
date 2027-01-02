"use client";

import { Phrase } from "@/components/locale/Locale";
import { SubmissionPreview } from "./SubmissionPreview";
import Link from "next/link";
import dynamic from "next/dynamic";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ProviderLogo } from "@/components/member-workflow/ProviderLogo";
import { MemberSocialLinks } from "@/components/member-workflow/MemberSocialLinks";
import {
  parseStoredMotion,
  SETTINGS_STORAGE_KEY,
  type MotionMode,
} from "@/components/spinner/raffle";
import { DISCORD_INVITE_URL, SOCIAL_LINK } from "@/lib/public-urls";
import { consumeLiveDrawHandoffIntent } from "@/lib/spinner/viewer-handoff";
import { measureAuthenticatedRouteTask } from "@/lib/observability/authenticated-route-timing";
import { enabledOAuthProviders, placeholderOAuthProviders, type OAuthProviderId } from "@/lib/supabase/auth-providers";
import { getLinkedIdentities, linkProviderIdentity, openPrivateSpinnerSession, openPrivateSpinnerViewerHandoff } from "@/lib/supabase/auth";
import { getCurrentProfile, profileHasVerifiedRoles, signedInName, updateCurrentProfile, verifyMemberAccess } from "@/lib/supabase/profile";
import { GallerySharingControls } from "./GallerySharingControls";
import { listMyGallerySubmissions } from "@/lib/supabase/gallery-submissions";
import { checkLeaderGalleryModerationAccess } from "@/lib/supabase/moderation";
import { onAuthStateChange, requireAuth, signOut } from "@/lib/supabase/auth";
import { listMySocialAccounts } from "@/lib/supabase/social";
import { type EditableProfilePayload, type GallerySubmission, type MemberAccessIdentity, type MemberAccessResponse, type MemberProfile, type SocialAccount, text } from "@/lib/supabase/types";
import type { User } from "@supabase/supabase-js";
import {
  coreProfileFields,
  countSubmissions,
  displayName,
  editableProfileFields,
  formatDate,
  formatDateShort,
  optionalProfileFields,
  prettyStatus,
  profileCompletion,
  submissionStatuses,
  uploadAccess,
} from "./format";
import { WorkflowEmptyState, WorkflowNotice } from "./WorkflowState";

type FormState = Record<(typeof editableProfileFields)[number], string>;

const emptyFormState = editableProfileFields.reduce((memo, field) => {
  memo[field] = "";
  return memo;
}, {} as FormState);

function StatusPill({ children, tone = "muted" }: { children: string; tone?: string }) {
  return <p className={`status-pill status-pill--${tone}`}>{children}</p>;
}

function SubmissionStatus({ status }: { status?: string | null }) {
  const value = text(status, "pending").toLowerCase();
  return <span className={`submission-status submission-status--${value}`}>{value}</span>;
}

function SubmissionItem({ item }: { item: GallerySubmission }) {
  const title = text(item.title || item.original_filename, "Untitled image");

  return (
    <article className="submission-item">
      <div className="submission-item__head">
        <h3>{title}</h3>
        <SubmissionStatus status={item.status} />
      </div>
      <SubmissionPreview id={item.id} title={title} />
      {item.caption ? <p>{item.caption}</p> : null}
      {item.rejection_reason ? <p className="submission-reason">Reason: {item.rejection_reason}</p> : null}
      <div className="submission-meta">
        <span>Submitted {formatDateShort(item.created_at)}</span>
        {item.reviewed_at ? <span>Reviewed {formatDateShort(item.reviewed_at)}</span> : null}
        {item.category ? <span>{item.category}</span> : null}
      </div>
    </article>
  );
}

function formStateFromProfile(profile: MemberProfile | null): FormState {
  return editableProfileFields.reduce((memo, field) => {
    memo[field] = text(profile?.[field], "");
    return memo;
  }, {} as FormState);
}

const Companion = dynamic(() => import("./JianghuCompanion"), {
  loading: () => <p role="status">Opening your notebook…</p>,
});

export function AccountPanel({ companion = false, cakes = false, profiles = false, sample = false }: {
  companion?: boolean; cakes?: boolean; profiles?: boolean; sample?: boolean;
}) {
  const [notebook, setNotebook] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [memberAccess, setMemberAccess] = useState<MemberAccessResponse | null>(null);
  const [spinnerViewerMotion, setSpinnerViewerMotion] = useState<MotionMode>("full");
  const [linkedIdentities, setLinkedIdentities] = useState<MemberAccessIdentity[]>([]);
  const [formState, setFormState] = useState<FormState>(emptyFormState);
  const [submissions, setSubmissions] = useState<GallerySubmission[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [moderatorAvailable, setModeratorAvailable] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [profileStatus, setProfileStatus] = useState("");
  const [profileError, setProfileError] = useState("");
  const [socialStatus, setSocialStatus] = useState("");
  const [socialError, setSocialError] = useState("");
  const [submissionsError, setSubmissionsError] = useState("");
  const [spinnerLaunchBusy, setSpinnerLaunchBusy] = useState(false);
  const [spinnerLaunchMessage, setSpinnerLaunchMessage] = useState("");
  const [liveDrawHandoffRequested, setLiveDrawHandoffRequested] = useState(false);
  const liveDrawHandoffStartedRef = useRef(false);
  const accountLoadGenerationRef = useRef(0);
  const [activeGeneration, setActiveGeneration] = useState(0);

  const unsaved = profile && editableProfileFields.some(field => formState[field] !== text(profile[field], ""));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const [submissionLimit, setSubmissionLimit] = useState(5);
  const loadSubmissions = useCallback(async (loadGeneration: number) => {
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    setSubmissionsError("");
    const result = await listMyGallerySubmissions();
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    if (!result.ok) {
      setSubmissions([]);
      setSubmissionsError(result.message || "Gallery submissions could not be loaded.");
      return;
    }
    setSubmissions(Array.isArray(result.data) ? result.data : []);
  }, []);

  const loadSocialAccounts = useCallback(async (loadGeneration: number) => {
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    setSocialError("");
    const result = await listMySocialAccounts();
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    if (!result.ok) {
      setSocialAccounts([]);
      setSocialError(result.message || "Guild social status could not be loaded.");
      return;
    }
    setSocialAccounts(Array.isArray(result.data) ? result.data : []);
  }, []);

  const refreshMemberAccess = useCallback(async (options: {
    refreshDiscord?: boolean;
    loadGeneration?: number;
  } = {}) => {
    const isCurrentLoad = () => options.loadGeneration === undefined
      || accountLoadGenerationRef.current === options.loadGeneration;
    const result = await verifyMemberAccess({ refreshDiscord: options.refreshDiscord === true });
    if (!isCurrentLoad()) return result;
    if (result.ok) {
      const nextAccess = result.data || null;
      setMemberAccess(nextAccess);
      setLinkedIdentities(Array.isArray(nextAccess?.identities) ? nextAccess.identities : []);
      if (nextAccess?.profile) setProfile(nextAccess.profile);
      return result;
    }

    const identities = await getLinkedIdentities();
    if (!isCurrentLoad()) return result;
    if (identities.ok && Array.isArray(identities.data)) {
      setLinkedIdentities(
        identities.data
          .map((identity) => {
            const record = identity && typeof identity === "object" ? identity as Record<string, unknown> : {};
            return {
              provider: text(record.provider),
              providerSubject: text(record.provider_id || record.id),
              displayLabel: text(record.provider || record.provider_id || record.id),
            };
          })
          .filter((identity) => identity.provider),
      );
    }

    return result;
  }, []);

  const loadAccount = useCallback(async () => {
    const loadGeneration = accountLoadGenerationRef.current + 1;
    accountLoadGenerationRef.current = loadGeneration;
    setBusy(true);
    setUser(null);
    setProfile(null);
    setMemberAccess(null);
    setLinkedIdentities([]);
    setFormState(emptyFormState);
    setSubmissions([]);
    setSocialAccounts([]);
    setSubmissionLimit(5);
    setVerifyStatus("");
    setVerifyError("");
    setProfileError("");
    setSubmissionsError("");
    setSocialError("");
    setProfileStatus("");
    setSocialStatus("");
    setModeratorAvailable(false);

    const auth = await requireAuth();
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    if (!auth.ok || !auth.data?.user) {
      setBusy(false);
      return;
    }

    setActiveGeneration(loadGeneration);
    setUser(auth.data.user);
    const [profileResult, accessResult] = await Promise.all([
      getCurrentProfile(),
      refreshMemberAccess({ loadGeneration }),
    ]);
    if (accountLoadGenerationRef.current !== loadGeneration) return;
    const accessProfile = accessResult.ok ? accessResult.data?.profile || null : null;
    const nextProfile = accessProfile?.id === auth.data.user.id ? accessProfile :
      profileResult.ok && profileResult.data?.id === auth.data.user.id ? profileResult.data : null;
    setProfile(nextProfile);
    setFormState(formStateFromProfile(nextProfile));
    if (!profileResult.ok && !accessProfile) {
      setVerifyError(profileResult.message || "Profile could not be loaded.");
    }
    if (!accessResult.ok) setVerifyError(accessResult.message || "Member verification state could not be loaded.");
    setBusy(false);

    // Moderator discovery, submission history, and the Social mapping are
    // useful but do not gate ordinary verified-member actions. The generation
    // guard prevents an earlier account's result from replacing current state.
    void checkLeaderGalleryModerationAccess().then((moderation) => {
      if (accountLoadGenerationRef.current === loadGeneration) {
        setModeratorAvailable(moderation.ok === true && moderation.data?.hasAccess === true && moderation.data.moderatorId === auth.data?.user?.id);
      }
    }).catch(() => {
      if (accountLoadGenerationRef.current === loadGeneration) {
        setModeratorAvailable(false);
      }
    });
    void Promise.allSettled([
      loadSubmissions(loadGeneration),
      loadSocialAccounts(loadGeneration),
    ]);
  }, [loadSocialAccounts, loadSubmissions, refreshMemberAccess]);

  useEffect(() => {
    const subscription = onAuthStateChange(() => {
      void measureAuthenticatedRouteTask("account", loadAccount);
    });
    if (!subscription.ok) {
      const generation = accountLoadGenerationRef.current;
      queueMicrotask(() => {
        if (accountLoadGenerationRef.current === generation) setBusy(false);
      });
    }
    return () => {
      accountLoadGenerationRef.current += 1;
      subscription.data?.subscription?.unsubscribe();
    };
  }, [loadAccount]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("spinner") !== "expired") return;
    url.searchParams.delete("spinner");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    void Promise.resolve().then(() => {
      setSpinnerLaunchMessage("The private draw session ended. Open it again when a live draw is available.");
    });
  }, []);

  useEffect(() => {
    const intent = consumeLiveDrawHandoffIntent(window.location.href);
    if (intent.hadParameter) {
      window.history.replaceState(window.history.state, "", intent.cleanedLocation);
    }
    if (intent.requested) queueMicrotask(() => setLiveDrawHandoffRequested(true));
  }, []);

  useEffect(() => {
    if (!liveDrawHandoffRequested || busy || liveDrawHandoffStartedRef.current) return;
    liveDrawHandoffStartedRef.current = true;

    void Promise.resolve().then(async () => {
      if (!user) {
        setSpinnerLaunchMessage("Sign in and complete member verification to open member-only guild pages.");
        return;
      }

      setSpinnerLaunchBusy(true);
      setSpinnerLaunchMessage("Checking member access.");
      const result = await openPrivateSpinnerViewerHandoff();
      if (!result.ok) {
        setSpinnerLaunchMessage("Current member verification is required to open member-only guild pages.");
        setSpinnerLaunchBusy(false);
        return;
      }

      window.location.replace("/spinner");
    });
  }, [busy, liveDrawHandoffRequested, user]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored != null) {
        const storedMotion = parseStoredMotion(stored);
        queueMicrotask(() => setSpinnerViewerMotion(storedMotion));
      }
    } catch {
      // Full is the explicit first-use preference; the viewer still honors
      // the operating system's reduced-motion preference.
    }
  }, []);

  async function checkMemberAccess() {
    setBusy(true);
    setVerifyError("");
    setVerifyStatus("Checking member verification and linked sign-in methods.");
    const result = await refreshMemberAccess({ refreshDiscord: true, loadGeneration: activeGeneration });
    if (activeGeneration !== accountLoadGenerationRef.current) return;
    const message = result.ok
      ? result.data?.message || result.message || "Member verification checked."
      : result.message || "Member verification failed.";
    await loadAccount();
    if (activeGeneration + 1 !== accountLoadGenerationRef.current) return;

    if (!result.ok) {
      setVerifyError(message);
      setVerifyStatus("");
    } else {
      setVerifyStatus(message);
    }
    setBusy(false);
  }

  async function linkProvider(providerId: OAuthProviderId) {
    setBusy(true);
    setVerifyError("");
    setVerifyStatus(`Opening ${providerId} account link.`);
    const result = await linkProviderIdentity(providerId, { redirectTo: "/account" });
    if (activeGeneration !== accountLoadGenerationRef.current) return;
    if (!result.ok) {
      setVerifyError(result.message || "Provider link could not start.");
      setVerifyStatus("");
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !profile || profile.id !== user?.id) return;
    setProfileError("");
    setProfileStatus("Saving profile.");
    setBusy(true);

    const payload = editableProfileFields.reduce((memo, field) => {
      // Preserve unchanged legacy values, including older game IDs.
      if (formState[field] !== text(profile?.[field], "")) memo[field] = formState[field];
      return memo;
    }, {} as EditableProfilePayload);

    if (!Object.keys(payload).length) {
      setProfileStatus("No changes to save.");
      setBusy(false);
      return;
    }
    const result = await updateCurrentProfile(payload, user.id, profile.updated_at);
    if (activeGeneration !== accountLoadGenerationRef.current) return;
    if (result.ok && result.data && result.data.id !== user?.id) {
      setProfileError("Reload your account to review your profile.");
      setProfileStatus("");
      setBusy(false);
      return;
    }
    if (!result.ok) {
      setProfileError(result.message || "Profile could not be saved.");
      setProfileStatus("");
    } else {
      setProfile(result.data || null);
      setFormState(formStateFromProfile(result.data || null));
      setProfileStatus("Profile saved.");
    }
    setBusy(false);
  }

  async function endSession() {
    setBusy(true);
    await signOut();
    window.location.href = "/auth";
  }

  async function openSpinnerViewer() {
    if (spinnerLaunchBusy) return;
    setSpinnerLaunchBusy(true);
    setSpinnerLaunchMessage("Opening the live draw stage.");

    const result = await openPrivateSpinnerSession("viewer");
    if (!result.ok) {
      setSpinnerLaunchMessage("Live draw access could not be opened. Refresh your verification and try again.");
      setSpinnerLaunchBusy(false);
      return;
    }

    window.location.assign("/spinner");
  }

  function updateSpinnerViewerMotion(nextMode: MotionMode) {
    setSpinnerViewerMotion(nextMode);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, motionMode: nextMode }));
      setSpinnerLaunchMessage(`Live draw motion set to ${nextMode}.`);
    } catch {
      setSpinnerLaunchMessage("The live draw motion preference could not be saved in this browser.");
    }
  }

  if (!user) {
    return (
      <section className="glass-card glass-card--primary glass-pad auth-panel" id="signedOutPanel" aria-busy={busy}>
        <p className="kicker">Sign In Required</p>
        <h2 className="section-title">Choose a Sign-In Method</h2>
        <WorkflowNotice>
          {liveDrawHandoffRequested
            ? "Sign in and complete member verification to open member-only guild pages."
            : "A website account is required before member verification and gallery access can be checked."}
        </WorkflowNotice>
        <div className="auth-actions">
          <Link className="hero-cta hero-cta--primary" href="/auth">Login</Link>
        </div>
      </section>
    );
  }

  const access = uploadAccess(profile, memberAccess);
  const completion = profileCompletion(profile);
  const hasRoles = profile?.has_required_discord_roles === true;
  const recentRoles = profileHasVerifiedRoles(profile);
  const enabledProviders = enabledOAuthProviders();
  const linkedProviderIds = new Set(linkedIdentities.map((identity) => text(identity.provider).toLowerCase()).filter(Boolean));
  const availableLinkProviders = enabledProviders.filter((provider) => !linkedProviderIds.has(provider.id));
  const placeholderLinkProviders = placeholderOAuthProviders().filter((provider) =>
    !linkedProviderIds.has(provider.id) && !availableLinkProviders.some((availableProvider) => availableProvider.id === provider.id),
  );
  const linkProviderCount = availableLinkProviders.length + placeholderLinkProviders.length;
  const counts = countSubmissions(submissions);
  const discordHandle = recentRoles ? text(profile?.discord_handle, "—") : "—";
  const separateEditor = profiles && access.ok && profile?.id === user.id;
  const bioLength = formState.bio.length;
  const pixelfedAccount = socialAccounts.find((account) => text(account.provider).toLowerCase() === "pixelfed") || null;
  const pixelfedReady = pixelfedAccount?.status === "active" && Boolean(pixelfedAccount.profile_url);
  const spinnerViewerAvailable = access.ok && !moderatorAvailable;

  return (
    <div className="grid-12 grid-gap" id="accountPanel" aria-busy={busy}>
      <section className="col-8 account-main">
        <div className="glass-card glass-card--primary glass-pad auth-panel account-overview-card">
          <div className="auth-panel__head">
            <div>
              <p className="kicker">Account Overview</p>
              <h2 className="section-title">Membership</h2>
            </div>
            <StatusPill tone={access.ok ? "active" : access.tone}>{access.ok ? "Active" : prettyStatus(profile?.member_status)}</StatusPill>
          </div>

          <nav className="auth-actions" aria-label="Account tasks">
            {moderatorAvailable && <Link className="hero-cta hero-cta--primary" href="/leader-dashboard" prefetch={false}>Leader Dashboard</Link>}
            {access.ok && cakes && <Link className="hero-cta" href="/account/collection" prefetch={false}>My collection</Link>}
            {access.ok && cakes && <Link className="hero-cta" href="/perks/how-it-works" prefetch={false}><Phrase id="Earn Mochi Cakes" /></Link>}
            {access.ok && (profiles || sample) && <Link className="hero-cta" href="/account/profile" prefetch={false}><Phrase id="Profile" /></Link>}
            {access.ok && <Link className="hero-cta" href="/gallery-submit">Upload image</Link>}
            <a className="hero-cta" href="#accountSubmissionsTitle">My submissions</a>
            <a className="hero-cta" href="#linkedMethodsTitle">Connected accounts</a>
            {access.ok && companion && (
              <button className="hero-cta" type="button" aria-expanded={notebook === user.id}
                onClick={() => setNotebook(notebook === user.id ? null : user.id)}>Jianghu Companion</button>
            )}
            {!separateEditor && <a className="hero-cta" href="#profileForm">Profile settings</a>}
          </nav>
          {access.ok && companion && notebook === user.id && <Companion key={user.id} />}
          <dl className="status-grid account-overview-grid" aria-label="Account overview">
            <div>
              <dt>Display name</dt>
              <dd>{displayName(user, profile)}</dd>
            </div>
            <div>
              <dt>Discord identity</dt>
              <dd>{signedInName(user, profile)}</dd>
            </div>
            <div>
              <dt>Discord handle</dt>
              <dd>{discordHandle}</dd>
            </div>
            <div>
              <dt>Member status</dt>
              <dd>{prettyStatus(profile?.member_status)}</dd>
            </div>
            <div>
              <dt>Upload eligibility</dt>
              <dd>{access.label}</dd>
            </div>
            <div>
              <dt>Access method</dt>
              <dd>{memberAccess?.method ? prettyStatus(memberAccess.method) : "Not approved"}</dd>
            </div>
            <div>
              <dt>Last Discord check</dt>
              <dd>{formatDate(profile?.discord_checked_at)}</dd>
            </div>
            <div>
              <dt>Profile setup</dt>
              <dd>{completion.complete} / {completion.total} core fields complete</dd>
            </div>
          </dl>

          <WorkflowNotice tone={access.ok ? "success" : "warning"}>{access.guidance}</WorkflowNotice>
        </div>

        <div className="glass-card glass-card--primary glass-pad auth-panel">
          <div className="auth-panel__head">
            <div>
              <p className="kicker">Verification</p>
              <h2 className="section-title">Member Verification</h2>
            </div>
          </div>

          <dl className="status-grid" aria-label="Account verification status">
            <div>
              <dt>Discord verification</dt>
              <dd>{recentRoles ? "Recently verified" : hasRoles ? "Verification expired" : "Needs verification"}</dd>
            </div>
            <div>
              <dt>Required roles</dt>
              <dd>{hasRoles ? "Both required roles verified" : "Required roles not verified"}</dd>
            </div>
            <div>
              <dt>Review status</dt>
              <dd>{prettyStatus(memberAccess?.verification?.status || "pending_review")}</dd>
            </div>
            <div>
              <dt>Moderator access</dt>
              <dd>{moderatorAvailable ? "Moderator access available" : "Not available"}</dd>
            </div>
            <div>
              <dt>Next step</dt>
              <dd>{access.next}</dd>
            </div>
          </dl>

          <div className="account-action-grid" aria-label="Account actions">
            <button className="account-action-card account-action-card--button" type="button" onClick={checkMemberAccess} disabled={busy}>
              <span>Check Verification</span>
              <small>Refresh linked identities, review state, and Discord role status.</small>
            </button>
            {access.ok ? (
              <Link className="account-action-card" href="/gallery-submit">
                <span>Submit Image</span>
                <small>Send an image to the private review queue.</small>
              </Link>
            ) : null}
            {spinnerViewerAvailable ? (
              <button
                className="account-action-card account-action-card--button"
                type="button"
                onClick={openSpinnerViewer}
                disabled={busy || spinnerLaunchBusy}
              >
                <span>{spinnerLaunchBusy ? "Opening Live Draw…" : "Watch Live Draw"}</span>
                <small>Open the shared raffle stage in view-only mode.</small>
              </button>
            ) : null}
            <Link className="account-action-card" href="/gallery">
              <span>Public Gallery</span>
              <small>View approved images and gallery sorting.</small>
            </Link>
            <a className="account-action-card" href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer">
              <span>Join Discord</span>
              <small>Open the live guild hub.</small>
            </a>
            <button className="account-action-card account-action-card--button" type="button" onClick={endSession} disabled={busy}>
              <span>Sign Out</span>
              <small>End this browser session.</small>
            </button>
          </div>

          {spinnerViewerAvailable ? (
            <label className="form-field">
              <span>Live draw motion</span>
              <select
                value={spinnerViewerMotion}
                onChange={(event) => updateSpinnerViewerMotion(event.target.value as MotionMode)}
                disabled={busy || spinnerLaunchBusy}
              >
                <option value="full">Full</option>
                <option value="reduced">Reduced</option>
                <option value="off">Off</option>
              </select>
              <small>This preference applies to the view-only stage; the stage itself has no controls.</small>
            </label>
          ) : null}

          <WorkflowNotice hidden={!spinnerLaunchMessage}>{spinnerLaunchMessage}</WorkflowNotice>

          <div className="requirement-list" aria-label="Upload access requirements">
            <h3 className="section-title section-title--sm">Upload access needs</h3>
            <ul className="list-stack">
              <li>Join the Discord server.</li>
              <li>Complete Discord server verification.</li>
              <li>Have Mōchirīī - WWM.</li>
              <li>Have ✅Verified.</li>
              <li>Or have moderator-approved member verification.</li>
            </ul>
          </div>

          <WorkflowNotice id="verifyStatus" hidden={!verifyStatus}>{verifyStatus}</WorkflowNotice>
          <WorkflowNotice id="verifyError" tone="danger" role="alert" hidden={!verifyError}>{verifyError}</WorkflowNotice>
        </div>

        <section className="glass-card glass-card--primary glass-pad auth-panel" aria-labelledby="linkedMethodsTitle">
          <div className="auth-panel__head">
            <div>
              <p className="kicker">Identity Linking</p>
              <h2 className="section-title" id="linkedMethodsTitle">Sign-In Methods</h2>
            </div>
            <StatusPill tone={linkedIdentities.length ? "active" : "muted"}>{linkedIdentities.length ? `${linkedIdentities.length} linked` : "None synced"}</StatusPill>
          </div>

          <div className="identity-list" aria-live="polite">
            {linkedIdentities.length ? linkedIdentities.map((identity) => (
              <article className="identity-item" key={`${identity.provider}-${identity.providerSubject}`}>
                <div>
                  <strong>{prettyStatus(identity.provider)}</strong>
                  <span>{text(identity.displayLabel || identity.providerSubject, "Identity on file")}</span>
                </div>
                <small>{identity.emailVerified || identity.phoneVerified ? "Verified by provider" : "Provider identity evidence"}</small>
              </article>
            )) : (
              <WorkflowEmptyState title="No linked methods shown">
                Linked methods appear after the next member verification check.
              </WorkflowEmptyState>
            )}
          </div>

          {linkProviderCount ? (
            <div className="provider-grid provider-grid--compact" aria-label="Link another sign-in method">
              {availableLinkProviders.map((provider) => (
                <button className="provider-button" type="button" onClick={() => linkProvider(provider.id)} disabled={busy} key={provider.id}>
                  <ProviderLogo provider={provider.id} />
                  <span className="provider-button__copy">
                    <span>Link {provider.shortLabel}</span>
                    <small>{provider.automaticVerification ? "Automatic Discord role check" : "Review required"}</small>
                  </span>
                </button>
              ))}
              {placeholderLinkProviders.map((provider) => (
                <button
                  className="provider-button provider-button--placeholder"
                  type="button"
                  disabled
                  aria-label={`${provider.label} account linking setup pending`}
                  title={provider.setupNote}
                  key={`placeholder-${provider.id}`}
                >
                  <ProviderLogo provider={provider.id} />
                  <span className="provider-button__copy">
                    <span>Link {provider.shortLabel}</span>
                    <small>Setup pending</small>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <section className="glass-card glass-card--primary glass-pad auth-panel" aria-labelledby="accountSubmissionsTitle">
          <div className="auth-panel__head">
            <div>
              <p className="kicker">My Gallery</p>
              <h2 className="section-title" id="accountSubmissionsTitle"><Phrase id="My Submissions" /></h2>
            </div>
            {access.ok && <Link className="hero-cta" href="/gallery-submit">Open Upload Page</Link>}
          </div>

          <div className="account-summary-grid" id="gallerySubmissionSummary" aria-label="Gallery submission status summary">
            {[["Total", counts.total], ...submissionStatuses.map((status) => [prettyStatus(status), counts[status]])].map(([label, value]) => (
              <div className="account-summary-card" key={label}>
                <span>{label}</span>
                <strong>{Number(value || 0)}</strong>
              </div>
            ))}
          </div>

          <div className="submission-list" id="accountSubmissionsList" aria-live="polite">
            {submissionsError ? null : submissions.length ? submissions.slice(0, submissionLimit).map((item) => (
              <div key={item.id}>
                <SubmissionItem item={item} />
                <GallerySharingControls item={item} onChange={() => loadSubmissions(activeGeneration)} />
              </div>
            )) : (
              <WorkflowEmptyState title={busy ? "Loading submissions" : "No gallery submissions yet"}>
                {busy ? "Checking your submitted gallery images." : "Your latest member gallery submissions will appear here."}
              </WorkflowEmptyState>
            )}
          </div>
          {submissions.length > submissionLimit && <button type="button" className="hero-cta"
            onClick={() => setSubmissionLimit(n => n + 5)}>Show more submissions</button>}
          <WorkflowNotice id="accountSubmissionsError" tone="danger" role="alert" hidden={!submissionsError}>{submissionsError}</WorkflowNotice>
        </section>
      </section>

      <aside className="col-4">
        <section className="glass-card glass-card--soft glass-pad auth-panel profile-completion-panel" aria-labelledby="profileCompletionTitle">
          <p className="kicker">Profile Setup</p>
          <h2 className="section-title section-title--sm" id="profileCompletionTitle">Completeness</h2>
          <progress className="profile-progress" value={completion.percent} max={100} aria-hidden="true">
            {completion.percent}%
          </progress>
          <WorkflowNotice>
            {completion.complete} / {completion.total} core fields complete. Optional fields complete: {completion.optionalComplete} / {optionalProfileFields.length}.
          </WorkflowNotice>
          <ul className="list-stack account-missing-list">
            {completion.missing.length ? completion.missing.map((label) => <li key={label}>{label} recommended.</li>) : <li>Core profile fields are complete.</li>}
          </ul>
        </section>

        <section className="glass-card glass-card--soft glass-pad auth-panel" aria-labelledby="socialProfileTitle">
          <div className="auth-panel__head">
            <div>
              <p className="kicker">Guild Social</p>
              <h2 className="section-title section-title--sm" id="socialProfileTitle">Mōchirīī Social</h2>
            </div>
            <StatusPill tone={pixelfedReady ? "active" : "muted"}>{pixelfedReady ? "Linked" : "Pending"}</StatusPill>
          </div>

          {pixelfedAccount ? (
            <div className="identity-list" aria-label="Guild social account status">
              <article className="identity-item">
                <div>
                  <strong>{text(pixelfedAccount.username, "Guild social account")}</strong>
                  <span>{text(pixelfedAccount.profile_url, "Profile URL pending")}</span>
                </div>
                <small>{pixelfedReady ? "Ready" : "Link pending"}</small>
              </article>
            </div>
          ) : (
            <WorkflowEmptyState title="Not linked yet">
              Open Mōchirīī Social to start or continue the guild social sign-in. This card updates after the account link is recorded.
            </WorkflowEmptyState>
          )}

          <div className="auth-actions">
            <a className="hero-cta hero-cta--primary" href={SOCIAL_LINK}>Open Mōchirīī Social</a>
          </div>

          <WorkflowNotice hidden={!socialStatus}>{socialStatus}</WorkflowNotice>
          <WorkflowNotice tone="danger" role="alert" hidden={!socialError}>{socialError}</WorkflowNotice>
        </section>

        <MemberSocialLinks key={user.id} currentUserId={user.id} />

        {!separateEditor && <form className="glass-card glass-card--soft glass-pad auth-form" id="profileForm" onSubmit={saveProfile}>
          <nav className="auth-actions" aria-label="Privacy and preferences">
            <Link href="/privacy"><Phrase id="Privacy" /></Link>
            <Link href="/meta-data-deletion"><Phrase id="Data Deletion" /></Link>
          </nav>
          <p className="kicker">Profile</p>
          <h2 className="section-title section-title--sm">Editable Fields</h2>

          <label className="form-field">
            <span>Discord handle</span>
            <input
              id="discord_handle_readonly"
              value={discordHandle}
              readOnly
              aria-readonly="true"
              disabled={busy}
            />
            <small>Verified from Discord and not editable here.</small>
          </label>

          {coreProfileFields.map(([field, label]) => (
            <label className="form-field" key={field}>
              <span><Phrase id={label} /></span>
              <input
                id={field}
                name={field}
                maxLength={field === "display_name" ? 40 : 80}
                minLength={field === "display_name" ? 2 : undefined}
                required={field === "display_name"}
                autoComplete={field === "display_name" ? "nickname" : "off"}
                value={formState[field]}
                onChange={(event) => setFormState((current) => ({ ...current, [field]: event.target.value }))}
                disabled={busy}
              />
            </label>
          ))}

          <label className="form-field">
            <span><Phrase id="WWM UID (optional)" /></span>
            <input
              id="game_uid"
              name="game_uid"
              inputMode="numeric"
              autoComplete="off"
              maxLength={40}
              aria-describedby="gameUidHint"
              value={formState.game_uid}
              onChange={(event) => setFormState((current) => ({ ...current, game_uid: event.target.value }))}
              disabled={busy}
            />
            <small id="gameUidHint"><Phrase id="Private and self-reported. Enter digits only. This does not verify your game account." /></small>
          </label>

          <label className="form-field">
            <span><Phrase id="Bio" /></span>
            <textarea
              id="bio"
              name="bio"
              maxLength={1000}
              rows={5}
              value={formState.bio}
              onChange={(event) => setFormState((current) => ({ ...current, bio: event.target.value }))}
              disabled={busy}
            />
            <small>{bioLength} / 1000 characters</small>
          </label>

          <div className="auth-actions">
            <button className="hero-cta hero-cta--primary" type="submit" disabled={busy || !profile}><Phrase id="Save profile" /></button>
            <button type="button" className="hero-cta" disabled={busy} onClick={() => {
              setFormState(formStateFromProfile(profile));
              setProfileStatus("Unsaved changes discarded.");
              setProfileError("");
            }}><Phrase id="Cancel" /></button>
          </div>

          {unsaved && <small>Unsaved changes</small>}
          <WorkflowNotice id="profileStatus" hidden={!profileStatus}>{profileStatus}</WorkflowNotice>
          <WorkflowNotice id="profileError" tone="danger" role="alert" hidden={!profileError}>{profileError}</WorkflowNotice>
        </form>}
      </aside>

      <div className="col-divider" aria-hidden="true" />
    </div>
  );
}
