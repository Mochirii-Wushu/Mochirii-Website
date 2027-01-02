"use client";

import { useMemberWords } from "./member-words";
import { Phrase } from "@/components/locale/Locale";
import { PilotRules } from "./PilotRules";
import { CakesHistory, CakesSummary } from "./CakesSummary";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useRef, useState, useTransition } from "react";
import {
  exerciseContribution,
  readJadePavilion,
  redeemJadePavilionReward,
  resetJadePavilionFixtureSession,
  setJadePavilionDisplayConsent,
  setJadePavilionEquipment,
  startJadePavilionFixture,
} from "@/lib/jade-pavilion/actions";
import type { JadeAccount, JadeMutation, JadePavilionResult } from "@/lib/jade-pavilion/types";
import { catalogueById, jadeCakesMark, jadeCatalogue } from "@/lib/member-perks/jade-catalogue";
import { bundleById, collectionSets, missingOffers, reviewBundles, rewardSlot } from "@/lib/member-perks/jade-expansion";
import { ProfileSample, ProfileTryOn } from "./JadeProfilePreview";
import { Artwork, RewardPreview } from "./RewardArtwork";
import { rewardState } from "@/lib/member-perks/reward-filter";
import { fullIndex } from "@/lib/member-perks/catalogue-index";
import { artworkUrl, cakeCount, Catalogue, notifyReview, useReviewSession, OfferCard, pages, Price, RewardMeta, useRewardFilters } from "./RewardCatalogue";
import { useMotionOff, setMotion } from "./motion";
import type { ProfileRequest } from "./ProfileAccess";
import type { ContributionAction, ContributionResult } from "./Contributions";
import { sampleActors, sampleKeys } from "@/lib/jade-pavilion/contribution-sample";

const AccountSetup = dynamic(() => import("./AccountSetup").then((module) => module.AccountSetup));
const Contributions = dynamic(() => import("./Contributions").then((module) => module.Contributions));

export type JadePavilionView =
  | { page: "hub" | "rewards" | "collection" | "how-it-works" }
  | { page: "detail"; rewardId: string; fontNotice?: string };

type Reward = (typeof jadeCatalogue)[number];
type Bundle = (typeof reviewBundles)[number];
type Offer = Reward | Bundle;
function itemsIn(offer: Offer) {
  return "members" in offer ? offer.members.map((item) => catalogueById.get(item.id)!) : [offer];
}

const failureCopy = {
  disabled: "Collection changes are unavailable.",
  "session-required": "Open a sample profile to continue.",
  invalid: "Choose another reward or try again.",
  insufficient: "You do not have enough Cakes for this reward.",
  "not-owned": "Add this reward to your collection before equipping it.",
  conflict: "Your collection changed. Check the reward and try again.",
  unavailable: "Your collection could not be loaded. Try again.",
};

type Run = (action: JadeMutation | (() => Promise<JadePavilionResult>), message: string, signOut?: boolean) => void;

