"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { GalleryTransfer } from "@/lib/gallery/resumable-upload";
import { requireAuth, onAuthStateChange } from "@/lib/supabase/auth";
import { getCurrentProfile, profileIsActive, verifyMemberAccess } from "@/lib/supabase/profile";
import { listMyGallerySubmissions, stagedGalleryUpload, uploadMemberGalleryImage } from "@/lib/supabase/gallery-submissions";
import { type GallerySubmission, type MemberAccessResponse, type MemberProfile, text } from "@/lib/supabase/types";
import { formatDateShort, uploadAccess } from "./format";
import { GallerySharingControls } from "./GallerySharingControls";
import { WorkflowEmptyState, WorkflowNotice } from "./WorkflowState";

function SubmissionStatus({ status }: { status?: string | null }) {
  const value = text(status, "pending").toLowerCase();
  return <span className={`submission-status submission-status--${value}`}>{value}</span>;
}

function SubmissionItem({ item, onChange }: { item: GallerySubmission; onChange: () => Promise<void> }) {
  return (
    <article className="submission-item">
      <div className="submission-item__head">
        <h3>{text(item.title || item.original_filename, "Untitled image")}</h3>
        <SubmissionStatus status={item.status} />
      </div>
      {item.caption ? <p>{item.caption}</p> : null}
      <div className="submission-meta">
        <span>{formatDateShort(item.created_at, "Unknown date")}</span>
        {item.category ? <span>{item.category}</span> : null}
      </div>
      {item.rejection_reason && <p className="submission-reason">{item.rejection_reason}</p>}
      <GallerySharingControls item={item} onChange={onChange} />
    </article>
  );
}

