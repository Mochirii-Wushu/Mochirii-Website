import { useState } from "react";
import {
  text,
  type GalleryReviewQueue,
  type GalleryReviewSubmission,
  type InstagramApiStatus,
  type InstagramPublishJob,
  type MemberAccessVerification,
  type ModerationStatus,
} from "@/lib/supabase/types";
import Link from "next/link";
import { useMemberWords } from "@/components/jade-pavilion/member-words";
import { formatPublicDateTime } from "@/lib/public-date";
import ranks from "../../public/data/ranks.json";
import council from "../../public/data/leaders.json";
import { formatBytes } from "./format";

function formatDate(value: unknown, fallback: string) {
  const date = new Date(String(value));
  return !value || Number.isNaN(date.getTime()) ? fallback : formatPublicDateTime(date, "Asia/Singapore") + " SGT";
}

function searchKey(value: string) {
  return value.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
}

const rankRows = Object.values(ranks.tiers).flatMap((tier) => tier.ranks.map(({ name }) => ({
  rank: name,
  group: tier.title,
  member: council.leaders.find((leader) => leader.role === name)?.name ?? "",
})));

function RankReference() {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("hierarchy");
  const term = searchKey(query);
  const matches = rankRows.filter((row) => searchKey(`${row.rank} ${row.member} ${row.group}`).includes(term));
  if (sort === "rank") matches.sort((a, b) => a.rank.localeCompare(b.rank, "en"));
  if (sort === "member") {
    const memberKey = (name: string) => !name || name === "Vacant" ? "\uffff" : name;
    matches.sort((a, b) => memberKey(a.member).localeCompare(memberKey(b.member), "en"));
  }
  return (
    <details className="leader-ranks">
      <summary>Guild ranks · {rankRows.length}</summary>
      <div className="leader-tools">
        <label className="form-field">
          <span>Find a rank or Council member</span>
          <input type="search" value={query} maxLength={60} autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="form-field">
          <span>Sort ranks</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="hierarchy">Rank order</option>
            <option value="rank">Rank A–Z</option>
            <option value="member">Council member A–Z</option>
          </select>
        </label>
      </div>
      <p role="status">{matches.length ? `${matches.length} of ${rankRows.length} ranks` : "No matching ranks."}</p>
      <ul className="leader-rank-list">
        {matches.map(({ rank, group, member }) => (
          <li key={rank}><strong>{rank}</strong><span>{group}</span>{member && <span>{member}</span>}</li>
        ))}
      </ul>
      <Link href="/ranks" prefetch={false}>View all ranks</Link>
    </details>
  );
}

const leaderTasks = [
  ["Gallery review", "#reviewPanel"],
  ["Social records", "#instagramQueuePanel"],
  ["Member verification", "#memberVerificationPanel"],
  ["Raffle spinner", "#spinnerLaunchPanel"],
  ["Events", "/events"],
  ["Leaders", "/leaders"],
] as const;

export function LeaderTasks({ cakes }: { cakes: boolean }) {
  const words = useMemberWords();
  const [task, setTask] = useState("");
  const links = cakes ? [...leaderTasks, ["Mochi Cakes · " + words("Contributions"), "/perks/how-it-works#contributions"]] : leaderTasks;
  const needle = searchKey(task);
  const tasks = links.filter(([label]) => searchKey(label).includes(needle));
  return (
    <section className="glass-card glass-pad auth-panel" aria-labelledby="tasksTitle">
      <h2 className="section-title" id="tasksTitle">Leader tasks</h2>
      <label className="form-field">
        <span>Find a task</span>
        <input type="search" maxLength={64} autoComplete="off" value={task} onChange={event => setTask(event.target.value)} />
      </label>
      <nav className="leader-overview" aria-label="Leader tasks">
        {tasks.map(([label, href]) => href.startsWith("#")
          ? <a key={href} href={href}>{label}</a>
          : <Link key={href} href={href} prefetch={false}>{label}</Link>)}
      </nav>
      {task && <p role="status">{tasks.length ? `${tasks.length} of ${links.length} tasks` : "No tasks found. Try another name."}</p>}
      <RankReference />
    </section>
  );
}

