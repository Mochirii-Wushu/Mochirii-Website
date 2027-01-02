"use client";

import { useRef, useState } from "react";
import { galleryPlatforms, type GalleryPlatform } from "@/lib/supabase/gallery-consent";
import { withdrawGalleryConsent } from "@/lib/supabase/gallery-submissions";
import type { GallerySubmission } from "@/lib/supabase/types";
import { WorkflowNotice } from "./WorkflowState";

export function GallerySharingControls({ item, onChange }: { item: GallerySubmission; onChange: () => Promise<void> }) {
  const [confirm, setConfirm] = useState<GalleryPlatform | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const status = useRef<HTMLDivElement>(null);
  const choices = (Object.keys(galleryPlatforms) as GalleryPlatform[])
    .filter((platform) => item[`${platform}_opt_in`] === true);

  async function withdraw(platform: GalleryPlatform) {
    setSaving(true);
    setError("");
    const result = await withdrawGalleryConsent(item.id, platform);
    if (result.ok) {
      setNotice(result.message || "Sharing permission withdrawn.");
      setConfirm(null);
      await onChange();
    } else {
      setError(result.message || "Your sharing choices could not be updated.");
    }
    setSaving(false);
    status.current?.focus();
  }

  return (
    <div className="gallery-sharing" ref={status} tabIndex={-1}>
      <p>Sharing permission · {choices.length ? choices.map((key) => galleryPlatforms[key]).join(", ") : "Site Gallery only"}</p>
      {item.gallery_credit_alias && <p>Credit · <bdi>{item.gallery_credit_alias}</bdi></p>}
      {choices.length > 0 && (
        <div className="auth-actions">
          {choices.map((platform) => (
            <button key={platform} type="button" className="hero-cta" disabled={saving}
              aria-expanded={confirm === platform}
              onClick={() => { setConfirm(confirm === platform ? null : platform); setNotice(""); setError(""); }}>
              Withdraw {galleryPlatforms[platform]} permission
            </button>
          ))}
        </div>
      )}
      {confirm && choices.includes(confirm) && (
        <>
          <p>Stop future sharing on {galleryPlatforms[confirm]}? This does not remove the image from the Gallery. Existing posts may require a separate removal request.</p>
          <div className="auth-actions">
            <button type="button" className="hero-cta" disabled={saving} onClick={() => void withdraw(confirm)}>
              {saving ? "Withdrawing…" : "Confirm withdrawal"}
            </button>
            <button type="button" className="hero-cta" disabled={saving}
              onClick={() => { setConfirm(null); setError(""); status.current?.focus(); }}>
              Cancel
            </button>
          </div>
        </>
      )}
      {notice && <WorkflowNotice tone="success">{notice}</WorkflowNotice>}
      {error && <WorkflowNotice role="alert" tone="danger">{error}</WorkflowNotice>}
    </div>
  );
}