function RewardDetail({ reward, account, readOnly, pending, run, member }: {
  reward: Offer; account: JadeAccount | null; readOnly: boolean; pending: boolean; run: Run; member: boolean;
}) {
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const review = useRef<HTMLButtonElement>(null);
  const bundle = "members" in reward;
  const items = itemsIn(reward);
  const missing = missingOffers(reward.id, account?.owned ?? []) ?? [];
  const cost = missing.reduce((sum, item) => sum + item.cost, 0);
  const owned = missing.length === 0;
  const needed = account ? cost - account.balance : 0;
  const equipped = rewardState(account, reward) === "Equipped";
  const slot = !bundle && account ? rewardSlot(account.equipped, reward) : undefined;
  const canRedeem = !readOnly && account && !owned && needed <= 0;
  const dismiss = () => {
    setConfirmation(null);
    requestAnimationFrame(() => review.current?.focus());
  };
  return (
    <>
      <div className="jade-detail-top">
        <section className="jade-surface" aria-labelledby="jade-includes">
          <h2 id="jade-includes">{bundle ? "Included rewards" : "Reward preview"}</h2>
          <RewardMeta reward={reward} account={account} />
          <ul className="jade-art-list">{items.map((item) => {
            const wide = item.slot === "banner" || item.slot === "row" || item.slot === "plate" || (item.slot === "nameplate" && Boolean(item.set));
            return (
              <li key={item.id} className={wide ? "jade-wide-art" : undefined}>
                {item.art.length ? item.art.map((art) => (
                  <Artwork key={art.name} art={art} width={art.crop === "square" ? 144 : wide ? 480 : 96} />
                )) : <RewardPreview reward={item} />}
                {bundle ? <Link prefetch={false} href={artworkUrl(item)}>{item.name}</Link> : <span>{item.name}</span>}
                {bundle && <span>{account?.owned.includes(item.id) ? "Owned" : item.cost + " Cakes"}</span>}
              </li>
            );
          })}</ul>
        </section>
        <ProfileTryOn account={account} featured={bundle ? undefined : reward} set={bundle ? items : undefined} />
        <section className="jade-surface jade-detail-redemption" aria-labelledby="jade-redeem">
          <h2 id="jade-redeem">{owned ? "In your collection" : readOnly ? "Reward cost" : "Redeem this reward"}</h2>
          {!owned && <Price amount={cost} mark={jadeCakesMark} />}
          {bundle && !owned && <p>Only the {missing.length === 1 ? "remaining piece counts" : `${missing.length} remaining pieces count`} towards the cost.</p>}
          <p>{equipped ? "Equipped on your profile." : owned ? "You own this reward."
            : readOnly ? "Redemption is unavailable. You can still preview this reward."
            : account ? `Your balance is ${cakeCount(account.balance)}.` : member ? <><Link href="/auth">Sign in</Link> with a verified guild account to redeem rewards.</> : "Open a sample profile to redeem this reward."}</p>
          {account && !owned && needed > 0 && <p className="jade-locked">Locked · You need {needed} more {needed === 1 ? "Cake" : "Cakes"} to redeem this reward.</p>}
          {canRedeem && <button type="button" ref={review} disabled={pending} aria-expanded={Boolean(confirmation)}
            aria-controls={confirmation ? "jade-confirmation" : undefined}
            onClick={() => {
              if (confirmation) dismiss();
              else setConfirmation(crypto.randomUUID());
            }}>Review redemption</button>}
          {confirmation && canRedeem && (
            <div id="jade-confirmation" className="jade-confirmation" role="group" aria-label="Review redemption"
              onKeyDown={(event) => { if (event.key === "Escape" && !pending) dismiss(); }}>
              <p>{cost === 0 ? `Add ${reward.name} for free.` : `Redeem ${reward.name} for ${cost} Cakes. Your balance will be ${cakeCount(account.balance - cost)}.`}</p>
              <div className="jade-actions">
                <button type="button" disabled={pending} onClick={() => {
                  run({ operation: "redeem", rewardId: reward.id, requestId: confirmation }, `${reward.name} is in your collection.`);
                }}>Confirm redemption</button>
                <button type="button" className="jade-secondary" disabled={pending} onClick={dismiss}>Cancel</button>
              </div>
            </div>
          )}
          {owned && !readOnly && slot && account && <div className="jade-actions">
            <button type="button" disabled={pending}
              onClick={() => run({ operation: "equip", slot, rewardId: equipped ? null : reward.id, requestId: crypto.randomUUID() },
                equipped ? `${reward.name} removed.` : `${reward.name} equipped.`)}>
              {equipped ? "Remove" : "Equip"} {reward.name}
            </button>
            {!equipped && (account.equipped[slot] || reward.id === "lotus-hello" || (slot.startsWith("sticker") && account.equipped.sticker === "lotus-hello")) &&
              <span>{reward.id === "lotus-hello" ? "Uses all three sticker spaces." : "Replaces the item in this space."}</span>}
          </div>}
          <div className="jade-actions">
            <Link className="jade-link" href="/account/collection" prefetch={false}>Your Collection</Link>
            <Link className="jade-link" href="/perks/rewards" prefetch={false}>Browse rewards</Link>
          </div>
        </section>
      </div>
    </>
  );
}

