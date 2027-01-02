"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { EquipmentSlot } from "@/lib/jade-pavilion/types";
import { profileLink, validDraft, type ProfileView, type ProfileDraft } from "@/lib/jade-pavilion/profile";
import { catalogueById, jadeCatalogue } from "@/lib/member-perks/jade-catalogue";
import { fitsSlot, previewEquipment } from "@/lib/member-perks/jade-expansion";
import { normalizeMemberSocialLinkUrl } from "@/lib/member-social-links/profile-links-core";
import { equipmentSlots } from "./RewardArtwork";
import { ProfileSample } from "./JadeProfilePreview";

export type { ProfileView, ProfileDraft };

type ProfileOwner = {
  sharing: boolean;
  fields: readonly string[];
  link?: string;
  save: (draft: ProfileDraft) => Promise<void>;
  equip?: (slot: EquipmentSlot, rewardId: string | null) => Promise<void>;
  owned?: readonly string[];
  sample?: boolean;
  busy?: boolean;
};

type ProfileControls = {
  profile: ProfileView;
  owner: ProfileOwner;
  pending: boolean;
  setPending: (pending: boolean) => void;
};

const optionalFields = [
  ["bio", "Bio"],
  ["links", "Profile links"],
  ["equipped", "Equipped artwork"],
  ["achievements", "Achievements"],
  ["gallery", "Gallery spotlight"],
] as const;

function safeLinks(links: ProfileView["links"]) {
  return (links ?? []).flatMap(({ label, url }) => {
    try {
      const href = normalizeMemberSocialLinkUrl("custom", url);
      return [{ label, href, host: new URL(href).hostname }];
    } catch {
      return [];
    }
  });
}

function ProfileDisplay({ profile, heading, sample }: { profile: ProfileView; heading: string; sample?: boolean }) {
  const links = safeLinks(profile.links);
  const rewards = Object.values(profile.equipped ?? {}).map(id => catalogueById.get(id))
    .filter(item => item !== undefined);
  const badge = rewards.find(item => item.slot === "badge");
  return (
    <div className="jade-member-display">
      <ProfileSample tone="dark" name={profile.alias} rewards={rewards} heading={heading} />
      <div className="jade-member-info">
        <p className="jade-member-status">
          <span>{sample ? "Sample member" : "Verified guild member"}</span>
          {profile.rank && <span className="jade-rank">{profile.rank}</span>}
          {badge && <span className="jade-earned">{badge.name}</span>}
        </p>
        {profile.bio && <p className="jade-member-bio">{profile.bio}</p>}
        {rewards.length > 0 && <details className="jade-composer">
          <summary>Equipped artwork ({rewards.length})</summary>
          <dl className="jade-wardrobe">
            {rewards.map(item => <div key={item.id}>
              <dt>{equipmentSlots.find(option => option.slot === item.slot)?.label}</dt>
              <dd>{item.name}</dd>
            </div>)}
          </dl>
        </details>}
        {profile.gallery && <section>
          <h3>Gallery spotlight</h3>
          <p>{profile.gallery}</p>
          {!sample && <Link className="jade-link" href="/gallery">Open the guild gallery</Link>}
        </section>}
        {!!profile.achievements?.length && <section>
          <h3>Achievements</h3>
          <ul className="jade-achievements">{profile.achievements.map(achievement => <li key={achievement}>{achievement}</li>)}</ul>
        </section>}
        {links.length > 0 && <section>
          <h3>Profile links</h3>
          <ul>{links.map(({ label, href, host }) => <li key={href}>
            <a href={href} className="jade-link" rel="noreferrer noopener">{label} · {host}</a>
          </li>)}</ul>
        </section>}
      </div>
    </div>
  );
}