export const statuses: Array<{ id: ModerationStatus; label: string; empty: string }> = [
  { id: "pending", label: "Pending", empty: "No pending gallery submissions." },
  { id: "approved", label: "Approved", empty: "No approved gallery submissions." },
  { id: "rejected", label: "Rejected", empty: "No rejected gallery submissions." },
  { id: "archived", label: "Archived", empty: "No archived gallery submissions." },
];

export const instagramStatuses: Array<{ id: string; label: string; empty: string }> = [
  { id: "queued", label: "Queued", empty: "No queued Instagram records." },
  { id: "publishing", label: "In progress", empty: "No in-progress Instagram records." },
  { id: "canceled", label: "Canceled", empty: "No canceled Instagram records." },
  { id: "ineligible", label: "Ineligible", empty: "No ineligible Instagram jobs." },
  { id: "failed", label: "Failed", empty: "No failed Instagram jobs." },
  { id: "published", label: "Published", empty: "No published Instagram posts." },
  { id: "shared_manually", label: "Shared manually", empty: "No manually shared Instagram jobs." },
  { id: "all", label: "All", empty: "No Instagram publishing jobs." },
];

export const memberVerificationMethods = [
  { id: "manual_review", label: "Manual Review" },
  { id: "phone", label: "Phone" },
  { id: "apple", label: "Apple" },
  { id: "facebook", label: "Facebook" },
  { id: "google", label: "Google" },
  { id: "kakao", label: "Kakao" },
  { id: "twitch", label: "Twitch" },
  { id: "spotify", label: "Spotify" },
];

export const initialPageFilter = { search: "", member: "", sort: "original", platform: "" };

export function selectPageItems<T extends GalleryReviewSubmission | InstagramPublishJob>(
  items: T[] | undefined,
  filter: typeof initialPageFilter,
) {
  const term = searchKey(filter.search);
  const member = searchKey(filter.member);
  function submission(item: GalleryReviewSubmission | InstagramPublishJob) {
    return "submission" in item ? item.submission ?? {} : item as GalleryReviewSubmission;
  }
  const matches = (Array.isArray(items) ? items : []).filter((item) => {
    const row = submission(item);
    if (member && !searchKey(text(row.uploader?.displayName)).includes(member)) return false;
    if (filter.platform && !row.socialJobs?.some((job) => job.platform === filter.platform)) return false;
    return [row.title, row.category, row.caption, row.galleryCreditAlias, row.uploader?.displayName,
      item.caption, row.socialJobs?.map((job) => job.status).join(" ")]
      .some((field) => searchKey(text(field)).includes(term));
  });
  if (filter.sort === "title") return matches.sort((a, b) => text(submission(a).title).localeCompare(text(submission(b).title)));
  if (filter.sort === "member" || filter.sort === "member-desc") {
    const direction = filter.sort === "member" ? 1 : -1;
    return matches.sort((a, b) => {
      const left = text(submission(a).uploader?.displayName);
      const right = text(submission(b).uploader?.displayName);
      if (!left || !right) return Number(!left) - Number(!right);
      return direction * left.localeCompare(right, "en", { sensitivity: "base", numeric: true });
    });
  }
  if (filter.sort === "original") return matches;
  const direction = filter.sort === "oldest" ? 1 : -1;
  return matches.sort((a, b) => direction * ((Date.parse(text(a.createdAt)) || 0) - (Date.parse(text(b.createdAt)) || 0)));
}

export function QueueTools({ name, filter, shown, onChange }: {
  name: string;
  filter: typeof initialPageFilter;
  shown: number;
  onChange: (value: typeof initialPageFilter) => void;
}) {
  return (
    <div className="leader-tools" role="group" aria-label={`${name} page filters`}>
      <label className="form-field">
        <span>Search this {name} page</span>
        <input type="search" maxLength={100} autoComplete="off" value={filter.search} placeholder="Title, caption or category"
          onChange={(event) => onChange({ ...filter, search: event.target.value })} />
      </label>
      <label className="form-field">
        <span>Find a member on this page</span>
        <input type="search" maxLength={80} autoComplete="off" value={filter.member} placeholder="Display name"
          onChange={(event) => onChange({ ...filter, member: event.target.value })} />
      </label>
      {name === "gallery" ? (
        <label className="form-field">
          <span>Social review on this page</span>
          <select value={filter.platform} onChange={(event) => onChange({ ...filter, platform: event.target.value })}>
            <option value="">All submissions</option>
            <option value="instagram">Instagram</option>
            <option value="facebook">Facebook</option>
            <option value="tiktok">TikTok</option>
          </select>
        </label>
      ) : null}
      <label className="form-field">
        <span>Sort this page</span>
        <select value={filter.sort} onChange={(event) => onChange({ ...filter, sort: event.target.value })}>
          <option value="original">Queue order</option>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A–Z</option>
          <option value="member">Member A–Z</option>
          <option value="member-desc">Member Z–A</option>
        </select>
      </label>
      <button className="hero-cta" type="button" onClick={() => onChange(initialPageFilter)}>Clear filters</button>
      <span role="status">{shown} shown on this page</span>
    </div>
  );
}