function Collection({ result, pending, run, member, profileRequest }: {
  result: JadePavilionResult; pending: boolean; run: Run; member: boolean; profileRequest?: ProfileRequest;
}) {
  const [persona, setPersona] = useState("");
  if (result.status !== "ok") {
    if (member && result.status === "session-required") {
      return <p className="jade-surface"><Link href="/auth">Sign in</Link> with a verified guild account to see your collection.</p>;
    }
    if (result.status === "disabled") {
      return <p className="jade-surface">Your collection is unavailable. <Link href="/perks/rewards" prefetch={false}>Preview rewards</Link></p>;
    }
    if (result.status !== "session-required") return <p className="jade-surface">Your collection is unavailable. Refresh to try again.</p>;
    return (
      <section className="jade-surface" aria-labelledby="jade-session">
        <h2 id="jade-session">Choose a sample profile</h2>
        <p>Earn, redeem and equip rewards on a sample profile. Changes stay here and do not affect your guild account.</p>
        <div className="jade-fields">
          <div className="jade-select-field">
            <label htmlFor="jade-sample-member">Sample profile</label>
            <select id="jade-sample-member" value={persona} onChange={(event) => setPersona(event.target.value)}>
              <option value="">Select a profile</option>
              <option value="river-lantern">River Lantern</option>
              <option value="willow-cloud">Willow Cloud</option>
              <option value="plum-blossom">Plum Blossom</option>
            </select>
          </div>
          <button type="button" disabled={!persona || pending} onClick={() => run(() => startJadePavilionFixture(persona), "Sample profile opened.")}>Open profile</button>
        </div>
      </section>
    );
  }
  return <OwnerCollection key={result.account.persona} account={result.account} pending={pending} run={run} profileRequest={profileRequest} />;
}

