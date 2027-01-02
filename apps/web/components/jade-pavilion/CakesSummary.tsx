import Link from "next/link";
import { useId, useState } from "react";
import { Phrase } from "@/components/locale/Locale";
import { useMemberWords } from "./member-words";
import { recentReceipts } from "@/lib/jade-pavilion/earnings";
import type { JadeAccount } from "@/lib/jade-pavilion/types";
import { jadeCakesMark } from "@/lib/member-perks/jade-catalogue";
import { formatPublicDateTime } from "@/lib/public-date";
import { Artwork } from "./RewardArtwork";
import { cakeCount } from "./RewardCatalogue";

type Wallet = Pick<JadeAccount, "balance" | "progress" | "ledger">;
const periods = [["day", "Today"], ["week", "This week"], ["month", "This month"]] as const;

function GuildTime({ at }: { at: string }) {
  return <time dateTime={at}>{formatPublicDateTime(new Date(at), "Asia/Singapore")} UTC+8</time>;
}

export function CakesSummary({ account, hub = false }: { account: Wallet; hub?: boolean }) {
  const title = useId();
  const words = useMemberWords();
  const { progress } = account;
  const sample = progress?.state === "sample";
  return <section className="jade-surface jade-wallet" aria-labelledby={title}>
    <div className="jade-wallet-head">
      <Artwork decorative art={jadeCakesMark} width={64} sizes="4rem" />
      <div>
        <h2 id={title}>{words(sample ? "Sample balance" : "Available Mochi Cakes")}</h2>
        <strong className="jade-balance">{cakeCount(account.balance)}</strong>
      </div>
      {progress && <p>{words("Total earned")} <strong>{cakeCount(progress.gross)}</strong><br />{words("Before spending and corrections")}</p>}
    </div>
    {sample && <p>One contribution per sample profile. Starting Cakes are excluded. Sign-in credits are unavailable here.</p>}
    {progress?.state === "opt-in" && <p>Join the earning pilot to start earning Cakes.</p>}
    {!progress || progress.state === "unavailable" ? <p>Earning limits are unavailable.</p> :
      <dl className="jade-allowance">
        {periods.map(([key, label]) => {
          const { earned, signIns, approvals, resetAt } = progress[key];
          const remaining = progress[key].remaining ?? signIns + approvals * progress.rate;
          const end = progress.until && Date.parse(progress.until) <= Date.parse(resetAt) ? progress.until : undefined;
          return <div key={key}>
            <dt>{words(label)}</dt>
            <dd>{words("Earned")} · {cakeCount(earned)}</dd>
            <dd><strong>{progress.state === "opt-in" ? "Not enrolled" : remaining === 0
              ? sample ? "Sample limit reached" : "Limit reached"
              : words("Up to") + " " + cakeCount(remaining)}</strong></dd>
            {remaining > 0 && (signIns > 0 || approvals > 0) && <dd>{[
              signIns && signIns + (signIns === 1 ? " sign-in" : " sign-ins"),
              approvals && approvals + (approvals === 1 ? " approval" : " approvals"),
            ].filter(Boolean).join(" · ")}</dd>}
            <dd>{end ? "Pilot ends" : words("Resets")} <GuildTime at={end || resetAt} /></dd>
          </div>;
        })}
      </dl>}
    {progress && progress.pending > 0 && <p>{progress.pending} pending · Subject to approval</p>}
    {progress && progress.held > 0 && <p>{progress.held} on hold · Corrections under review have not changed your balance.</p>}
    <div className="jade-actions">
      <Link href="/perks/rewards" className="jade-primary" prefetch={false}>Browse rewards</Link>
      {hub ? <>
        <a className="jade-link" href="#pilot-rules">Earning rules</a>
        <a className="jade-link" href="#contributions">{words("Contributions")}</a>
        <a className="jade-link" href="#jade-ledger">{words("Cakes history")}</a>
      </> : <>
        <Link href="/account/collection#jade-ledger" className="jade-link" prefetch={false}>{words("Cakes history")}</Link>
        <Link href="/perks/how-it-works" className="jade-link" prefetch={false}><Phrase id="Earn Mochi Cakes" /></Link>
      </>}
    </div>
  </section>;
}

export function CakesHistory({ account, compact = false }: { account: Wallet; compact?: boolean }) {
  const { balance, ledger } = account;
  const words = useMemberWords();
  const [limit, setLimit] = useState(20);
  const entries = recentReceipts(balance, ledger, compact ? 5 : limit);
  const credited = entries.reduce((sum, entry) => sum + Math.max(0, entry.cakes), 0);
  const spent = entries.reduce((sum, entry) => sum + (entry.rewardId ? -entry.cakes : 0), 0);
  const corrected = entries.reduce((sum, entry) => sum + (!entry.rewardId && entry.cakes < 0 ? -entry.cakes : 0), 0);
  return <section className="jade-section jade-surface" aria-labelledby="jade-ledger">
    <h2 id="jade-ledger">{words(compact ? "Recent activity" : "Cakes history")}</h2>
    <p>Remaining balance · {cakeCount(balance)}</p>
    {entries.length ? <>
      <p>Last {entries.length} {entries.length === 1 ? "entry" : "entries"} · {credited} credited · {spent} spent · {corrected} corrected</p>
      <ul className="jade-ledger">
        {entries.map(entry => <li key={entry.id}>
          <span>{entry.setupTask ? words("Account setup") + " · " + words(entry.setupTask) : entry.label} <GuildTime at={entry.time} /></span>
          <span>{entry.cakes > 0 ? "+" : ""}{cakeCount(entry.cakes)}
            {entry.after !== undefined && <span>Balance · {cakeCount(entry.after)}</span>}
          </span>
        </li>)}
      </ul>
      {compact ? <Link className="jade-link" href="/account/collection#jade-ledger" prefetch={false}>{words("Cakes history")}</Link>
        : ledger.length > entries.length && <button type="button" className="jade-secondary"
          onClick={() => setLimit(value => value + 20)}>{words("More history")}</button>}
    </> : <p>Your earned and redeemed Cakes will appear here.</p>}
  </section>;
}