function EquipmentControls({ profile, owner, pending, setPending }: ProfileControls) {
  const source = useRef<HTMLSelectElement>(null);
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState<{ slot: EquipmentSlot; value: string } | null>(null);
  const slots = [...equipmentSlots, { slot: "sticker-2", label: "Sticker 2" }, { slot: "sticker-3", label: "Sticker 3" }] as const;
  const owned = new Set(owner.owned);
  const choices = jadeCatalogue.filter(item => owned.has(item.id));

  const preview = choice ? previewEquipment(profile.equipped ?? {}, choice.slot, choice.value) : null;

  function clearPreview() {
    setChoice(null);
    requestAnimationFrame(() => source.current?.focus());
  }

  async function change(slot: EquipmentSlot, value: string) {
    if (!owner.equip || pending || owner.busy) return;
    setPending(true);
    setNotice("");
    try {
      await owner.equip(slot, value || null);
      clearPreview();
      setNotice(value ? "Reward equipped." : "Reward removed.");
    } catch {
      setNotice("Your equipment could not be changed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="jade-composer">
      <summary>Equip rewards</summary>
      <p>Preview one change at a time. Lotus Hello fills all three sticker spaces.</p>
      <div className="jade-fields jade-composer-fields">
        {slots.map(({ slot, label }) => {
          const options = choices.filter(item => fitsSlot(slot, item));
          if (!options.length) return null;
          return <label key={slot}>{label}
            <select disabled={pending || owner.busy} value={preview ? preview[slot] ?? "" : profile.equipped?.[slot] ?? ""}
              onChange={event => {
                const value = event.target.value;
                source.current = event.currentTarget;
                setNotice("");
                setChoice(value === (profile.equipped?.[slot] ?? "") ? null : { slot, value });
              }}>
              <option value="">Remove</option>
              {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>;
        })}
      </div>
      {preview && choice && <>
        <ProfileSample tone="dark" name={profile.alias} heading="Preview only"
          rewards={Object.values(preview).flatMap(id => catalogueById.get(id) ?? [])} />
        <div className="jade-actions">
          <button type="button" disabled={pending || owner.busy} onClick={() => void change(choice.slot, choice.value)}>
            {choice.value ? "Equip " + catalogueById.get(choice.value)?.name : "Confirm removal"}
          </button>
          <button className="jade-secondary" type="button" disabled={pending} onClick={clearPreview}>Cancel</button>
        </div>
      </>}
      <p role="status">{notice}</p>
    </details>
  );
}

function ProfileEditor({ profile, owner, pending, setPending, onClose }: ProfileControls & { onClose: () => void }) {
  const [alias, setAlias] = useState(profile.alias);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [fields, setFields] = useState<readonly string[]>(owner.fields);
  const [sharing, setSharing] = useState(owner.sharing);
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (discard) keep.current?.focus();
    else firstField.current?.focus();
  }, [discard]);
  const id = useId();
  const available = {
    bio: Boolean(bio.trim()),
    links: safeLinks(profile.links).length > 0,
    equipped: Object.values(profile.equipped ?? {}).some(value => value && catalogueById.has(value)),
    achievements: Boolean(profile.achievements?.length),
    gallery: Boolean(profile.gallery),
  };
  const selected = optionalFields.filter(([key]) => available[key] && fields.includes(key)).map(([key]) => key);
  const draft: ProfileDraft = { alias: alias.trim().normalize("NFC"), bio: bio.trim(), sharing, fields: sharing ? selected : [] };
  const shared: ProfileView = {
    alias: draft.alias,
    bio: selected.includes("bio") ? draft.bio : undefined,
    links: selected.includes("links") ? profile.links : undefined,
    equipped: selected.includes("equipped") ? profile.equipped : undefined,
    gallery: selected.includes("gallery") ? profile.gallery : undefined,
    achievements: selected.includes("achievements") ? profile.achievements : undefined,
  };

  function cancel() {
    if (pending || owner.busy) return;
    if (alias === profile.alias && bio === (profile.bio ?? "") && sharing === owner.sharing &&
      JSON.stringify(fields) === JSON.stringify(owner.fields)) onClose();
    else setDiscard(!discard);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || owner.busy || discard) return;
    if (!validDraft(draft)) {
      setError("Use 2 to 40 characters for your alias. Keep your bio to 1,000 characters without links or contact details.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await owner.save(draft);
      onClose();
    } catch (error) {
      setError(error instanceof Error && error.message === "Profile changed"
        ? "Your profile or links changed. Refresh and review your sharing choices before saving."
        : "Your changes could not be saved. Check your alias and bio, then try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="jade-member-form" onSubmit={submit} onKeyDown={event => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        cancel();
      }
    }}>
      <h3>Edit profile</h3>
      <label>Display alias
        <input ref={firstField} type="text" autoComplete="off" required minLength={2} maxLength={40}
          aria-describedby={id + "-help"} value={alias}
          onChange={event => setAlias(event.target.value)} disabled={pending || owner.busy} />
      </label>
      <label>Bio
        <textarea rows={4} maxLength={1000} value={bio} disabled={pending || owner.busy}
          aria-describedby={id + "-help " + id + "-length"}
          onChange={event => setBio(event.target.value)} />
      </label>
      <p id={id + "-length"}>{bio.length} / 1,000</p>
      <p id={id + "-help"}>Use a guild alias. Leave personal contact details and account identifiers out of your bio.</p>
      <fieldset disabled={pending || owner.busy}>
        <legend>Sharing</legend>
        <label className="jade-check">
          <input type="checkbox" checked={sharing} onChange={event => {
            setSharing(event.target.checked);
            if (!event.target.checked) setFields([]);
          }}
            aria-describedby={id} />
          {owner.sample ? "Show a shared preview in this browser" : "Share with verified guild members"}
        </label>
        <p id={id}>{owner.sample
          ? "Only this browser can open your sample profile."
          : "Only verified active guild members with your link can see your alias and the fields you select."}</p>
        {sharing && <>
          <p>Your alias is always included. Choose what else to show.</p>
          {optionalFields.map(([key, label]) => available[key] && (
            <label className="jade-check" key={key}>
              <input type="checkbox" checked={selected.includes(key)}
                onChange={event => setFields(event.target.checked ? [...fields, key] : fields.filter(value => value !== key))} />
              {label}{key === "gallery" && <> · {profile.gallery}</>}
            </label>
          ))}
        </>}
      </fieldset>
      <ProfileDisplay sample={owner.sample} profile={sharing ? shared : { ...profile, alias: draft.alias, bio: draft.bio }}
        heading={sharing ? "Shared preview" : "Private preview"} />
      {error && <p role="alert">{error}</p>}
      <div className="jade-actions">
        <button type="submit" disabled={pending || owner.busy || discard}>{sharing ? "Save and share" : "Save privately"}</button>
        <button type="button" className="jade-secondary" disabled={pending || owner.busy || discard} onClick={cancel}>Cancel</button>
        {discard && <div role="group" aria-label="Unsaved profile">
          <p>Discard your unsaved changes?</p>
          <button type="button" disabled={pending || owner.busy} ref={keep} onClick={() => setDiscard(false)}>Keep editing</button>
          <button type="button" disabled={pending || owner.busy} onClick={onClose}>Discard changes</button>
        </div>}
      </div>
    </form>
  );
}

