"use client";

import Link from "next/link";
import { Phrase } from "@/components/locale/Locale";
import { useMemberWords } from "./member-words";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { EquipmentSlot } from "@/lib/jade-pavilion/types";
import { normalizeHandle, privateChanges, profileAddress, validDraft, validHandle,
  type ProfileView, type ProfileDraft, type PrivatePatch, type PrivateDetails, type PrivateFields } from "@/lib/jade-pavilion/profile";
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
  handle?: string;
  save: (draft: ProfileDraft, patch?: PrivatePatch) => Promise<void>;
  privateDetails?: PrivateDetails;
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
  const words = useMemberWords();
  const [alias, setAlias] = useState(profile.alias);
  const [details, setDetails] = useState<PrivateFields | undefined>(owner.privateDetails);
  const privateDirty = details && owner.privateDetails &&
    Object.keys(details).some(key => details[key as keyof PrivateFields] !== owner.privateDetails?.[key as keyof PrivateFields]);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [fields, setFields] = useState<readonly string[]>(owner.fields);
  const [sharing, setSharing] = useState(owner.sharing);
  const [discovery, setDiscovery] = useState(Boolean(owner.handle));
  const [handle, setHandle] = useState(owner.handle ?? "");
  const handleInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (discard) keep.current?.focus();
    else firstField.current?.focus();
  }, [discard]);
  const id = useId();
  const dirty = privateDirty || alias !== profile.alias || bio !== (profile.bio ?? "") || sharing !== owner.sharing ||
    discovery !== Boolean(owner.handle) || handle !== (owner.handle ?? "") ||
    JSON.stringify(fields) !== JSON.stringify(owner.fields);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const available = {
    bio: Boolean(bio.trim()),
    links: safeLinks(profile.links).length > 0,
    equipped: Object.values(profile.equipped ?? {}).some(value => value && catalogueById.has(value)),
    achievements: Boolean(profile.achievements?.length),
    gallery: Boolean(profile.gallery),
  };
  const selected = optionalFields.filter(([key]) => available[key] && fields.includes(key)).map(([key]) => key);
  const draft: ProfileDraft = { alias: alias.trim().normalize("NFC"), bio: bio.trim(), sharing, fields: sharing ? selected : [],
    ...(sharing && discovery ? { handle: normalizeHandle(handle) } : {}) };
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
    if (!dirty) onClose();
    else setDiscard(!discard);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || owner.busy || discard) return;
    if (discovery && !validHandle(draft.handle)) {
      setError("Choose another handle. Avoid reserved names, repeated hyphens and six digits in a row.");
      handleInput.current?.focus();
      return;
    }
    let patch: PrivatePatch | undefined;
    try {
      if (owner.privateDetails && details) patch = privateChanges(owner.privateDetails, details);
    } catch (error) {
      const uid = error instanceof Error && error.message === "gameUid";
      setError(uid ? words("Use digits only") : words("Check account details"));
      const input = document.getElementById(id + (uid ? "-uid" : "-name"));
      const group = input?.closest("details");
      if (group) group.open = true;
      input?.focus();
      return;
    }
    if (!(patch && !profile.alias && !draft.alias && !draft.bio && !draft.sharing) && !validDraft(draft)) {
      setError("Use 2 to 40 characters for your alias. Keep your bio to 1,000 characters without links or contact details.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await owner.save(draft, patch);
      onClose();
    } catch (error) {
      if (error instanceof Error && error.message === "Handle unavailable") {
        setError("This handle is unavailable. Choose another one.");
        handleInput.current?.focus();
      } else setError(error instanceof Error && error.message === "Profile changed"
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
        <input ref={firstField} type="text" autoComplete="off" required={Boolean(profile.alias || bio || sharing || !privateDirty)} minLength={2} maxLength={40}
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
      {details && <fieldset disabled={pending || owner.busy}>
        <legend>{words("Private account details")}</legend>
        {owner.sample && <p>{words("Fictional details only. These fields reset when you leave.")}</p>}
        {owner.privateDetails?.discordHandle && <label>Discord
          <input type="text" readOnly value={owner.privateDetails.discordHandle} />
        </label>}
        <label><Phrase id="WWM UID (optional)" />
          <input type="text" id={id + "-uid"} inputMode="numeric" autoComplete="off" maxLength={40}
            value={details.gameUid} aria-describedby={id + "-uid-hint"}
            onChange={event => setDetails({ ...details, gameUid: event.target.value })} />
        </label>
        <small id={id + "-uid-hint"}><Phrase id="Private and self-reported. Enter digits only. This does not verify your game account." /></small>
        <div className="jade-fields">
          {(["region", "timezone"] as const).map(key => <label key={key}>
            <Phrase id={key === "region" ? "Region" : "Timezone"} />
            <input type="text" maxLength={80} autoComplete="off" value={details[key]}
              onChange={event => setDetails({ ...details, [key]: event.target.value })} />
          </label>)}
        </div>
        <details className="jade-composer">
          <summary>{words("Private name and bio")}</summary>
          <label><Phrase id="Display name" />
            <input type="text" id={id + "-name"} minLength={2} maxLength={40} autoComplete="off"
              value={details.displayName} onChange={event => setDetails({ ...details, displayName: event.target.value })} />
          </label>
          {owner.privateDetails?.privateBio && <label>{words("Private bio")}
            <textarea maxLength={1000} rows={3} value={details.privateBio}
              onChange={event => setDetails({ ...details, privateBio: event.target.value })} />
          </label>}
        </details>
      </fieldset>}
      <fieldset disabled={pending || owner.busy}>
        <legend>Sharing</legend>
        <label className="jade-check">
          <input type="checkbox" checked={sharing} onChange={event => {
            setSharing(event.target.checked);
            if (!event.target.checked) {
              setFields([]);
              setDiscovery(false);
              setHandle("");
            }
          }}
            aria-describedby={id} />
          {owner.sample ? "Show a shared preview in this browser" : "Share with verified guild members"}
        </label>
        <p id={id}>{owner.sample
          ? "Only this browser can open your sample profile."
          : "Verified guild members can open your link. Your profile stays out of search unless you choose a handle."}</p>
        {sharing && <>
          <label className="jade-check">
            <input type="checkbox" checked={discovery} onChange={event => {
              setDiscovery(event.target.checked);
              setHandle("");
              setError("");
            }} />
            {owner.sample ? "Try an exact handle in this browser" : "Let verified members find me by my exact handle"}
          </label>
          {discovery && <>
            <label>Profile handle
              <input type="text" ref={handleInput} value={handle} required maxLength={24}
                autoCapitalize="none" spellCheck={false} autoComplete="off" aria-describedby={id + "-handle"}
                onChange={event => {
                  setHandle(event.target.value);
                  setError("");
                }} />
            </label>
            <p id={id + "-handle"}>Start with a letter. Use 3 to 24 letters (a–z), digits or single hyphens. End with a letter or digit.</p>
            {validHandle(draft.handle) && <p>Profile link · /account/profile#@{draft.handle}</p>}
          </>}
          {owner.handle && owner.handle !== draft.handle && <p>The old handle link will stop working.</p>}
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
  const href = profileAddress(owner?.link, owner?.handle);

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
        <p>{owner.sharing ? owner.sample ? "Shared preview available in this browser." : owner.handle
          ? "Verified guild members can find this profile by its exact handle." : "Shared with verified guild members who have your link."
          : "Private · Only you can see this profile."}</p>
        {owner.sharing && validHandle(owner.handle) && <p>Profile handle · @{owner.handle}</p>}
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
          {owner.sharing && href && <Link className="jade-link" href={href} prefetch={false}
            onNavigate={event => {
              event.preventDefault();
              window.location.hash = href.slice(href.indexOf("#"));
            }}>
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
          <button type="button" className="jade-secondary"
            onClick={() => document.querySelector<HTMLInputElement>("#profile-lookup input")?.focus()}>Find a profile</button>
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
