import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { JadePavilionExperience, MemberJadePavilion, ReviewContributions, SharedProfile } from "@/components/jade-pavilion/PavilionViews";
import { BrowseRewards } from "@/components/jade-pavilion/RewardCatalogue";
import { reviewSession } from "@/lib/jade-pavilion/review-session";
import { firstPage } from "@/lib/member-perks/catalogue-index";
import { editReviewProfile, readJadePavilion } from "@/lib/jade-pavilion/actions";
import type { JadeRoute } from "@/lib/member-perks/jade-routes";
import { isMemberCollectionConfigured, isMemberEarningConfigured, isMemberProfileConfigured } from "@/lib/member-perks/preview";
import { notFound } from "next/navigation";
import "@/app/styles/jade-pavilion.css";

export async function renderJadePavilion(route: JadeRoute) {
  const { view: page } = route;
  const view = page.page === "detail" && ["font-sourceserif4", "set-summer-koi"].includes(page.rewardId)
    ? { ...page, fontNotice: await readFile(join(process.cwd(),
      "review-assets/jade-expansion/fonts/SourceSerif4-LICENSE.md"), "utf8") }
    : page;
  if (view.page === "profile") {
    if (isMemberCollectionConfigured()) {
      if (!isMemberProfileConfigured()) notFound();
      return <MemberJadePavilion shared profiles />;
    }
    const reviewing = Boolean(await reviewSession(false));
    return <SharedProfile reviewMember={reviewing} request={reviewing ? editReviewProfile : undefined} />;
  }
  if (isMemberCollectionConfigured()) {
    return <MemberJadePavilion view={view} profiles={isMemberProfileConfigured()} contributions={isMemberEarningConfigured()} />;
  }
  if (view.page === "how-it-works" && await reviewSession(false)) return <ReviewContributions />;
  const initial = await readJadePavilion();
  if (initial.status === "session-required" && await reviewSession(false)) {
    return <main id="main" className="jade-pavilion">
      <div className="jade-wrap">
        <h1>Your collection is locked</h1>
        <p>Return to your member session to open your wardrobe.</p>
        <Link className="jade-link" href="/pilot" target="_top" prefetch={false}>Earning and privacy</Link>
      </div>
    </main>;
  }
  if (view.page === "rewards") return <BrowseRewards initial={initial} page={firstPage()} />;
  const member = initial.status === "ok" && initial.account.reviewMember;
  return <JadePavilionExperience view={view} initial={initial} profileRequest={member ? editReviewProfile : undefined} />;
}
