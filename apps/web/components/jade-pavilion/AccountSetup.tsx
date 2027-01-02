"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Phrase } from "@/components/locale/Locale";
import { claimAccountSetup } from "@/lib/jade-pavilion/actions";
import { cakePolicy, setupTasks, type SetupTask } from "@/lib/jade-pavilion/setup";
import type { JadeAccount, JadePavilionResult } from "@/lib/jade-pavilion/types";
import { useMemberWords } from "./member-words";

const choices = {
  "sign-in": ["unique-password", "reuse-password"],
  recovery: ["send-codes", "private-codes"],
  privacy: ["choose-sharing", "share-everything"],
  sessions: ["close-tab", "sign-out"],
} as const;

type Props = {
  account?: Pick<JadeAccount, "persona" | "reviewMember" | "progress">;
  pending?: boolean;
  onResult?: (next: JadePavilionResult) => void;
};

export function AccountSetup({ account, pending, onResult }: Props) {
  const words = useMemberWords();
  const progress = account?.progress;
  const setup = progress?.setup;
  const actionable = setup && setup.available >= setup.rate && onResult &&
    (account?.persona || account?.reviewMember) &&
    (progress?.state === "sample" || progress?.state === "active");
  const [active, setActive] = useState<SetupTask>();
  const [notice, setNotice] = useState("");
  const message = useRef<HTMLParagraphElement>(null);
  const inFlight = useRef(false);
  const requests = useRef<Partial<Record<SetupTask, string>>>({});

  async function submit(event: FormEvent<HTMLFormElement>, task: SetupTask) {
    event.preventDefault();
    if (!actionable || !onResult || inFlight.current || pending || !setup) return;
    const answer = new FormData(event.currentTarget).get("answer");
    if (!answer) return;
    inFlight.current = true;
    setActive(task);
    setNotice("");
    try {
      const requestId = requests.current[task] ??= crypto.randomUUID();
      const result = await claimAccountSetup({ task, requestId, answer, persona: account?.persona });
      if (result.status === "ok" && result.account.progress?.setup?.completed.includes(task)) {
        onResult(result);
        setNotice(words(task) + " · " + words("Earned") + " · " + setup.rate + " Cakes");
      } else if (result.status === "invalid") {
        setNotice(words("Try another answer"));
      } else {
        if (result.status === "session-required" || result.status === "conflict") {
          onResult({ status: "session-required" });
        }
        setNotice(words("Refresh and try again"));
      }
    } catch {
      setNotice(words("Refresh and try again"));
    } finally {
      inFlight.current = false;
      setActive(undefined);
      requestAnimationFrame(() => message.current?.focus());
    }
  }

  return <section className="jade-surface jade-section jade-setup" aria-labelledby="account-setup">
    <h2 id="account-setup">{words("Account setup")}</h2>
    <p>{words("Optional checks")} <Link className="jade-link" href="/account" prefetch={false}><Phrase id="Account" /></Link></p>
    <p>{setup?.rate ?? cakePolicy.setup.rate} Cakes {words("once per check")} · {setup?.limit ?? cakePolicy.setup.limit} Cakes {words("lifetime limit")}</p>
    {setup && <label>{words("Earned")} · {setup.earned} / {setup.limit} Cakes
      <progress value={setup.earned} max={setup.limit} />
      {words("Remaining")} · {setup.limit - setup.earned} Cakes · {words("Available now")} · {setup.available} Cakes
    </label>}
    <p ref={message} tabIndex={-1} role="status">{notice}</p>
    <ul>
      {setupTasks.map(task => {
        const earned = setup?.completed.includes(task);
        return <li key={task}>
          <h3>{words(task)}</h3>
          {earned || !actionable ? <p>{words(earned ? "Earned" : "Unavailable")}</p>
            : <form onSubmit={event => void submit(event, task)}>
              <fieldset disabled={pending || Boolean(active)}>
                <legend>{words("Safer choice")}</legend>
                {choices[task].map(option => <label key={option} className="jade-check">
                  <input type="radio" required name="answer" value={option} />{words(option)}
                </label>)}
                <button type="submit" className="jade-secondary">
                  {words(active === task ? "Pending" : "Check answer")} · {words(task)}
                </button>
              </fieldset>
            </form>}
        </li>;
      })}
    </ul>
  </section>;
}