export function normalizeStatus(value: unknown): ModerationStatus {
  const status = text(value, "pending").toLowerCase();
  return statuses.some((entry) => entry.id === status) ? (status as ModerationStatus) : "pending";
}

export function statusConfig(status: ModerationStatus) {
  return statuses.find((entry) => entry.id === status) || statuses[0];
}

export function instagramStatusConfig(status: string) {
  return instagramStatuses.find((entry) => entry.id === status) || instagramStatuses[0];
}

type DeferReview = (platform: "facebook" | "tiktok", reason: string) => void;

function PlatformReview({ item, busy, onDefer }: {
  item: GalleryReviewSubmission;
  busy: boolean;
  onDefer?: DeferReview;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const platforms = [
    ["instagram", "Instagram", item.instagramOptIn],
    ["facebook", "Facebook", item.facebookOptIn],
    ["tiktok", "TikTok", item.tiktokOptIn],
  ] as const;
  return (
    <section className="review-history" aria-label="Sharing permissions">
      <h4>Sharing permissions</h4>
      <p>Gallery approval is separate. Each platform needs its own permission and review.</p>
      {platforms.map(([id, label, optedIn]) => {
        const job = item.socialJobs?.find((entry) => entry.platform === id);
        const note = notes[id] ?? "";
        return (
          <div key={id} className="leader-platform">
            <strong>{label}</strong> · {optedIn === true ? "Opted in" : "No current permission"}
            {job ? <span> · {text(job.status, "Unknown").replaceAll("_", " ")} · {formatDate(job.updatedAt, "Date unavailable")}</span> : null}
            {id !== "instagram" && item.status === "approved" && optedIn === true && job?.status === "manual_review" && onDefer ? (
              <details>
                <summary>Defer {label} review</summary>
                <label className="form-field">
                  <span>Reason for deferring {label} (required, no personal details)</span>
                  <input value={note} maxLength={500} disabled={busy} onChange={(event) => setNotes({ ...notes, [id]: event.target.value })} />
                </label>
                <button type="button" className="hero-cta" disabled={busy || !note.trim()}
                  onClick={() => onDefer(id, note.trim())}>Confirm deferral for {label}</button>
              </details>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

function moderatorName(event: NonNullable<GalleryReviewSubmission["moderationEvents"]>[number]) {
  const moderator = event.moderator || {};
  return moderator.displayName || "Moderator";
}

function memberVerificationMethodLabel(value: unknown) {
  const method = text(value, "manual_review").toLowerCase();
  return memberVerificationMethods.find((entry) => entry.id === method)?.label || "Manual Review";
}

export function QueueSummary({ queue, social }: { queue: GalleryReviewQueue | null; social?: GalleryReviewQueue["summary"] }) {
  const summary = queue?.summary || {};
  const cards = [
    ["Pending gallery", summary.pending],
    ["Approved gallery", summary.approved],
    ["Needs thumbnail", summary.missingThumbnails],
    ["Rejected", summary.rejected],
    ["Archived", summary.archived],
    ["Instagram queued", social?.queued],
    ["Instagram published", social?.published],
    ["Shared manually", social?.shared_manually],
    ["Instagram failed", social?.failed],
  ];

  return (
    <div className="moderation-summary" id="queueSummary" role="group" aria-label="Gallery moderation summary">
      {cards.map(([label, value]) => (
        <div className="moderation-summary__card" key={label}>
          <span>{label}</span>
          <strong>{value ?? "—"}</strong>
        </div>
      ))}
    </div>
  );
}

export function SubmissionCard({
  item,
  onPrepare,
  activeStatus,
  busy,
  reason,
  cleanupArmed,
  onReasonChange,
  onModerate,
  onDefer,
  onArmCleanup,
  onCancelCleanup,
  onDeleteRejected,
}: {
  item: GalleryReviewSubmission;
  activeStatus: ModerationStatus;
  onPrepare: () => void;
  busy: boolean;
  reason: string;
  cleanupArmed: boolean;
  onReasonChange: (value: string) => void;
  onDefer?: DeferReview;
  onModerate: (item: GalleryReviewSubmission, action: "approved" | "rejected" | "thumbnail") => void;
  onArmCleanup: (item: GalleryReviewSubmission) => void;
  onCancelCleanup: (item: GalleryReviewSubmission) => void;
  onDeleteRejected: (item: GalleryReviewSubmission) => void;
}) {
  const status = normalizeStatus(item.status || activeStatus);
  const title = text(item.title, "Untitled image");
  const events = Array.isArray(item.moderationEvents) ? item.moderationEvents : [];
  const sourceLabel = text(item.source, "website").toLowerCase() === "discord" ? "Discord" : "Website";

  return (
    <article className={`review-item review-item--${status}`} data-submission-id={item.id || ""}>
      <div className="review-preview">
        {item.signedPreviewUrl ? (
          <img src={item.signedPreviewUrl} alt={`${title} preview`} loading="lazy" decoding="async" />
        ) : (
          <div className="review-preview__empty">
            <span>Preview unavailable</span>
          </div>
        )}
      </div>
      <div className="review-details">
        <div className="review-details__head">
          <div>
            <h3>{title}</h3>
            <p className="muted">{item.uploader?.displayName || "Mōchirīī Member"}</p>
          </div>
          <span className={`submission-status submission-status--${status}`}>
            <span aria-hidden="true">{{ pending: "◷", approved: "✓", rejected: "×", archived: "▤" }[status]}</span> {status}
          </span>
        </div>
        {item.caption ? <p>{item.caption}</p> : null}
        {status === "rejected" && item.rejectionReason ? <p className="review-decision">Reason: {item.rejectionReason}</p> : null}
        <dl className="review-meta">
          {[
            ["Status", item.status || activeStatus],
            ["Source", sourceLabel],
            ["Category", item.category || "Uncategorized"],
            ["Type", item.mimeType || "Unknown"],
            ["Size", formatBytes(item.sizeBytes)],
            ["Gallery thumbnail", item.thumbnailSizeBytes ? formatBytes(item.thumbnailSizeBytes) : "Not prepared"],
            ["Submitted", formatDate(item.createdAt, "Not set")],
            ["Reviewed", item.reviewedAt ? formatDate(item.reviewedAt, "Not reviewed") : "Not reviewed"],
            ["Gallery credit", item.galleryCreditAlias || "No alias selected"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {item.canPrepare ? (
          <button type="button" className="hero-cta" disabled={busy} onClick={onPrepare}>Prepare display image</button>
        ) : item.mediaReady === false ? <p className="review-decision">Display image is still being prepared.</p> : null}
        {item.duplicateCount ? <p className="review-decision">{item.duplicateCount} other submissions match these exact bytes. Check their history and rights.</p> : null}
        <PlatformReview item={item} busy={busy} onDefer={onDefer} />
        <section className="review-history" aria-label="Moderation history">
          <h4>Moderation History</h4>
          {events.length ? (
            <ol>
              {events.map((event) => (
                <li key={event.id || `${event.action}-${event.createdAt}`}>
                  <div>
                    <strong>{event.action || "reviewed"}</strong>
                    <span>{formatDate(event.createdAt, "Not set")}</span>
                  </div>
                  <p className="muted">{moderatorName(event)}{event.reason ? ` · ${event.reason}` : ""}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No moderation history recorded yet.</p>
          )}
        </section>
        {status === "pending" ? (
          <>
            <label className="form-field review-reason">
              <span>Decline reason</span>
              <textarea
                data-reason
                maxLength={500}
                rows={3}
                placeholder="Required when declining."
                value={reason}
                onChange={(event) => onReasonChange(event.target.value)}
                disabled={busy}
              />
            </label>
            <div className="auth-actions">
              <button className="hero-cta hero-cta--primary" type="button" onClick={() => onModerate(item, "approved")}
                disabled={busy || item.mediaReady === false || !item.signedPreviewUrl}>Approve for gallery</button>
              <button className="hero-cta" type="button" onClick={() => onModerate(item, "rejected")} disabled={busy}>Decline</button>
            </div>
          </>
        ) : null}
        {status === "approved" ? (
          <section className="review-history" aria-label="Gallery thumbnail preparation">
            <h4>Gallery Thumbnail</h4>
            <p className="review-action-note">
              {item.thumbnailRevisionId
                ? "Replace the gallery thumbnail if the current image needs repair."
                : "Prepare the bounded gallery image before this submission can appear in the public album."}
            </p>
            <div className="auth-actions">
              <button className="hero-cta" type="button" onClick={() => onModerate(item, "thumbnail")} disabled={busy}>
                {item.thumbnailRevisionId ? "Refresh gallery thumbnail" : "Prepare gallery thumbnail"}
              </button>
            </div>
          </section>
        ) : null}
        {status === "rejected" ? (
          <section className="review-history" aria-label="Rejected submission cleanup">
            <h4>Rejected Cleanup</h4>
            <p className="review-action-note" role={cleanupArmed ? "status" : undefined}>
              {cleanupArmed
                ? "Only remove a rejected image with the owner’s approval."
                : "Cleanup permanently removes this rejected item from the moderation queue and Storage."}
            </p>
            <div className="auth-actions">
              <button
                className="hero-cta"
                type="button"
                onClick={() => cleanupArmed ? onDeleteRejected(item) : onArmCleanup(item)}
                disabled={busy}
              >
                {cleanupArmed ? "Delete rejected item" : "Prepare cleanup"}
              </button>
              {cleanupArmed ? (
                <button className="hero-cta" type="button" onClick={() => onCancelCleanup(item)} disabled={busy}>
                  Cancel
                </button>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </article>
  );
}

export function InstagramJobCard({
  job,
  busy,
  caption,
  altText,
  onCaptionChange,
  onAltTextChange,
  onCopyCaption,
  onCopyAltText,
}: {
  job: InstagramPublishJob;
  busy: boolean;
  caption: string;
  altText: string;
  onCaptionChange: (value: string) => void;
  onAltTextChange: (value: string) => void;
  onCopyCaption: () => void;
  onCopyAltText: () => void;
}) {
  const submission = job.submission || {};
  const title = text(submission.title, "Untitled image");
  const sourceLabel = text(submission.source, "website").toLowerCase() === "discord" ? "Discord" : "Website";
  const status = text(job.status, "unknown").toLowerCase();
  const needsVerification = job.needsVerification !== false || status === "failed" || status === "publishing";
  const canEditPublishText = submission.instagramOptIn === true && submission.status === "approved" && status === "queued";
  const link = text(job.instagramPermalink);
  const permalink = /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(link) ? link : "";

  return (
    <article className={`review-item review-item--${status}`} data-instagram-job-id={job.id || ""}>
      <div className="review-preview">
        {job.signedPreviewUrl ? (
          <img src={job.signedPreviewUrl} alt={`${title} Instagram preview`} loading="lazy" decoding="async" />
        ) : (
          <div className="review-preview__empty">
            <span>Preview unavailable</span>
          </div>
        )}
      </div>
      <div className="review-details">
        <div className="review-details__head">
          <div>
            <h3>{title}</h3>
            <p className="muted">{submission.uploader?.displayName || "Mōchirīī Member"} - {sourceLabel}</p>
          </div>
          <span className={`submission-status submission-status--${instagramStatusConfig(status).id}`}>
            <span aria-hidden="true">{needsVerification ? "!" : status === "published" || status === "shared_manually" ? "✓" : "◷"}</span> {status.replaceAll("_", " ")}
          </span>
        </div>
        {needsVerification ? <p className="review-decision">Needs verification. Check the original post, its ID and current permission. Do not repost.</p> : null}
        {job.eligibilityReason ? <p className="review-decision">Eligibility: {job.eligibilityReason}</p> : null}
        {permalink ? (
          <p>
            <a href={permalink} target="_blank" rel="noopener noreferrer">Open Instagram post</a>
          </p>
        ) : null}
        <dl className="review-meta">
          {[
            ["Consent", submission.instagramOptIn === true ? "Instagram opt-in" : "No current permission"],
            ["Category", submission.category || "Uncategorized"],
            ["Instagram post ID", job.instagramMediaId || "Not recorded"],
            ["Consent source", submission.instagramOptInSource || "Not set"],
            ["Type", submission.mimeType || "Unknown"],
            ["Size", formatBytes(submission.sizeBytes)],
            ["Attempts", String(job.attemptCount || 0)],
            ["Queued", formatDate(job.createdAt, "Not set")],
            ["Completed", job.publishedAt ? formatDate(job.publishedAt, "Not completed") : "Not completed"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <label className="form-field">
          <span>Instagram caption</span>
          <textarea
            maxLength={2200}
            rows={4}
            value={caption}
            disabled={busy || !canEditPublishText}
            onChange={(event) => onCaptionChange(event.target.value.slice(0, 2200))}
          />
        </label>
        <label className="form-field">
          <span>Instagram alt text</span>
          <textarea
            maxLength={1000}
            rows={3}
            value={altText}
            disabled={busy || !canEditPublishText}
            onChange={(event) => onAltTextChange(event.target.value.slice(0, 1000))}
          />
        </label>
        {job.events?.length ? (
          <details className="review-history">
            <summary>Review history</summary>
            <ol>{job.events.map((event) => (
              <li key={event.id || `${event.action}-${event.createdAt}`}>{text(event.action, "Reviewed").replaceAll("_", " ")} · {formatDate(event.createdAt, "Date unavailable")}</li>
            ))}</ol>
          </details>
        ) : null}
        <p className="review-action-note">Caption edits stay on this page. Publishing and manual updates are on hold.</p>
        <div className="auth-actions">
          <button className="hero-cta" type="button" disabled={busy || !canEditPublishText || !caption.trim()} onClick={onCopyCaption}>Copy caption</button>
          <button className="hero-cta" type="button" disabled={busy || !canEditPublishText || !altText.trim()} onClick={onCopyAltText}>Copy alt text</button>
          <button className="hero-cta" type="button" disabled>Mark shared manually</button>
          <button className="hero-cta" type="button" disabled>Publishing on hold</button>
        </div>
      </div>
    </article>
  );
}

export function MemberVerificationResult({
  verification,
}: {
  verification?: MemberAccessVerification | null;
}) {
  if (!verification) return null;

  const status = text(verification.status, "pending").toLowerCase();
  const rows = [
    ["Status", status],
    ["Method", memberVerificationMethodLabel(verification.method)],
    ["Reviewed", verification.reviewedAt ? formatDate(verification.reviewedAt, "Not set") : "Not set"],
    ["Verified", verification.verifiedAt ? formatDate(verification.verifiedAt, "Not set") : "Not set"],
    ["Expires", verification.expiresAt ? formatDate(verification.expiresAt, "No expiry") : "No expiry"],
    ["Note", verification.reason || "No note recorded"],
  ];

  return (
    <dl className="review-meta" aria-label="Last member verification review">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function InstagramApiStatusCard({
  status,
  busy,
  onRefresh,
}: {
  status: InstagramApiStatus | null;
  busy: boolean;
  onRefresh: () => void;
}) {
  const configured = Boolean(status?.configured);
  const accountReachable = Boolean(status?.accountReachable);
  const label = !status ? "Not checked" : configured && accountReachable ? "Account reachable" : "Needs review";

  return (
    <div className="review-decision instagram-api-status">
      <div>
        <strong>Meta API Status: {label}</strong>
        <p>Checking the account does not authorize publishing.</p>
      </div>
      <dl className="review-meta instagram-api-status__meta" aria-label="Meta API diagnostic details">
        <div>
          <dt>Account check</dt>
          <dd>{!status ? "Not checked" : accountReachable ? "Passed" : "Not passed"}</dd>
        </div>
        <div>
          <dt>Publishing</dt>
          <dd>On hold</dd>
        </div>
        <div>
          <dt>Checked</dt>
          <dd>{status?.checkedAt ? formatDate(status.checkedAt, "Not checked") : "Not checked"}</dd>
        </div>
      </dl>
      <button className="hero-cta" type="button" onClick={onRefresh} disabled={busy}>
        {busy ? "Checking Meta API" : "Check Meta API"}
      </button>
    </div>
  );
}