export function GallerySubmitForm() {
  const [busy, setBusy] = useState(true);
  const [mode, setMode] = useState<"signed-out" | "needs-verification" | "allowed">("signed-out");
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [memberAccess, setMemberAccess] = useState<MemberAccessResponse | null>(null);
  const [submissions, setSubmissions] = useState<GallerySubmission[]>([]);
  const [selection, setSelection] = useState(0);
  const owner = useRef<string | null>(null);
  const generation = useRef(0);
  const pending = useRef<GalleryTransfer | null>(null);
  const active = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [submissionsError, setSubmissionsError] = useState("");

  const loadSubmissions = useCallback(async () => {
    const current = generation.current;
    setSubmissionsError("");
    const result = await listMyGallerySubmissions();
    if (current !== generation.current) return;
    if (!result.ok) {
      setSubmissions([]);
      setSubmissionsError(result.message || "Submissions could not be loaded.");
      return;
    }
    setSubmissions(Array.isArray(result.data) ? result.data : []);
  }, []);

  const checkAccess = useCallback(async ({ refresh = false }: { refresh?: boolean } = {}) => {
    const current = ++generation.current;
    setBusy(true);
    setError("");
    setStatus("");

    const auth = await requireAuth();
    if (current !== generation.current) return;
    owner.current = auth.data?.user.id || null;
    if (!auth.ok || !owner.current) {
      setSubmissions([]);
      setProfile(null);
      setMemberAccess(null);
      setMode("signed-out");
      setBusy(false);
      return;
    }

    const accessResult = await verifyMemberAccess({ refreshDiscord: refresh });
    if (current !== generation.current) return;
    if (!accessResult.ok) setError(accessResult.message || "Member verification could not be checked.");
    setMemberAccess(accessResult.data || null);

    const profileResult = await getCurrentProfile();
    if (current !== generation.current) return;
    const nextProfile = accessResult.data?.profile || profileResult.data || null;
    setProfile(nextProfile);

    if (!accessResult.ok || !profileResult.ok || nextProfile?.id !== owner.current || !profileIsActive(nextProfile, accessResult.data)) {
      setSubmissions([]);
      setMode("needs-verification");
      setBusy(false);
      return;
    }

    setMode("allowed");
    await loadSubmissions();
    if (current === generation.current) setBusy(false);
  }, [loadSubmissions]);

  useEffect(() => {
    void Promise.resolve().then(() => checkAccess());
    const invalidate = () => {
      generation.current++;
      active.current?.abort();
      active.current = null;
      pending.current = null;
    };
    const subscription = onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || (owner.current && session?.user.id === owner.current)) return;
      invalidate();
      setProgress(null);
      owner.current = null;
      setMode("signed-out");
      setProfile(null);
      setMemberAccess(null);
      setSubmissions([]);
      void Promise.resolve().then(() => checkAccess());
    });
    return () => {
      invalidate();
      subscription.data?.subscription?.unsubscribe();
    };
  }, [checkAccess]);

  async function submitImage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || active.current || !owner.current) return;
    const current = generation.current;
    const form = event.currentTarget;
    const input = new FormData(form);
    const file = input.get("imageFile");
    const controller = new AbortController();
    active.current = controller;
    pending.current ??= { owner: owner.current, id: crypto.randomUUID() };
    if (stagedGalleryUpload()) setProgress(0);
    setBusy(true);
    setError("");
    setStatus("Checking the image and submitting for review.");
    const result = await uploadMemberGalleryImage(file instanceof File ? file : null, {
      title: String(input.get("title") || ""),
      caption: String(input.get("caption") || ""),
      category: String(input.get("category") || ""),
      creditAlias: String(input.get("creditAlias") || ""),
      galleryPermission: input.has("galleryPermission"),
      instagramOptIn: input.has("instagramOptIn"),
      facebookOptIn: input.has("facebookOptIn"),
      tiktokOptIn: input.has("tiktokOptIn"),
    }, pending.current, controller.signal, (percent) => {
      if (current === generation.current) setProgress(percent);
    });
    if (current !== generation.current) return;
    active.current = null;
    setProgress(null);
    if (result.ok) {
      pending.current = null;
      form.reset();
      setSelection((value) => value + 1);
      setStatus("Image submitted. It stays private until a moderator approves it.");
    } else {
      setError(result.message || "Upload failed.");
      setStatus("");
    }
    await loadSubmissions();
    if (current === generation.current) setBusy(false);
  }

  const allowed = mode === "allowed";
  const access = uploadAccess(profile, memberAccess);
  const gateTitle = mode === "signed-out" ? "Login Required" : allowed ? "Upload Ready" : "Member Verification Required";
  const gateState = mode === "signed-out" ? "Signed out" : allowed ? "Ready" : "Needs review";
  const gateMessage =
    mode === "signed-out"
      ? "Choose a sign-in method before submitting images."
      : allowed
        ? "Upload access verified."
        : access.guidance;

  return (
    <>
      {!allowed ? (
        <section className="glass-card glass-card--primary glass-pad auth-panel" id="uploadGate" aria-busy={busy}>
          <div className="auth-panel__head">
            <div>
              <p className="kicker">Access Check</p>
              <h2 className="section-title" id="uploadGateTitle">{gateTitle}</h2>
            </div>
            <p className="status-pill" id="uploadGateState">{busy ? "Loading" : gateState}</p>
          </div>
          <WorkflowNotice id="uploadGateMessage">
            {busy ? "Checking sign-in and member verification." : gateMessage}
          </WorkflowNotice>
          <div className="auth-actions" id="uploadGateActions">
            {mode === "signed-out" ? <Link className="hero-cta hero-cta--primary" href="/auth">Login</Link> : null}
            {mode === "needs-verification" ? (
              <>
                <button className="hero-cta hero-cta--primary" type="button" onClick={() => checkAccess({ refresh: true })} disabled={busy}>
                  Check member verification
                </button>
                <Link className="hero-cta" href="/account">Open Account</Link>
              </>
            ) : null}
          </div>
          <div className="requirement-list">
            <h3 className="section-title section-title--sm">Required before upload</h3>
            <ul className="list-stack">
              <li>Discord server membership.</li>
              <li>Completed Discord verification.</li>
              <li>Mōchirīī - WWM.</li>
              <li>✅Verified.</li>
              <li>Or moderator-approved member verification.</li>
              <li>Active website member status.</li>
            </ul>
          </div>
          <WorkflowNotice tone="danger" role="alert" hidden={!error}>{error}</WorkflowNotice>
        </section>
      ) : null}

      {allowed ? (
        <div className="grid-12 grid-gap" id="uploadPanel" aria-busy={busy}>
          <section className="col-8">
            <form className="glass-card glass-card--primary glass-pad auth-form upload-form" id="uploadForm" autoComplete="off" onSubmit={submitImage}>
              <p className="kicker">Pending Moderation</p>
              <h2 className="section-title">Upload Image</h2>
              <p className="muted">Choose a JPEG, PNG or WebP up to 50 MiB. Check for personal details in the image, title and caption.</p>
              <WorkflowNotice tone={access.ok ? "success" : "warning"}>{access.guidance}</WorkflowNotice>

              <label className="form-field">
                <span>Image file</span>
                <input
                  id="imageFile"
                  name="imageFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  disabled={busy}
                  onChange={() => { pending.current = null; setSelection((value) => value + 1); setError(""); setStatus(""); }}
                />
              </label>

              <label className="form-field">
                <span>Title · Describe what the image shows</span>
                <input id="title" name="title" maxLength={80} autoComplete="off" required disabled={busy} />
              </label>

              <label className="form-field">
                <span>Caption</span>
                <textarea id="caption" name="caption" maxLength={300} rows={4} disabled={busy} />
              </label>

              <label className="form-field">
                <span>Category</span>
                <select id="category" name="category" disabled={busy}>
                  <option value="">Choose if useful</option>
                  <option value="portraits">Portraits</option>
                  <option value="gatherings">Gatherings</option>
                  <option value="action">Action</option>
                  <option value="scenery">Scenery</option>
                  <option value="companions">Companions</option>
                </select>
              </label>

              <fieldset key={selection} className="gallery-permissions" disabled={busy}>
                <legend>Gallery permission</legend>
                <label className="form-check">
                  <input type="checkbox" name="galleryPermission" required />
                  <span>I have the right to submit this image and allow Mōchirīī to display it with my title and caption in the public Gallery after approval.</span>
                </label>
                <label className="form-field">
                  <span>Public credit · Optional</span>
                  <input name="creditAlias" maxLength={32} autoComplete="off" aria-describedby="creditHelp" dir="auto" />
                </label>
                <p id="creditHelp">Use a guild alias, or leave blank for “Mōchirīī Member”. The same credit applies wherever you allow sharing.</p>
                <fieldset aria-describedby="sharingHelp">
                  <legend>Optional social sharing</legend>
                  <p>If the image is approved, I also give Mōchirīī permission to share it on our official social accounts:</p>
                  <span id="instagramPermission" hidden>Allow Mōchirīī to share this image on our official Instagram if approved.</span>
                  <div className="gallery-permissions__choices">
                    <label className="form-check">
                      <input id="instagramOptIn" name="instagramOptIn" type="checkbox" aria-describedby="instagramPermission" />
                      <span>Instagram</span>
                    </label>
                    <label className="form-check">
                      <input id="facebookOptIn" name="facebookOptIn" type="checkbox" />
                      <span>Facebook</span>
                    </label>
                    <label className="form-check">
                      <input id="tiktokOptIn" name="tiktokOptIn" type="checkbox" />
                      <span>TikTok</span>
                    </label>
                  </div>
                  <p id="sharingHelp">Leave all three unchecked for Gallery only. Selected accounts may share a cropped copy with an edited caption and the credit above.</p>
                  <p>Withdraw permission in My Submissions before posting. Posts already sent may require a separate removal request. Others may keep copies.</p>
                </fieldset>
              </fieldset>

              <div className="auth-actions">
                <button className="hero-cta hero-cta--primary" type="submit" disabled={busy}>Submit for Review</button>
                {progress !== null && <>
                  <progress aria-label="Image upload" value={progress} max={100}>{progress}%</progress>
                  <button className="hero-cta" type="button" onClick={() => active.current?.abort()}>Pause upload</button>
                </>}
              </div>

              <WorkflowNotice id="uploadStatus" hidden={!status}>{status}</WorkflowNotice>
              <WorkflowNotice id="uploadError" tone="danger" role="alert" hidden={!error}>{error}</WorkflowNotice>
            </form>
          </section>

          <aside className="col-4">
            <section className="glass-card glass-card--soft glass-pad auth-panel" aria-labelledby="mySubmissionsTitle">
              <div className="auth-panel__head">
                <div>
                  <p className="kicker">My Gallery</p>
                  <h2 className="section-title section-title--sm" id="mySubmissionsTitle">My Submissions</h2>
                </div>
              </div>
              <div className="submission-list" id="submissionsList" aria-live="polite">
                {submissions.length ? submissions.map((item) => <SubmissionItem item={item} onChange={loadSubmissions} key={item.id} />) : (
                  <WorkflowEmptyState title={busy ? "Loading submissions" : "No submissions yet"}>
                    {busy ? "Checking your member gallery submissions." : "Submitted images will appear here after you send them for review."}
                  </WorkflowEmptyState>
                )}
              </div>
              <WorkflowNotice id="submissionsError" tone="danger" role="alert" hidden={!submissionsError}>{submissionsError}</WorkflowNotice>
            </section>
          </aside>
          <div className="col-divider" aria-hidden="true" />
        </div>
      ) : null}
    </>
  );
}
