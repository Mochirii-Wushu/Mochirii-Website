"use client";

import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { LightboxImage } from "@/components/LightboxImage";
import { useLanguage } from "@/components/locale/Locale";
import { ResponsiveGalleryMedia } from "@/components/ResponsiveGalleryMedia";
import { useBodyPortalRoot, useBodyScrollLock } from "@/components/useLightboxOverlay";
import {
  listApprovedGallerySubmissions,
  type ApprovedGallerySubmission,
} from "@/lib/gallery/approved-feed";
import { publishedImages } from "@/lib/gallery/published";

type Category = {
  slug?: string;
  label?: string;
};

type GalleryItem = {
  id?: string;
  src?: string;
  full?: string;
  thumb?: string;
  alt?: string;
  caption?: string;
  category?: string;
  categories?: string[];
  galleryAddedAt?: string;
};

type SortMode = "random" | "newest" | "oldest";
type NormalizedGalleryItem = Omit<GalleryItem, "alt" | "caption" | "categories" | "full" | "thumb"> & {
  alt: string;
  caption: string;
  categories: string[];
  full: string;
  originalIndex: number;
  month: string;
  sortTimestamp: number;
  stableKey: string;
  stableSequence: number;
  thumb: string;
};

const allCategory = "all";
const defaultSort: SortMode = "random";
const memberSubmissionsCategory = "member-submissions";
const galleryRenderBatchSize = 24;
const sortModes = new Set<SortMode>([defaultSort, "newest", "oldest"]);
const galleryMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit" });
const monthName = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", year: "numeric", month: "short" });
const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function text(value: unknown, fallback = "") {
  const clean = String(value ?? "").trim();
  return clean || fallback;
}

function publicPath(value: unknown, fallback = "") {
  const raw = text(value, fallback);
  if (!raw) return "";
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(raw)) return raw;
  if (raw.startsWith("./")) return `/${raw.slice(2)}`;
  return `/${raw}`;
}

