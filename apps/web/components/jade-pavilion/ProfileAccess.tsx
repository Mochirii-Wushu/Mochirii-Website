"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { EquipmentSlot, JadeAccount } from "@/lib/jade-pavilion/types";
import { profileLink, type ProfileDraft, type ProfileResult, type ProfileView } from "@/lib/jade-pavilion/profile";
import { readSampleProfile, saveSampleProfile, viewSampleProfile } from "@/lib/jade-pavilion/actions";
import { useReviewSession } from "./RewardCatalogue";
import { MemberProfileCard } from "./MemberProfileCard";

export type ProfileRequest = (body:
  | { operation: "profile-read" | "profile-revoke" }
  | { operation: "profile-view"; link: string }
  | ({ operation: "profile-save"; revision: string } & ProfileDraft)
) => Promise<ProfileResult>;

type Equip = (slot: EquipmentSlot, rewardId: string | null) => Promise<void>;

export function OwnerProfile({ account, request, equip }: {
  account: JadeAccount; request?: ProfileRequest; equip?: Equip;
}) {
  const [state, setState] = useState<ProfileResult>();
  useEffect(() => {
    let current = true;
    const read = request ? request({ operation: "profile-read" }) : readSampleProfile();
    read.then(result => {
      if (current) setState(result);
    }).catch(() => {
      if (current) setState({ status: "unavailable" });
    });
    return () => { current = false; };
  }, [request, account.persona]);

  if (!state) return <p role="status">Opening your profile…</p>;
  if (state.status !== "ok") return <p role="status">Your profile is unavailable. Refresh to try again.</p>;

  async function save(draft: ProfileDraft) {
    if (state?.status !== "ok") throw new Error("Profile unavailable");
    const withdrawing = !account.reviewMember && !draft.sharing && state.sharing && draft.alias === state.profile.alias && draft.bio === state.profile.bio;
    const next = request
      ? await request(withdrawing ? { operation: "profile-revoke" }
        : { operation: "profile-save", ...draft, revision: state.revision ?? "" })
      : await saveSampleProfile(draft);
    if (next.status === "conflict") {
      throw new Error("Profile changed");
    }
    if (next.status !== "ok") {
      if (next.status === "session-required") setState(next);
      throw new Error("Profile update failed");
    }
    setState(next);
    if (account.reviewMember) localStorage.setItem("mochi-review-change", crypto.randomUUID());
  }

  return <MemberProfileCard profile={{ ...state.profile, equipped: account.equipped,
    achievements: account.owned.length ? ["First reward redeemed"] : [] }}
    owner={{ sharing: state.sharing, fields: state.fields, link: state.link,
      owned: account.owned, sample: Boolean(account.persona), save, equip }} />;
}

export function SharedProfile({ request, reviewMember }: { request?: ProfileRequest; reviewMember?: boolean }) {
  useReviewSession(reviewMember);
  const [profile, setProfile] = useState<ProfileView | null>();
  useEffect(() => {
    let revision = 0;
    async function read() {
      const check = ++revision;
      setProfile(undefined);
      const link = window.location.hash.slice(1);
      if (!profileLink.test(link)) {
        setProfile(null);
        return;
      }
      try {
        const result = request ? await request({ operation: "profile-view", link }) : await viewSampleProfile(link);
        if (revision === check) {
          setProfile(request ? result && "status" in result && result.status === "ok" ? result.profile : null
            : result && "alias" in result ? result : null);
        }
      } catch {
        if (revision === check) setProfile(null);
      }
    }
    const refresh = () => {
      if (document.visibilityState === "visible") void read();
      else {
        revision++;
        setProfile(undefined);
      }
    };
    void read();
    window.addEventListener("hashchange", read);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      revision++;
      window.removeEventListener("hashchange", read);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [request]);

  return <main className="jade-pavilion" id="main">
    <div className="jade-wrap">
      <h1>{request ? "Member profile" : "Shared profile preview"}</h1>
      {profile === undefined ? <p role="status">Checking access…</p> : profile
        ? <MemberProfileCard profile={profile} sample={!request} />
        : <p role="status">This profile is unavailable. Check the link and your guild access.</p>}
      <Link className="jade-link" href="/account/collection" prefetch={false}>Your Collection</Link>
    </div>
  </main>;
}