function OwnerCollection({ account, pending, run, profileRequest }: {
  account: JadeAccount; pending: boolean; run: Run; profileRequest?: ProfileRequest;
}) {
  const words = useMemberWords();
  const [consent, setConsent] = useState(account.publicDisplay);
  const owned = jadeCatalogue.filter((reward) => account.owned.includes(reward.id));
  const equipped = owned.filter((reward) => Object.values(account.equipped).includes(reward.id));
  const { visible: offers, controls, list, total, showMore } = useRewardFilters(account, fullIndex, true);
  const visible = offers.filter((reward): reward is Reward => "slot" in reward);
  const stickerCount = equipped.reduce((total, item) => total + (item.slot === "sticker" ? item.art.length : 0), 0);
  return (
    <>
      <section className="jade-surface jade-session-summary" aria-labelledby="jade-owner">
        <div>
          <h2 id="jade-owner">{account.displayName}</h2>
          <p>{owned.length} owned · {equipped.length} equipped · {stickerCount}/3 stickers</p>
          <p>{account.persona ? "Sample balance" : "Your balance"} <strong className="jade-balance">{cakeCount(account.balance)}</strong></p>
        </div>
        {account.persona && <button type="button" className="jade-secondary" disabled={pending}
          onClick={() => run(resetJadePavilionFixtureSession, "Sample profile closed.", true)}>Close profile</button>}
      </section>
      <div className="jade-actions">
        <a className="jade-link" href="#jade-owned">Equip rewards</a>
        {account.persona || profileRequest
          ? <Link href="/account/profile" className="jade-link" prefetch={false}><Phrase id="Profile" /></Link>
          : <a className="jade-link" href="#wardrobe-profile">Profile &amp; privacy</a>}
        <a className="jade-link" href="#jade-ledger">{words("Cakes history")}</a>
        <Link className="jade-link" href="/perks/how-it-works" prefetch={false}>Earn Mochi Cakes and review contributions</Link>
      </div>
      <section className="jade-section" aria-labelledby="jade-owned">
        <h2 id="jade-owned">Owned rewards</h2>
        {equipped.length > 0 && <ProfileSample tone="dark" name={account.displayName} rewards={equipped} heading="Wearing now" />}
        {owned.length > 0 && <p>Remove an equipped reward to restore that slot’s default appearance.</p>}
        {owned.length > 0 && <>
          {controls}
          <p role="status">{visible.length} of {owned.length} owned · {stickerCount}/3 stickers{visible.length < total && ` · ${total} matching rewards`}</p>
        </>}
        {visible.length ? (
          <ul ref={list} className="jade-equipped-list">
            {visible.map((reward) => {
              const wearing = equipped.includes(reward);
              const slot = rewardSlot(account.equipped, reward);
              return <li key={reward.id} className="jade-surface" data-equipped={wearing || undefined}>
                <div className="jade-mini-art" data-slot={reward.slot}><RewardPreview reward={reward} decorative showcase /></div>
                <div>
                  <Link href={artworkUrl(reward)} prefetch={false}>{reward.name}</Link>
                  <RewardMeta reward={reward} account={account} />
                  <p className="jade-owned">{wearing ? "Equipped" : "Owned"}</p>
                  {reward.slot === "sticker" && !wearing && stickerCount > 0 && (reward.id === "lotus-hello" || stickerCount === 3) &&
                    <p>Replaces {reward.id === "lotus-hello" ? "the current stickers" : account.equipped.sticker === "lotus-hello" ? "Lotus Hello" : "the first sticker"}.</p>}
                </div>
                <button type="button" className="jade-secondary" disabled={pending} onClick={() => run(
                  { operation: "equip", slot, rewardId: wearing ? null : reward.id, requestId: crypto.randomUUID() },
                  wearing ? `${reward.name} removed.` : `${reward.name} equipped.`,
                )}>{wearing ? "Remove" : "Equip"} {reward.name}</button>
              </li>;
            })}
          </ul>
        ) : owned.length ? <p>No rewards match. Try another name or clear the filters.</p> : <p>Your collection is empty. Start with <Link href="/perks/rewards/tea-toast" prefetch={false}>Tea Toast</Link>, a free sticker.</p>}
        {showMore}
      </section>
      {!account.persona && !profileRequest && <div id="wardrobe-profile">
      <section className="jade-surface jade-section" aria-labelledby="jade-display">
        <h2 id="jade-display">Profile display</h2>
        <p>{account.persona ? "Your changes stay on this sample profile." : "Your rewards are private. Choose whether to share your equipped artwork if profile sharing becomes available."}</p>
        <div className="jade-actions">
          <label className="jade-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> {account.persona ? "Show equipped art on my sample profile" : "Allow my equipped artwork to appear on my profile"}</label>
          <button type="button" disabled={pending || consent === account.publicDisplay} onClick={() => run(
            { operation: "consent", enabled: consent, requestId: crypto.randomUUID() }, "Display preference saved.",
          )}>Save display preference</button>
        </div>
        <div className="jade-samples">
          <ProfileSample tone="light" name={account.displayName} rewards={equipped} />
          <ProfileSample tone="dark" name={account.displayName} rewards={account.publicDisplay ? equipped : []} />
          <ProfileSample tone="compact" name={account.displayName} rewards={account.publicDisplay ? equipped : []} />
        </div>
      </section>
      </div>}
      <CakesHistory account={account} />
    </>
  );
}

