import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import { scriptFallback } from "@/review-assets/language/fallback";
import type { EquipmentSlot } from "@/lib/jade-pavilion/types";
import type { JadeArt, CatalogueItem } from "@/lib/member-perks/jade-catalogue";

export const equipmentSlots = [
  { slot: "sticker", label: "Sticker", category: "Stickers" },
  { slot: "badge", label: "Badge", category: "Badges" },
  { slot: "frame", label: "Avatar frame", category: "Avatar frames" },
  { slot: "banner", label: "Profile banner", category: "Profile banners" },
  { slot: "nameplate", label: "Nameplate", category: "Nameplates" },
  { slot: "row", label: "Profile row", category: "Profile rows" },
  { slot: "plate", label: "Name background", category: "Name backgrounds" },
  { slot: "color", label: "Name colour", category: "Name colours" },
  { slot: "font", label: "Name font", category: "Name fonts" },
  { slot: "effect", label: "Name effect", category: "Name effects" },
] as const satisfies readonly { slot: EquipmentSlot; label: string; category: string }[];

export function Artwork({ art, decorative = false, width = 96, sizes, cover = false }: {
  art: JadeArt; decorative?: boolean; width?: number; sizes?: string; cover?: boolean;
}) {
  // Small First Press thumbnails have no pre-rendered size ladder.
  const thumbnail = decorative && !art.sources && width <= 96;
  const image = (
    <Image
      src={art.image}
      alt={decorative ? "" : art.alt}
      width={width}
      height={Math.round(width * art.image.height / art.image.width)}
      unoptimized={!thumbnail}
      sizes={thumbnail ? sizes ?? "clamp(3rem, 9vw, 6rem)" : undefined}
    />
  );
  if (!art.sources) return image;
  const sourceSizes = sizes ?? (width === 480 ? "(max-width: 26rem) min(85vw, 320px), (max-width: 42rem) 480px, 368px" : `${width}px`);
  return <picture>
    <source sizes={cover ? sourceSizes : `auto, ${sourceSizes}`} srcSet={art.sources.map((source) => source.src + " " + source.width + "w").join(", ")} />
    {image}
  </picture>;
}

export function NameSample({ name, color, font, effect }: {
  name: string; color?: CatalogueItem; font?: CatalogueItem; effect?: CatalogueItem;
}) {
  useEffect(() => {
    // Keep the system fallback if the optional font files cannot be loaded.
    void import("@/review-assets/language/faces")
      .then(({ registerScriptFonts }) => registerScriptFonts(font?.id))
      .catch(() => {});
    if (font && !font.sample) {
      void import("@/review-assets/jade-expansion/fonts/faces")
        .then(({ registerFont }) => registerFont(font.id))
        .catch(() => {});
    }
  }, [font]);
  const element = useRef<HTMLElement>(null);
  useEffect(() => {
    const target = element.current;
    if (!effect || !target || !("IntersectionObserver" in window)) return;
    let visible = false;
    const sync = () => target.toggleAttribute("data-visible", visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    observer.observe(target);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      target.removeAttribute("data-visible");
    };
  }, [effect]);
  const style = {
    fontFamily: font ? font.id + ", " + scriptFallback : scriptFallback,
    "--jade-ink-light": color?.color?.light,
    "--jade-ink-dark": color?.color?.dark,
  } as CSSProperties;
  return <strong ref={element} className="jade-name" style={style} data-effect={effect?.effect?.style} data-ink={effect?.effect?.ink}>
    {effect?.effect && <span aria-hidden="true">{effect.effect.symbol}</span>}
    <bdi dir="auto">{name.normalize("NFC")}</bdi>
  </strong>;
}

export function RewardPreview({ reward, decorative = false, showcase = false }: {
  reward: CatalogueItem; decorative?: boolean; showcase?: boolean;
}) {
  if (showcase && reward.slot === "frame") {
    return <span className="jade-avatar" aria-hidden="true">
      <span className="jade-portrait" />
      <span className="jade-frame"><Artwork art={reward.art[0]} decorative width={144} sizes="144px" /></span>
    </span>;
  }
  if (showcase && reward.slot === "sticker" && reward.art.length > 1) {
    return <span className="jade-trio">{reward.art.map(art =>
      <Artwork key={art.name} art={art} decorative sizes="90px" />)}</span>;
  }
  if (reward.art.length) {
    const wide = ["row", "banner", "plate", "nameplate"].includes(reward.slot);
    return <Artwork art={reward.art[0]} decorative={decorative}
      width={showcase ? wide ? 360 : 144 : 96}
      sizes={showcase ? wide ? "(max-width: 42rem) 80vw, 356px" : "144px" : undefined} />;
  }
  return <span className="jade-type-sample" aria-hidden={decorative}>
    <NameSample name={reward.sample ?? "Mōchi"} color={reward.color ? reward : undefined} font={reward.slot === "font" ? reward : undefined}
      effect={reward.effect ? reward : undefined} />
  </span>;
}
