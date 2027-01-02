import { cakePolicy } from "@/lib/jade-pavilion/setup";

export function PilotRules() {
  const { signIn, contribution, month } = cakePolicy;
  return <section aria-labelledby="pilot-rules" className="jade-section">
    <h2 id="pilot-rules">30-day earning pilot</h2>
    <p>Joining is optional. Start at zero. Only verified members can earn Cakes.</p>
    <ul>
      <li>Sign in for {signIn.rate} Cake a day, up to {signIn.week} per week and {signIn.month} per month.</li>
      <li>Earn {contribution.rate} Cakes for each approved contribution, up to {contribution.week} per week and {contribution.month} per month across the website and guild chat.</li>
      <li>The combined limit is {month} Cakes per calendar month. Singapore time applies. Weeks start on Monday.</li>
    </ul>
    <details className="jade-composer">
      <summary>What counts, appeals and privacy</summary>
      <p>Ask a leader to record a guide update, accessibility improvement, event support or help for a newcomer.
        Submit each contribution once. A newcomer confirms mentoring. A different leader reviews the work.
        You cannot approve your own request.</p>
      <p>If declined, appeal once for a separate review. Corrections stay in your history and do not reopen an earning slot.
        A disputed credit you have spent goes on hold.</p>
      <p>Messages, reactions, bots, purchases and subscriptions earn nothing. Cakes cannot be bought, transferred or
        exchanged for money. They give no advantage in events, rankings or raffles.</p>
      <p>Your profile starts private. You choose which fields other verified members can see.
        Withdraw sharing to remove access. Sign in again to request your copy or close your account.
        Your copy expires after 24 hours. Disputes or files you still own can delay closure.</p>
    </details>
  </section>;
}