function SampleContributions({ onChange }: { onChange: () => void }) {
  const [actor, setActor] = useState<keyof typeof sampleActors>("registrar");
  const request = useCallback((action: ContributionAction) => exerciseContribution(actor, action), [actor]);
  return <>
    <div className="jade-surface jade-fields">
      <label>Sample role
        <select value={actor} onChange={event => setActor(event.target.value as keyof typeof sampleActors)}>
          {Object.entries(sampleActors).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p>Try one contribution per sample profile. Switch roles to follow it from registration to review.
        Close the profile in Your Collection to start over.</p>
    </div>
    <Contributions key={actor} sample sampleKeys={sampleKeys} request={request} onChange={onChange} />
  </>;
}

export function JadePavilionExperience({ view, initial, memberRequest, profileRequest, contributionRequest, refreshWallet }: {
  contributionRequest?: (action: ContributionAction) => Promise<ContributionResult>;
  refreshWallet?: () => Promise<JadePavilionResult>;
  view: JadePavilionView; initial: JadePavilionResult; profileRequest?: ProfileRequest;
  memberRequest?: (action: JadeMutation) => Promise<JadePavilionResult>;
}) {
  const words = useMemberWords();
  const [snapshot, setSnapshot] = useState<JadePavilionResult | null>(null);
  const [message, setMessage] = useState("");
  const announcement = useRef<HTMLDivElement>(null);
  const [pending, transition] = useTransition();
  const motionOff = useMotionOff();
  const result = snapshot ?? initial;
  const account = result.status === "ok" ? result.account : null;
  useReviewSession(!memberRequest);
  const detail = view.page === "detail" ? catalogueById.get(view.rewardId) ?? bundleById.get(view.rewardId) : undefined;
  const title = detail?.name ?? {
    hub: "Jade Pavilion", rewards: "Rewards", collection: "Your Collection",
    "how-it-works": "Earn Mochi Cakes", detail: "Reward details",
  }[view.page];
  const run: Run = (action, success, signOut = false) => {
    setMessage("");
    transition(async () => {
      try {
        const next = typeof action === "function" ? await action()
          : memberRequest ? await memberRequest(action)
          : action.operation === "redeem" ? await redeemJadePavilionReward(action)
          : action.operation === "equip" ? await setJadePavilionEquipment(action)
          : await setJadePavilionDisplayConsent(action);
        if (!memberRequest && (next.status === "ok" || signOut)) notifyReview();
        if (next.status === "ok") {
          setSnapshot(next);
          setMessage(success);
        } else {
          if (next.status === "session-required" || (memberRequest && next.status === "unavailable")) setSnapshot(next);
          setMessage(signOut && next.status === "session-required" ? success : memberRequest && next.status === "session-required" ? "Sign in with a verified guild account." : failureCopy[next.status]);
        }
      } catch {
        if (memberRequest) setSnapshot({ status: "unavailable" });
        setMessage(failureCopy.unavailable);
      }
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) announcement.current?.focus({ preventScroll: true });
      });
    });
  };
  return (
    <main id="main" className="jade-pavilion" data-view={view.page} data-motion-off={motionOff || undefined}>
      <div className="jade-wrap">
        <nav className="jade-nav" aria-label="Jade Pavilion">
          {pages.map(([href, label, page]) => <Link key={href} href={href} prefetch={false}
            aria-current={view.page === page ? "page" : detail && page === "rewards" ? "location" : undefined}><Phrase id={label} /></Link>)}
          {account?.reviewMember && <Link href="/pilot" target="_top" prefetch={false}>Earning and privacy</Link>}
        </nav>
        <header className="jade-heading">
          <p className="jade-kicker">Mochi Cakes{account?.persona ? ` · ${account.displayName} · Sample profile` : ""}</p>
          <h1>{detail ? title : <Phrase id={title} />}</h1>
          {view.page === "hub" && <p>Choose a banner, frame your avatar and add up to three stickers to your guild profile.</p>}
          {account && view.page === "hub" && <p className="jade-balance">{cakeCount(account.balance)}</p>}
          {detail && <><p>{"members" in detail ? detail.members.length + " pieces. Try the full set or explore each item." : detail.description}</p><div className="jade-actions">
            <a href="#jade-try-on" className="jade-primary">Try it on</a>
            <a href="#jade-redeem" className="jade-link">{account && rewardState(account, detail) ? "View ownership" : "Check cost"}</a>
          </div></>}
          {memberRequest && !account && view.page !== "collection" && view.page !== "detail" && <p>{result.status === "session-required"
            ? <><Link href="/auth">Sign in</Link> with a verified guild account to {view.page === "how-it-works" ? "see your balance and earning progress." : "open Your Collection."}</>
            : "Your collection is unavailable. Refresh to try again."}</p>}
          {!memberRequest && !account && view.page !== "collection" && <p>{result.status === "disabled"
            ? "You can preview rewards. Earning and redemption are unavailable."
            : <>Try earning and redeeming Cakes with a <Link href="/account/collection" prefetch={false}>sample profile</Link>.</>}</p>}
          <label className="jade-check jade-motion"><input type="checkbox" checked={motionOff} onChange={(event) => setMotion(event.target.checked)} /> Reduce visual effects</label>
        </header>
        <div role="status" className="jade-status" ref={announcement} tabIndex={-1}>{pending ? "Saving…" : message}</div>
        {view.page === "hub" && <section aria-labelledby="jade-launch">
          <div className="jade-actions">
            <Link href="/perks/rewards" className="jade-primary" prefetch={false}>Browse rewards</Link>
            <Link href="/perks/how-it-works" className="jade-link" prefetch={false}>Earn Mochi Cakes</Link>
            <Link href="#jade-profile-border" className="jade-link">Preview your profile</Link>
          </div>
          <h2 id="jade-launch">Starter rewards</h2>
          <ul className="jade-grid">{jadeCatalogue.slice(0, 4).map((reward) => <OfferCard index={fullIndex} key={reward.id} reward={reward} account={account} />)}</ul>
        </section>}
        {view.page === "hub" && <section className="jade-section" aria-labelledby="jade-featured">
          <h2 id="jade-featured">Featured bundles</h2>
          <ul className="jade-grid">{collectionSets.map((bundle) => <OfferCard index={fullIndex} key={bundle.id} reward={bundle} account={account} />)}</ul>
        </section>}
        {view.page === "hub" && <ProfileTryOn account={account} />}
        {view.page === "rewards" && <Catalogue account={account} initial={fullIndex} />}
        {detail && <RewardDetail key={detail.id} reward={detail} account={account} readOnly={result.status === "disabled"} member={Boolean(memberRequest)} pending={pending} run={run} />}
        {view.page === "detail" && view.fontNotice && <details className="jade-composer">
          <summary>{words("Font license")}</summary>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{view.fontNotice}</p>
        </details>}
        {view.page === "collection" && <Collection result={result} pending={pending} run={run} member={Boolean(memberRequest)} profileRequest={profileRequest} />}
        {view.page === "how-it-works" && account && <>
          <CakesSummary account={account} hub />
          <AccountSetup key={account.persona} account={account} pending={pending}
            onResult={account.persona || account.reviewMember ? next => { setSnapshot(next); notifyReview(); } : undefined} />
          <div id="contributions">
          {account.reviewMember ? <Link className="jade-link" href="/pilot" target="_top" prefetch={false}>Sign in and review contributions</Link>
            : account.persona ? <SampleContributions onChange={() => run(readJadePavilion, "Balance updated.")} />
            : contributionRequest && refreshWallet ? <Contributions request={contributionRequest}
                onChange={() => run(refreshWallet, "Balance updated.")} />
            : <p>Contribution review is unavailable at the moment.</p>}
          </div>
          <CakesHistory account={account} compact />
        </>}
        {view.page === "how-it-works" && <section className="jade-surface jade-section" aria-labelledby="jade-earn">
          {!account && <>
            <AccountSetup />
            <h2 id="contributions">{words("Contributions")}</h2>
            <Link className="jade-link" href={memberRequest ? "/auth" : "/account/collection"} prefetch={false}>
              {memberRequest ? <Phrase id="Sign in" /> : <Phrase id="Your Collection" />}
            </Link>
          </>}
          <PilotRules />
          <h2 id="jade-earn">Redeem and equip</h2>
          <ol>
            <li>Preview a reward and check its cost. Tea Toast is free.</li>
            <li>Confirm your choice. For bundles, you spend Cakes only on pieces you still need.</li>
            <li>Open Your Collection to equip or remove rewards. Your choices are private by default.</li>
          </ol>
          <p>Mochi Cakes have no cash value and cannot be transferred. Rewards change your guild website profile only. Joining, guides, events, rankings and raffles stay free.</p>
          {!account && <Link href="/perks/rewards" prefetch={false}>Browse rewards</Link>}
        </section>}
      </div>
    </main>
  );
}
