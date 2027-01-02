"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { EquipmentSlot, JadeAccount, JadeMutation, JadePavilionResult } from "@/lib/jade-pavilion/types";
import { normalizeHandle, profileLink, validHandle, type ProfileDraft, type ProfileResult, type ProfileView, type PrivateDetails, type PrivatePatch } from "@/lib/jade-pavilion/profile";
import { readJadePavilion, readSampleProfile, saveSampleProfile, viewSampleProfile, setJadePavilionEquipment } from "@/lib/jade-pavilion/actions";
import { notifyReview, useReviewSession } from "./RewardCatalogue";
import { MemberProfileCard } from "./MemberProfileCard";

export type ProfileRequest = (body:
  | { operation: "profile-read" | "profile-revoke" }
  | { operation: "profile-view"; link: string }
  | { operation: "profile-find"; handle: string }
  | { operation: "profile-details"; privateDetails: PrivatePatch }
  | ({ operation: "profile-save"; revision: string; privateDetails?: PrivatePatch } & ProfileDraft)
) => Promise<ProfileResult>;

type Equip = (slot: EquipmentSlot, rewardId: string | null) => Promise<void>;

export function OwnerProfile({ account, request, equip }: {
  account: JadeAccount; request?: ProfileRequest; equip?: Equip;
}) {
  const [state, setState] = useState<ProfileResult>();
  // Sample private details never leave this editor or enter the fixture transcript.
  const [example, setExample] = useState<PrivateDetails | undefined>(() => account.persona
    ? { stamp: "", displayName: account.displayName, privateBio: "", gameUid: "", region: "", timezone: "" }
    : undefined);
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

  async function save(draft: ProfileDraft, patch?: PrivatePatch) {
    if (state?.status !== "ok") throw new Error("Profile unavailable");
    const onlyPrivate = patch && draft.alias === state.profile.alias && draft.bio === (state.profile.bio ?? "") &&
      draft.sharing === state.sharing && draft.handle === state.handle &&
      draft.fields.length === state.fields.length && draft.fields.every(field => state.fields.includes(field));
    if (onlyPrivate && example) {
      setExample({ ...example, ...patch });
      return;
    }
    const withdrawing = !patch && !account.reviewMember && !draft.sharing && state.sharing && draft.alias === state.profile.alias && draft.bio === state.profile.bio;
    const next = request
      ? await request(onlyPrivate ? { operation: "profile-details", privateDetails: patch }
        : withdrawing ? { operation: "profile-revoke" }
        : { operation: "profile-save", ...draft, revision: state.revision ?? "", ...(patch && { privateDetails: patch }) })
      : await saveSampleProfile(draft);
    if (next.status === "conflict") {
      throw new Error("Profile changed");
    }
    if (next.status === "handle-unavailable") throw new Error("Handle unavailable");
    if (next.status !== "ok") {
      if (next.status === "session-required") setState(next);
      throw new Error("Profile update failed");
    }
    setState(next);
    if (example && patch) setExample({ ...example, ...patch });
    if (account.reviewMember || account.persona) notifyReview();
  }

  return <MemberProfileCard profile={{ ...state.profile, equipped: account.equipped,
    achievements: account.owned.length ? ["First reward redeemed"] : [] }}
    owner={{ sharing: state.sharing, fields: state.fields, link: state.link, handle: state.handle,
      owned: account.owned, sample: Boolean(account.persona), save, equip, privateDetails: state.privateDetails ?? example }} />;
}

