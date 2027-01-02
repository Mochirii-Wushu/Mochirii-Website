import { getCurrentUser, onAuthStateChange, openPrivateSpinnerSession } from "@/lib/supabase/auth";
import { checkLeaderGalleryModerationAccess } from "@/lib/supabase/moderation";
import { getCurrentProfile, profileIsActive, verifyMemberAccess } from "@/lib/supabase/profile";
import type { HeaderAuthState } from "./header-navigation";

const signedOutState: HeaderAuthState = {
  signedIn: false,
  activeMember: false,
  moderator: false,
  spinnerViewer: false,
};

export async function readHeaderAuthState(): Promise<HeaderAuthState> {
  const userResult = await getCurrentUser();
  if (!userResult.ok || !userResult.data?.user) return signedOutState;

  const [profileResult, memberAccessResult, moderator] = await Promise.all([
    getCurrentProfile(),
    verifyMemberAccess(),
    readHeaderModeratorAccess(userResult.data.user.id),
  ]);
  const memberAccess = memberAccessResult.ok ? memberAccessResult.data : null;
  return {
    signedIn: true,
    activeMember: profileResult.ok && profileIsActive(profileResult.data),
    moderator,
    spinnerViewer: Boolean(
      memberAccessResult.ok &&
      memberAccess?.galleryEligible === true &&
      memberAccess.memberStatus === "active"
    ),
  };
}

export function subscribeToHeaderAuthState(refresh: () => void) {
  // Session recovery can emit SIGNED_IN before INITIAL_SESSION. Verify once
  // when initialization settles, then re-check on each subsequent change.
  let initialized = false;
  const subscription = onAuthStateChange((event) => {
    if (event === "INITIAL_SESSION") initialized = true;
    if (initialized) refresh();
  });
  if (!subscription.ok) throw new Error("Account updates unavailable");
  return () => subscription.data?.subscription?.unsubscribe();
}

async function readHeaderModeratorAccess(userId: string) {
  try {
    const result = await checkLeaderGalleryModerationAccess();
    return Boolean(userId && result.ok && result.data?.hasAccess === true && result.data.moderatorId === userId);
  } catch {
    return false;
  }
}

export async function openHeaderSpinnerViewer() {
  const result = await openPrivateSpinnerSession("viewer");
  return result.ok === true && result.mode === "viewer";
}
