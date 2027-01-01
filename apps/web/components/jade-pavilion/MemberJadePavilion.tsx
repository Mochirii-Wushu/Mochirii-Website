"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { OwnerProfile, SharedProfile, type ProfileRequest } from "./ProfileAccess";
import Link from "next/link";
import { catalogueById } from "@/lib/member-perks/jade-catalogue";
import { ProfileSample } from "./JadeProfilePreview";
import "@/app/styles/jade-pavilion.css";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import type { JadeMutation, JadePavilionResult } from "@/lib/jade-pavilion/types";
import { JadePavilionExperience, type JadePavilionView } from "./JadePavilionExperience";
import type { ContributionAction, ContributionResult } from "./Contributions";

type MemberAction = JadeMutation | { operation: "read" };

export function MemberJadePavilion({ view, shared = false, profiles = false, contributions = false }: {
  view?: JadePavilionView; shared?: boolean; profiles?: boolean; contributions?: boolean;
}) {
  const [auth, setAuth] = useState<{ session: Session | null; revision: number }>();
  const client = getBrowserSupabaseClient();

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setAuth((previous) => ({ session, revision: (previous?.revision ?? 0) + 1 }));
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  const profileRequest = useCallback<ProfileRequest>(async body => {
    if (!auth?.session || !client || !profiles) return { status: "session-required" };
    const { data, error } = await client.functions.invoke("mochi-cakes", {
      headers: { Authorization: "Bearer " + auth.session.access_token },
      body,
    });
    if (error) {
      const status = (error.context as Response | undefined)?.status;
      return { status: status === 401 || status === 403 ? "session-required" : "unavailable" };
    }
    return data ?? { status: "unavailable" };
  }, [auth, client, profiles]);

  const contributionRequest = useCallback(async (action: ContributionAction): Promise<ContributionResult> => {
    if (!auth?.session || !client || !contributions) return { status: "session-required" };
    const { data, error } = await client.functions.invoke("mochi-cakes", {
      headers: { Authorization: "Bearer " + auth.session.access_token },
      body: { ...action, operation: "contribution-" + action.operation },
    });
    if (error) {
      const status = (error.context as Response | undefined)?.status;
      return { status: status === 401 || status === 403 ? "session-required" : "unavailable" };
    }
    return data ?? { status: "unavailable" };
  }, [auth, client, contributions]);

  if (shared) return <SharedProfile key={auth?.revision} request={profileRequest} />;
  if (!view && !auth?.session) return null;
  if (!client) return <main id="main" className="jade-pavilion">Collection unavailable.</main>;
  if (!auth) return <main id="main" className="jade-pavilion" role="status">Checking membership…</main>;

  async function request(body: MemberAction): Promise<JadePavilionResult> {
    if (!auth?.session || !client) return { status: "session-required" };
    const { data, error } = await client.functions.invoke("mochi-cakes", {
      headers: { Authorization: "Bearer " + auth.session.access_token },
      body,
    });
    if (error) {
      const status = (error.context as Response | undefined)?.status;
      return { status: status === 401 || status === 403 ? "session-required" : "unavailable" };
    }
    if (data?.status === "ok") {
      return { status: "ok", account: { ...data.account, displayName: "My profile" } };
    }
    return data ?? { status: "unavailable" };
  }

  // Remount on any identity change so a late response cannot populate a different member's view.
  return <MemberView key={auth.revision} view={view} request={request} signedIn={Boolean(auth.session)}
    profileRequest={profiles ? profileRequest : undefined}
    contributionRequest={contributions ? contributionRequest : undefined} />;
}

function MemberView({ view, request, signedIn, profileRequest, contributionRequest }: {
  contributionRequest?: (action: ContributionAction) => Promise<ContributionResult>;
  view?: JadePavilionView;
  profileRequest?: ProfileRequest;
  request: (action: MemberAction) => Promise<JadePavilionResult>;
  signedIn: boolean;
}) {
  const [initial, setInitial] = useState<JadePavilionResult | null>(signedIn ? null : { status: "session-required" });
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    request({ operation: "read" }).then((data) => {
      if (active) setInitial(data);
    }).catch(() => {
      if (active) setInitial({ status: "unavailable" });
    });
    return () => { active = false; };
  }, [request, signedIn]);

  if (!view) {
    if (initial?.status !== "ok") return null;
    const { account } = initial;
    if (profileRequest) {
      return <section className="jade-pavilion" id="account-cakes">
        <nav aria-label="Mochi Cakes" className="jade-nav">
          <strong className="jade-balance">{account.balance} Cakes</strong>
          <Link href="/account/collection" prefetch={false}>Your Collection</Link>
          <Link href="/perks/rewards" prefetch={false}>Browse rewards</Link>
          <Link href="/perks/how-it-works" prefetch={false}>Earn Cakes</Link>
        </nav>
        <OwnerProfile account={account} request={profileRequest} equip={async (slot, rewardId) => {
          const result = await request({ operation: "equip", slot, rewardId, requestId: crypto.randomUUID() });
          if (result.status === "ok" || result.status === "session-required") setInitial(result);
          if (result.status !== "ok") throw new Error("Equipment unavailable");
        }} />
      </section>;
    }
    const rewards = Object.values(account.equipped).map(id => catalogueById.get(id))
      .filter(item => item !== undefined);
    return (
      <section className="jade-pavilion" aria-label="Your Mochi Cakes profile">
        <ProfileSample tone="compact" name={account.displayName} rewards={rewards} />
        <Link href="/account/collection" className="jade-link">Manage your collection</Link>
      </section>
    );
  }
  if (!initial) return <main id="main" className="jade-pavilion" role="status">Checking membership…</main>;
  return <JadePavilionExperience view={view} initial={initial} memberRequest={request} profileRequest={profileRequest}
    contributionRequest={contributionRequest} refreshWallet={() => request({ operation: "read" })} />;
}