function ProfileLookup({ sample, refresh }: { sample: boolean; refresh: () => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  return <form role="search" aria-label="Guild profile" className="jade-member-form" onSubmit={event => {
    event.preventDefault();
    const handle = normalizeHandle(input.current?.value ?? "");
    if (!validHandle(handle)) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setInvalid(false);
    // The fragment stays out of request URLs, search indexes and referrers.
    if (window.location.hash === "#@" + handle) refresh();
    else window.location.hash = "@" + handle;
  }}>
    <label>Find by handle
      <input ref={input} required type="text" maxLength={25} autoComplete="off" spellCheck={false}
        autoCapitalize="none" aria-describedby={id} aria-invalid={invalid}
        onChange={() => setInvalid(false)} />
    </label>
    <p id={id}>{sample ? "Only a sample handle shared in this browser can be found."
      : "Enter an exact handle. Only verified members who chose to be found appear here."}</p>
    {invalid && <p role="alert">Check the handle. Use 3 to 24 letters, digits or hyphens.</p>}
    <div className="jade-actions"><button type="submit">Find profile</button></div>
  </form>;
}

type MemberWallet = (action: JadeMutation | { operation: "read" }) => Promise<JadePavilionResult>;

// Load the owner's wallet only on the fragment-free editor. Following a shared
// address cannot mount a private editor alongside its restricted projection.
function ProfileHome({ request, wallet }: { request?: ProfileRequest; wallet?: MemberWallet }) {
  const [result, setResult] = useState<JadePavilionResult>();
  useEffect(() => {
    let current = true;
    const read = wallet ? wallet({ operation: "read" }) : readJadePavilion();
    read.then(next => {
      if (current) setResult(next);
    }).catch(() => {
      if (current) setResult({ status: "unavailable" });
    });
    return () => { current = false; };
  }, [wallet]);

  if (!result) return <p role="status">Opening your profile…</p>;
  if (result.status !== "ok") return <p role="status">
    {result.status === "session-required" ? wallet
      ? <><Link href="/auth">Sign in</Link> with a verified guild account to edit your profile.</>
      : <Link className="jade-link" href="/account/collection" prefetch={false}>Choose a sample profile</Link>
      : "Your profile is unavailable. Refresh to try again."}
  </p>;
  return <OwnerProfile key={result.account.persona} account={result.account} request={request} equip={async (slot, rewardId) => {
    const input = { operation: "equip" as const, slot, rewardId, requestId: crypto.randomUUID() };
    const next = wallet ? await wallet(input) : await setJadePavilionEquipment(input);
    if (next.status === "ok" || next.status === "session-required" || next.status === "unavailable") setResult(next);
    if (next.status !== "ok") throw new Error("Equipment unavailable");
    if (!wallet) notifyReview();
  }} />;
}

export function SharedProfile({ request, reviewMember, wallet }: {
  request?: ProfileRequest; reviewMember?: boolean; wallet?: MemberWallet;
}) {
  useReviewSession(!request || reviewMember);
  const [attempt, setAttempt] = useState(0);
  const [profile, setProfile] = useState<ProfileView | null | "empty">();
  useEffect(() => {
    let revision = 0;
    async function read() {
      const check = ++revision;
      const link = window.location.hash.slice(1);
      const handle = link.startsWith("@") ? link.slice(1) : "";
      if (!profileLink.test(link) && !validHandle(handle)) {
        setProfile(link ? null : "empty");
        return;
      }
      setProfile(undefined);
      try {
        const result = request ? await request(handle ? { operation: "profile-find", handle }
          : { operation: "profile-view", link }) : await viewSampleProfile(link);
        if (revision === check) {
          setProfile(request ? result && "status" in result && result.status === "ok" ? result.profile : null
            : result && "alias" in result ? result : null);
        }
      } catch {
        if (revision === check) setProfile(null);
      }
    }
    const refresh = () => {
      if (!window.location.hash) return;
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
  }, [request, attempt]);

  return <main className="jade-pavilion" id="main">
    <div className="jade-wrap">
      <h1>{request ? "Member profile" : "Shared profile preview"}</h1>
      {profile === "empty" ? <ProfileHome request={request} wallet={wallet} /> : profile === undefined ? <p role="status">Checking access…</p> : profile
        ? <><p role="status">Profile found.</p><MemberProfileCard profile={profile} sample={!request} /></>
        : <p role="status">This profile is unavailable. Check the link and your guild access.</p>}
      <nav className="jade-actions">
        {profile !== "empty" && <Link className="jade-link" href="/account/profile" prefetch={false}
          onNavigate={event => { event.preventDefault(); window.location.hash = ""; }}>Your profile</Link>}
        <Link className="jade-link" href="/account" prefetch={false}>Account</Link>
        <Link className="jade-link" href="/account/collection" prefetch={false}>Your Collection</Link>
        <Link className="jade-link" href="/privacy" prefetch={false}>Privacy</Link>
        <Link className="jade-link" href="/meta-data-deletion" prefetch={false}>Data Deletion</Link>
      </nav>
      <section className="jade-surface jade-section" id="profile-lookup">
        <ProfileLookup sample={!request} refresh={() => setAttempt(value => value + 1)} />
      </section>
    </div>
  </main>;
}
