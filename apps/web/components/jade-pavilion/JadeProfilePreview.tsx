import { useState } from "react";
import { Artwork, equipmentSlots, NameSample } from "./RewardArtwork";
import type { EquipmentSlot, JadeAccount } from "@/lib/jade-pavilion/types";
import { catalogueById, jadeCatalogue, type CatalogueItem } from "@/lib/member-perks/jade-catalogue";
import { collectionSets, fitsSlot, previewEquipment, rewardSlot, stickerSlots } from "@/lib/member-perks/jade-expansion";

type JadeCatalogueItem = CatalogueItem;
type Equipment = JadeAccount["equipped"];
type Sample = "light" | "dark" | "compact";

const borders = [
  { id: "default", name: "Default border" },
  { id: "jade", name: "Jade edge" },
  { id: "amber", name: "Lantern inset" },
  { id: "lilac", name: "Lilac double line" },
] as const;
type Border = (typeof borders)[number]["id"];

const captions = { light: "Light profile", dark: "Dark profile", compact: "Compact profile" };

export function ProfileSample({ tone, name, rewards, border = "default", heading }: {
  tone: Sample; name: string; rewards: readonly JadeCatalogueItem[]; border?: Border; heading?: string;
}) {
  const frame = rewards.find((reward) => reward.slot === "frame")?.art[0];
  const badge = rewards.find((reward) => reward.slot === "badge")?.art[0];
  const nameplate = rewards.find((reward) => reward.slot === "nameplate");
  const row = rewards.find((reward) => reward.slot === "row");
  const plate = rewards.find((reward) => reward.slot === "plate");
  const color = rewards.find((reward) => reward.slot === "color");
  const font = rewards.find((reward) => reward.slot === "font");
  const effect = rewards.find((reward) => reward.slot === "effect");
  const banner = rewards.find((reward) => reward.slot === "banner");
  const squareBanner = tone === "compact" ? banner?.art.find((art) => art.crop === "square") : undefined;
  const bannerArt = squareBanner ?? banner?.art[0];
  const panorama = heading ? "(max-width: 48rem) 90vw, 760px" : "(max-width: 42rem) 82vw, 360px";
  // The 16:9 scenery layer stops at 180px high even when the name wraps.
  const rowSizes = heading ? "(max-width: 48rem) max(320px, 90vw), 760px"
    : "(max-width: 42rem) max(320px, 82vw), 360px";

  return (
    <figure className="jade-profile" data-tone={tone} data-preview-border={border === "default" ? undefined : border}>
      <figcaption>{heading ?? captions[tone]}</figcaption>
      <div className="jade-sample-content">
        {bannerArt && <div className="jade-banner" data-square={squareBanner ? "" : undefined}
          style={{ aspectRatio: `${bannerArt.image.width} / ${bannerArt.image.height}` }}>
          <Artwork art={bannerArt} width={tone === "compact" ? 216 : 540}
            sizes={squareBanner ? "216px" : panorama} />
        </div>}
        <div>
          <div className="jade-profile-line" data-row={row ? "" : undefined} data-scenery={row?.set}>
            {row && <div className="jade-row-art"><Artwork art={row.art[0]} decorative width={480} sizes={row?.set ? rowSizes : panorama} cover /></div>}
            <span className="jade-avatar">
              <span className="jade-portrait" aria-hidden="true" />
              {frame && <span className="jade-frame"><Artwork art={frame} sizes={heading ? "112px" : tone === "compact" ? "52px" : "72px"} /></span>}
            </span>
            <span className="jade-profile-name" data-name-style={nameplate?.nameStyle} data-inlay={nameplate?.set}>
              {plate && <span className="jade-plate-art"><Artwork art={plate.art[0]} decorative width={320} /></span>}
              <NameSample name={name} color={color} font={font} effect={effect} />
              {nameplate && <span className="jade-nameplate"><Artwork art={nameplate.art[0]} decorative width={320} /></span>}
            </span>
            {badge && <span className="jade-badge"><Artwork art={badge} sizes="34px" /></span>}
          </div>
          {rewards.flatMap((reward) => reward.slot === "sticker" ? reward.art : []).map((art) => (
            <span className="jade-sticker" key={art.name}><Artwork art={art} sizes="44px" /><span>{art.name}</span></span>
          ))}
        </div>
      </div>
    </figure>
  );
}

