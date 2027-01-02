export function oauthConsentPath(authorizationId: string) {
  return `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
}

// Only the site's sign-in entry points can select a return path.
export function approvedLoginReturn(value: string) {
  if (value === "/forums/connect" || value === "/social" || value === "/games/mochi-pets") return value;
  if (value.startsWith("/oauth/consent?authorization_id=") && value.length <= 1024) {
    const id = new URLSearchParams(value.slice(value.indexOf("?") + 1)).get("authorization_id");
    if (id && value === oauthConsentPath(id)) return value;
  }
  return "/account";
}

export function oauthConsentLoginHref(authorizationId: string) {
  return `/auth?redirect=${encodeURIComponent(oauthConsentPath(authorizationId))}`;
}