export function MemberProfileCard({ profile, owner, sample }: { profile: ProfileView; owner?: ProfileOwner; sample?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const edit = useRef<HTMLButtonElement>(null);
  const editorId = useId();
  const [motion, setMotion] = useState(false);
  const linkId = owner?.link?.split("#").pop();
  const href = linkId && profileLink.test(linkId) ? "/account/profile#" + linkId : undefined;

  function closeEditor() {
    setEditing(false);
    requestAnimationFrame(() => edit.current?.focus());
  }

  async function withdraw() {
    if (!owner || pending || owner.busy) return;
    setPending(true);
    setNotice("");
    try {
      await owner.save({ alias: profile.alias, bio: profile.bio ?? "", fields: [], sharing: false });
      setNotice("Sharing stopped. Your profile is private.");
      closeEditor();
    } catch {
      setNotice("Sharing could not be stopped. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="jade-pavilion jade-member-card" data-motion-off={!motion || undefined}
      aria-label={owner ? "Your Mochi Cakes profile" : "Shared guild profile"}>
      <h2>{owner ? "Your profile" : "Guild profile"}</h2>
      <ProfileDisplay profile={profile} sample={owner?.sample ?? sample} heading={owner ? "Your appearance" : "Member appearance"} />
      {profile.equipped?.effect && <label className="jade-check">
        <input type="checkbox" checked={motion} onChange={event => setMotion(event.target.checked)} />
        Animate name effects
      </label>}
      {owner && <>
        <p>{owner.sharing ? owner.sample ? "Shared preview available in this browser." : "Shared with verified guild members who have your link." : "Private · Only you can see this profile."}</p>
        <div className="jade-actions">
          <button type="button" ref={edit} disabled={pending || owner.busy} aria-expanded={editing}
            aria-controls={editing ? editorId : undefined}
            onClick={() => {
              setNotice("");
              if (editing) document.getElementById(editorId)?.querySelector("input")?.focus();
              else setEditing(true);
            }}>Edit profile</button>
          {owner.sharing && <button type="button" className="jade-secondary" disabled={pending || owner.busy}
            onClick={() => void withdraw()}>Stop sharing</button>}
          {owner.sharing && href && <Link className="jade-link" href={href} prefetch={false}>
            {owner.sample ? "Open the shared preview in this browser" : "View shared profile"}
          </Link>}
          {owner.sharing && href && !owner.sample && <button type="button" className="jade-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
                setNotice("Profile link copied.");
              } catch {
                setNotice("Open the shared profile and copy the link from your browser.");
              }
            }}>Copy profile link</button>}
          <Link href="/account/collection" className="jade-link" prefetch={false}>Manage your collection</Link>
        </div>
        <p role="status">{notice}</p>
        {editing && <div id={editorId}>
          <ProfileEditor profile={profile} owner={owner} pending={pending} setPending={setPending} onClose={closeEditor} />
        </div>}
        {owner.equip && !!owner.owned?.length && <EquipmentControls profile={profile} owner={owner}
          pending={pending} setPending={setPending} />}
      </>}
    </section>
  );
}