export function ProfileTryOn({ account, featured, set }: {
  account?: JadeAccount | null; featured?: JadeCatalogueItem; set?: readonly CatalogueItem[];
}) {
  const [equipment, setEquipment] = useState<Equipment>(() => {
    const next: Equipment = { ...account?.equipped };
    if (set?.some((item) => item.slot === "sticker")) {
      for (const slot of stickerSlots) delete next[slot];
    }
    let position = 0;
    for (const item of set ?? []) {
      const slot = item.slot === "sticker" ? stickerSlots[position++] : item.slot;
      if (slot) next[slot] = item.id;
    }
    return next;
  });
  const [border, setBorder] = useState<Border>("default");
  const selectedItems = Object.values(equipment).map((id) => catalogueById.get(id ?? "")).filter((item) => item !== undefined);
  const applied = Boolean(featured && selectedItems.includes(featured));
  const [sampleName, setSampleName] = useState("");
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState("");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const search = query.trim().normalize("NFC").toLowerCase();
  const options = jadeCatalogue.filter(item =>
    (!series || item.set === series) &&
    (!ownedOnly || !account || account.owned.includes(item.id)) &&
    (!search || item.name.toLowerCase().includes(search)));
  const filtering = Boolean(search || series || (account && ownedOnly));
  const name = sampleName.trim() || account?.displayName || featured?.sample || "River Lantern";

  function selectReward(slot: EquipmentSlot, id: string) {
    setEquipment(current => previewEquipment(current, slot, id));
  }

  function chooseBorder(id: string) {
    setBorder(borders.find((option) => option.id === id)?.id ?? "default");
  }

  const fields = [
    ...equipmentSlots,
    { slot: "sticker-2", label: "Sticker 2" },
    { slot: "sticker-3", label: "Sticker 3" },
  ] as const;

  return (
    <section
      id={featured || set ? "jade-try-on" : "jade-profile-border"}
      className={featured || set ? "jade-surface jade-try-on" : "jade-surface jade-try-on jade-section"}
      aria-labelledby="jade-try-title"
    >
      <h2 id="jade-try-title">Profile try-on</h2>
      {featured && <button type="button" className="jade-secondary" onClick={() => selectReward(rewardSlot(equipment, featured), applied ? "" : featured.id)}>
        {applied ? "Remove artwork" : "Apply artwork"}
      </button>}
      <details className="jade-composer" open={!featured && !set}>
        <summary>Mix and match rewards</summary>
        <p role="status">{filtering && (options.length ? `${options.length} matching rewards. ` : "No rewards match. Clear the filters to see all rewards. ")}{selectedItems.filter((item) => item.slot === "sticker").reduce((n, item) => n + item.art.length, 0)}/3 stickers. Lotus Hello uses all three spaces.</p>
        <div className="jade-fields jade-composer-fields">
          <label>Try a display name
            <input type="text" dir="auto" value={sampleName} maxLength={40} placeholder={name}
              autoComplete="off" onChange={(event) => setSampleName(event.target.value)} />
          </label>
          <label>Search try-on items
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <label>Collection theme
            <select value={series} onChange={event => setSeries(event.target.value)}>
              <option value="">Every collection</option>
              {collectionSets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          {account && <label className="jade-check"><input type="checkbox" checked={ownedOnly}
            onChange={event => setOwnedOnly(event.target.checked)} />Only my rewards</label>}
          {filtering && <button type="button" className="jade-secondary" onClick={() => {
            setQuery(""); setSeries(""); setOwnedOnly(false);
          }}>Clear filters</button>}
        </div>
        <div className="jade-fields jade-composer-fields">
          {fields.map(({ slot, label }) => {
            const choices = options.filter(reward => fitsSlot(slot, reward));
            const current = equipment[slot];
            if (!choices.length && !current) return null;
            return (
              <label key={slot}>{label}
                <select value={equipment[slot] ?? ""} onChange={(event) => selectReward(slot, event.target.value)}>
                  <option value="">None</option>
                  {current && !choices.some(item => item.id === current) && <option value={current}>{catalogueById.get(current)?.name} · In preview</option>}
                  {choices.map((reward) => (
                    <option key={reward.id} value={reward.id}>{reward.name}</option>
                  ))}
                </select>
              </label>
            );
          })}
          <label>Profile border
            <select aria-describedby="jade-border-help" value={border} onChange={(event) => chooseBorder(event.target.value)}>
              {borders.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
        <p id="jade-border-help">Try a border around the whole card. Choose an avatar frame to decorate the portrait.</p>
        <button type="button" className="jade-secondary" onClick={() => {
          setSampleName("");
          setQuery(""); setSeries(""); setOwnedOnly(false);
          setEquipment({});
          setBorder("default");
        }}>Reset preview</button>
        {account && <button type="button" className="jade-secondary" onClick={() => {
          setEquipment({ ...account.equipped });
          setSampleName("");
          setBorder("default");
        }}>Restore worn items</button>}
        <p>Trying on items leaves your profile unchanged. Equip owned pieces in Your Collection.</p>
        <a className="jade-link" href="#jade-outfit">See your preview</a>
      </details>
      <div id="jade-outfit" tabIndex={-1} className="jade-samples">
        <ProfileSample tone="light" name={name} rewards={selectedItems} border={border} />
        <ProfileSample tone="dark" name={name} rewards={selectedItems} border={border} />
        <ProfileSample tone="compact" name={name} rewards={selectedItems} border={border} />
      </div>
    </section>
  );
}