function normalizeSlug(value: unknown) {
  return text(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function toTitle(slug: string) {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function itemCategories(item: GalleryItem) {
  const values = Array.isArray(item.categories) && item.categories.length ? item.categories : [item.category];
  return [...new Set(values.map(normalizeSlug).filter(Boolean))];
}

function normalizeSort(value: unknown): SortMode {
  const sort = text(value).toLowerCase();
  return sortModes.has(sort as SortMode) ? (sort as SortMode) : defaultSort;
}

function getSortTimestamp(item: GalleryItem) {
  const time = Date.parse(text(item.galleryAddedAt));
  return Number.isFinite(time) ? time : 0;
}

function monthKey(timestamp: number) {
  if (!timestamp) return "";
  const parts = galleryMonth.formatToParts(timestamp);
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

function extractNumericSequence(value: unknown) {
  const clean = text(value);
  if (!clean) return null;

  const named = clean.match(/(?:^|[\\/_-])(?:shot|image|img)[-_]?(\d+)(?=$|[.\\/_-])/i);
  if (named) return Number.parseInt(named[1], 10);

  const matches = [...clean.matchAll(/(\d+)/g)];
  const fallback = matches.at(-1)?.[1];
  return fallback ? Number.parseInt(fallback, 10) : null;
}

function getStableSequence(item: GalleryItem, originalIndex: number) {
  const candidates = [item.id, item.full, item.src, item.thumb];

  for (const candidate of candidates) {
    const sequence = extractNumericSequence(candidate);
    if (sequence !== null && Number.isFinite(sequence)) return sequence;
  }

  return originalIndex + 1;
}

function compareGalleryItems(a: NormalizedGalleryItem, b: NormalizedGalleryItem, sort: Exclude<SortMode, "random">) {
  const direction = sort === "newest" ? -1 : 1;
  const timeDelta = a.sortTimestamp - b.sortTimestamp;
  if (timeDelta !== 0) return direction * timeDelta;

  const sequenceDelta = a.stableSequence - b.stableSequence;
  if (sequenceDelta !== 0) return direction * sequenceDelta;

  const indexDelta = a.originalIndex - b.originalIndex;
  if (indexDelta !== 0) return direction * indexDelta;

  return a.stableKey.localeCompare(b.stableKey);
}

function stableMixSeed(items: Array<{ stableKey: string }>) {
  let hash = 0x811c9dc5;
  for (const item of items) {
    for (const character of item.stableKey) {
      hash ^= character.codePointAt(0) || 0;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return hash >>> 0 || 1;
}

function stableMixRank(stableKey: string, seed: number) {
  let hash = seed >>> 0;
  for (const character of stableKey) {
    hash ^= character.codePointAt(0) || 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function stableMixOrder(items: NormalizedGalleryItem[], seed: number) {
  return [...items].sort((a, b) => {
    const rankDelta = stableMixRank(a.stableKey, seed) - stableMixRank(b.stableKey, seed);
    return rankDelta || a.stableKey.localeCompare(b.stableKey);
  });
}

function getFocusable(root: HTMLElement | null) {
  if (!root) return [];

  return Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)).filter((el) => {
    if (el.hidden || el.closest("[hidden]")) return false;
    return el.getClientRects().length > 0;
  });
}

function fallbackCopyText(value: string) {
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.top = "-999px";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();

  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
  }
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return true;
  }

  return fallbackCopyText(value);
}

function approvedSubmissionCaption(submission: ApprovedGallerySubmission) {
  const title = text(submission.title);
  const caption = text(submission.caption);
  const uploader = text(submission.uploader_display_name);

  return [title, caption, uploader ? `Shared by ${uploader}` : ""].filter(Boolean).join(" - ");
}

function approvedSubmissionToGalleryItem(submission: ApprovedGallerySubmission): GalleryItem | null {
  const fullSignedUrl = text(submission.full_signed_url);
  const thumbnailSignedUrl = text(submission.thumbnail_signed_url);
  const thumbnailSizeBytes = Number(submission.thumbnail_size_bytes || 0);
  if (
    !fullSignedUrl ||
    !thumbnailSignedUrl ||
    fullSignedUrl === thumbnailSignedUrl ||
    thumbnailSizeBytes < 1 ||
    thumbnailSizeBytes > 80 * 1024 ||
    submission.preview_error
  ) return null;

  const title = text(submission.title, "Member gallery submission");

  return {
    id: text(submission.id),
    src: thumbnailSignedUrl,
    full: fullSignedUrl,
    thumb: thumbnailSignedUrl,
    alt: title,
    caption: approvedSubmissionCaption(submission) || title,
    category: memberSubmissionsCategory,
    categories: [memberSubmissionsCategory],
    galleryAddedAt: text(submission.created_at || submission.reviewed_at),
  };
}

export function GalleryBrowser({
  categories,
  items,
}: {
  categories: Category[];
  items: GalleryItem[];
}) {
  const { t } = useLanguage();
  const [activeCategory, setActiveCategory] = useState(allCategory);
  const [activeSort, setActiveSort] = useState<SortMode>(defaultSort);
  const [activeMonth, setActiveMonth] = useState("");
  const [featuredImage, setFeaturedImage] = useState("");
  const [approvedItems, setApprovedItems] = useState<GalleryItem[] | null>(null);
  const [feedFailed, setFeedFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [imageStatus, setImageStatus] = useState<"" | "Loading…" | "This image is unavailable.">("");
  const [renderWindow, setRenderWindow] = useState({ key: "", limit: galleryRenderBatchSize });
  const [shareStatus, setShareStatus] = useState("");
  const [openItemKey, setOpenItemKey] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const portalRoot = useBodyPortalRoot();
  const galleryItems = useMemo(() => approvedItems ? [...items, ...approvedItems] : items, [approvedItems, items]);

  const usableItems = useMemo(
    () =>
      galleryItems
        .map((item, originalIndex): NormalizedGalleryItem => {
          const full = publicPath(item.full || item.src);
          const thumb = publicPath(item.thumb || item.src || item.full);
          const sortTimestamp = getSortTimestamp(item);

          return {
            ...item,
            full,
            thumb,
            alt: text(item.alt || item.caption, "Gallery image"),
            caption: text(item.caption),
            categories: itemCategories(item),
            originalIndex,
            sortTimestamp,
            month: monthKey(sortTimestamp),
            stableKey: text(item.id || full || thumb, `gallery-${originalIndex}`),
            stableSequence: getStableSequence({ ...item, full, thumb }, originalIndex),
          };
        })
        .filter((item) => item.full && item.thumb),
    [galleryItems],
  );

  useEffect(() => {
    let canceled = false;
    const controller = new AbortController();

    listApprovedGallerySubmissions(controller.signal)
      .then(async (result) => {
        if (canceled) return;
        if (!result.ok || !result.data) {
          setFeedFailed(true);
          return;
        }
        const submissions = result.origin && result.data.submissions.length
          ? await publishedImages(items, result.data.submissions, result.origin)
          : [];
        if (canceled) return;
        setApprovedItems(submissions.map(approvedSubmissionToGalleryItem).filter((item): item is GalleryItem => Boolean(item)));
      })
      .catch(() => {
        if (!canceled) setFeedFailed(true);
      });

    return () => {
      canceled = true;
      controller.abort();
    };
  }, [items, attempt]);

  const months = useMemo(() => {
    const byMonth = new Map<string, string>();
    for (const item of usableItems) {
      if (item.month && !byMonth.has(item.month)) byMonth.set(item.month, monthName.format(item.sortTimestamp));
    }
    return [...byMonth].sort(([a], [b]) => b.localeCompare(a));
  }, [usableItems]);
  const datedItems = useMemo(() => activeMonth ? usableItems.filter((item) => item.month === activeMonth) : usableItems,
    [activeMonth, usableItems]);

  const filterCategories = useMemo(() => {
    const counts = new Map([[allCategory, datedItems.length]]);
    for (const item of usableItems) {
      for (const slug of item.categories) {
        counts.set(slug, (counts.get(slug) || 0) + Number(!activeMonth || item.month === activeMonth));
      }
    }

    const declared = categories
      .map((category) => {
        const slug = normalizeSlug(category.slug);
        if (!slug || !counts.has(slug)) return null;
        return { slug, label: text(category.label, toTitle(slug)), count: counts.get(slug) || 0 };
      })
      .filter((item): item is { slug: string; label: string; count: number } => Boolean(item));

    const seen = new Set(declared.map((category) => category.slug));
    const inferred = [...counts.keys()]
      .filter((slug) => slug !== allCategory && !seen.has(slug))
      .sort()
      .map((slug) => ({ slug, label: toTitle(slug), count: counts.get(slug) || 0 }));

    return [{ slug: allCategory, label: "All", count: counts.get(allCategory) || 0 }, ...declared, ...inferred];
  }, [activeMonth, categories, datedItems, usableItems]);

  const randomSeed = useMemo(
    () =>
      stableMixSeed(
        items.map((item, index) => ({
          stableKey: text(item.id || item.full || item.src || item.thumb, `gallery-${index}`),
        })),
      ),
    [items],
  );

  const visibleItems = useMemo(() => {
    const filtered = activeCategory === allCategory
      ? datedItems
      : datedItems.filter((item) => item.categories.includes(activeCategory));
    let ordered: NormalizedGalleryItem[];
    if (activeSort === defaultSort) {
      ordered = [
        ...stableMixOrder(
          filtered.filter((item) => item.originalIndex < items.length),
          randomSeed,
        ),
        ...stableMixOrder(
          filtered.filter((item) => item.originalIndex >= items.length),
          randomSeed,
        ),
      ];
    } else {
      const sortMode = activeSort === "oldest" ? "oldest" : "newest";
      ordered = [...filtered].sort((a, b) => compareGalleryItems(a, b, sortMode));
    }

    // A search link keeps its thumbnail reachable when the viewer closes.
    if (featuredImage) {
      const index = ordered.findIndex((item) => item.id === featuredImage);
      if (index > 0) ordered.unshift(...ordered.splice(index, 1));
    }
    return ordered;
  }, [activeCategory, activeSort, datedItems, featuredImage, items.length, randomSeed]);

  const renderWindowKey = `${activeCategory}:${activeSort}:${activeMonth}:${featuredImage}:${randomSeed}`;
  const effectiveRenderLimit = renderWindow.key === renderWindowKey ? renderWindow.limit : galleryRenderBatchSize;
  const renderedItems = useMemo(() => visibleItems.slice(0, effectiveRenderLimit), [effectiveRenderLimit, visibleItems]);
  const hasMoreItems = renderedItems.length < visibleItems.length;
  const openItem = openItemKey === null ? null : visibleItems.find((item) => item.stableKey === openItemKey) || null;
  const activeLabel = filterCategories.find((category) => category.slug === activeCategory)?.label || "All";
  const countText =
    activeLabel === "All"
      ? `Showing ${renderedItems.length} of ${visibleItems.length} ${visibleItems.length === 1 ? "image" : "images"}.`
      : `Showing ${renderedItems.length} of ${visibleItems.length} ${visibleItems.length === 1 ? "image" : "images"} in ${activeLabel}.`;

  const closeModal = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("image")) {
      url.searchParams.delete("image");
      window.history.replaceState(window.history.state, "", url);
    }
    setOpenItemKey(null);
    window.setTimeout(() => {
      if (lastFocusRef.current?.isConnected) lastFocusRef.current.focus({ preventScroll: true });
      else gridRef.current?.querySelector<HTMLButtonElement>(".gallery-thumb[data-featured]")?.focus();
      lastFocusRef.current = null;
    }, 0);
  }, []);

  useBodyScrollLock(Boolean(openItem));

  useEffect(() => {
    const readState = () => {
      const url = new URL(window.location.href);
      const params = url.searchParams;
      const category = normalizeSlug(params.get("category"));
      const sort = normalizeSort(params.get("sort"));
      const month = params.get("month") || "";
      const image = params.get("image") || "";
      const match = image ? usableItems.find((item) => item.id === image) : undefined;
      const validCategory = filterCategories.some((item) => item.slug === category) && category !== allCategory
        && (!match || match.categories.includes(category));
      const validMonth = months.some(([key]) => month === key) && (!match || match.month === month);

      if (!validCategory && (match || category !== memberSubmissionsCategory || approvedItems)) params.delete("category");
      if (!validMonth && (match || approvedItems)) params.delete("month");
      if (sort === defaultSort) params.delete("sort");
      // A pending or interrupted feed cannot prove that a submission was withdrawn.
      if (!match && approvedItems) params.delete("image");
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);

      setActiveCategory(category && validCategory ? category : allCategory);
      setActiveSort(sort);
      setActiveMonth(validMonth ? month : "");
      setFeaturedImage(match ? image : "");
      setImageStatus(!image || match || feedFailed ? "" : approvedItems ? "This image is unavailable." : "Loading…");
      if (match && !url.hash.startsWith("#search")) setOpenItemKey(match.stableKey);
    };

    const restore = () => {
      setOpenItemKey(null);
      setShareStatus("");
      readState();
    };
    readState();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [approvedItems, feedFailed, filterCategories, usableItems, months]);

  useEffect(() => {
    if (!openItem || !portalRoot) return undefined;

    const timer = window.setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 0);

    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") closeModal();
    };

    window.addEventListener("keydown", closeOnEscape);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeModal, openItem, portalRoot]);

  const chooseFilters = (category: string, sort: SortMode, month: string) => {
    setActiveCategory(category);
    setActiveSort(sort);
    setActiveMonth(month);
    setFeaturedImage("");
    setImageStatus("");
    setShareStatus("");
    const url = new URL(window.location.href);
    url.searchParams.delete("image");
    if (month) url.searchParams.set("month", month);
    else url.searchParams.delete("month");
    if (category === allCategory) url.searchParams.delete("category");
    else url.searchParams.set("category", category);

    if (sort === defaultSort) url.searchParams.delete("sort");
    else url.searchParams.set("sort", sort);

    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.pushState({ galleryCategory: category }, "", next);
  };

  const showMoreImages = () => {
    const nextIndex = renderedItems.length;
    setRenderWindow({
      key: renderWindowKey,
      limit: Math.min(effectiveRenderLimit + galleryRenderBatchSize, visibleItems.length),
    });
    window.requestAnimationFrame(() => {
      gridRef.current?.querySelectorAll<HTMLButtonElement>(".gallery-thumb")[nextIndex]?.focus();
    });
  };

  const openModal = (item: NormalizedGalleryItem, trigger: HTMLElement) => {
    lastFocusRef.current = trigger;
    setOpenItemKey(item.stableKey);
  };

  const trapTab = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;

    const focusable = getFocusable(modalRef.current);
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
      return;
    }

    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  const copyCurrentLink = async () => {
    try {
      const copied = await copyText(window.location.href);
      setShareStatus(copied ? "Link copied" : "Copy failed");
    } catch {
      setShareStatus("Copy failed");
    }
  };

  const lightbox = (
    <div
      id="lightbox"
      ref={modalRef}
      className={openItem ? "lightbox" : "lightbox hidden"}
      aria-hidden={!openItem}
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onKeyDown={trapTab}
    >
      <div id="lightboxBackdrop" className="lightbox-backdrop" data-close aria-hidden="true" onClick={closeModal} />
      <div className="lightbox-shell" role="document">
        <button
          id="lightboxClose"
          ref={closeRef}
          className="lightbox-close"
          type="button"
          data-close
          aria-label="Close viewer"
          onClick={closeModal}
        >
          {"\u2715"}
        </button>
        <figure className="lightbox-card" tabIndex={0}>
          {openItem ? (
            <LightboxImage
              key={openItem.stableKey}
              id="lightboxImg"
              src={openItem.full}
              previewSrc={openItem.thumb}
              alt={openItem.alt}
            />
          ) : null}
          <figcaption id="lightboxCaption" className="lightbox-caption">
            {openItem?.caption || openItem?.alt || ""}
          </figcaption>
        </figure>
      </div>
    </div>
  );

  return (
    <>
      <div className="gallery-toolbar" role="group" aria-label="Gallery browsing">
        <div className="gallery-controls">
          <div id="galleryFilters" className="gallery-filters" role="group" aria-label="Gallery categories">
            {filterCategories.map((category) => (
              <button
                className="gallery-filter"
                type="button"
                data-category={category.slug}
                aria-pressed={category.slug === activeCategory}
                key={category.slug}
                onClick={() => chooseFilters(category.slug, activeSort, activeMonth)}
              >
                {category.label} · {category.count}
                <span className="sr-only"> {category.count === 1 ? "image" : "images"}</span>
              </button>
            ))}
          </div>
          <label className="gallery-order" htmlFor="galleryMonth">
            <span className="gallery-order__label">Month added (SGT)</span>
            <select
              id="galleryMonth"
              className="gallery-order__select"
              value={activeMonth}
              onChange={(event) => chooseFilters(activeCategory, activeSort, event.target.value)}
            >
              <option value="">All months</option>
              {months.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="gallery-order" htmlFor="gallerySort">
            <span className="gallery-order__label">Gallery order</span>
            <select
              id="gallerySort"
              className="gallery-order__select"
              aria-label="Gallery order"
              value={activeSort}
              onChange={(event) => chooseFilters(activeCategory, normalizeSort(event.target.value), activeMonth)}
            >
              <option value="random">Random mix</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
          <button id="galleryCopyLink" className="gallery-copy-link" type="button" onClick={copyCurrentLink}>
            Copy link
          </button>
          <button className="gallery-copy-link" type="button" onClick={() => chooseFilters(allCategory, defaultSort, "")}>
            Clear filters
          </button>
        </div>
        <p id="galleryShareStatus" className="gallery-share-status muted" role="status" aria-live="polite" aria-atomic="true">
          {shareStatus}
        </p>
        <p id="galleryCount" className="gallery-count muted" role="status" aria-live="polite">
          {countText}
        </p>
        {(imageStatus || feedFailed) && (
          <p role="status">
            {feedFailed ? t("Gallery images could not be loaded.") : t(imageStatus)}
            {feedFailed && (
              <button type="button" className="gallery-copy-link" onClick={() => {
                setFeedFailed(false);
                setAttempt((n) => n + 1);
                gridRef.current?.querySelector<HTMLButtonElement>(".gallery-thumb")?.focus();
              }}>{t("Retry")}</button>
            )}
          </p>
        )}
      </div>

      <p id="galleryEmpty" className="gallery-empty" role="status" hidden={visibleItems.length > 0}>
        {activeMonth ? "No images for these filters." : "No images in this category yet."}
      </p>

      <div id="galleryGrid" className="gallery-grid" ref={gridRef} hidden={visibleItems.length === 0}>
        {renderedItems.map((item) => (
          <button
            className="gallery-thumb responsive-gallery-frame"
            type="button"
            aria-haspopup="dialog"
            data-featured={featuredImage && item.id === featuredImage ? "true" : undefined}
            data-full={item.full}
            data-caption={item.caption}
            data-category={itemCategories(item)[0] || undefined}
            key={item.stableKey}
            onClick={(event) => openModal(item, event.currentTarget)}
          >
            <ResponsiveGalleryMedia src={item.thumb} alt={item.alt} />
          </button>
        ))}
      </div>

      {hasMoreItems ? (
        <div className="gallery-load-more-row">
          <button id="galleryLoadMore" className="gallery-load-more" type="button" aria-controls="galleryGrid" onClick={showMoreImages}>
            Show more images
          </button>
        </div>
      ) : null}

      {portalRoot ? createPortal(lightbox, portalRoot) : null}
    </>
  );
}
