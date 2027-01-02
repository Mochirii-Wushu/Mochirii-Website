# Social and Forums maintenance staging

Website can prepare two static Coming Soon pages for review. Social and Forums
retain ownership of their applications, data, authentication and cutover.
The [integration runbook](integration-operations-runbook.md) covers those boundaries.

## Offline review

Use a trusted, signed-out synthetic hosted-review build of `apps/web`, with
`/social` and `/forums` prerendered in the same build. Record the reviewed
commit and exact `.next/BUILD_ID`. Stop concurrent builds. From the repository
root, use the pinned toolchain and installed Playwright Chromium. Choose an
existing, ignored operations folder and a fresh output directory.

```sh
node scripts/stage-guild-maintenance.mjs <verified-build-id> .artifacts/operations/<review>/maintenance
node --test scripts/check-hosted-public-boundaries.test.mjs
```

The renderer intercepts loopback requests inside Playwright, reads the two
pages and local build chunks from disk, and exports the public shell and
arrival views. Each host directory contains HTML, external CSS, three images,
two fonts and their two license notices. Keep `headers.json` and all review
evidence outside the served directories. The script has no deployment step.

Verify both directories offline with a browser route override, JavaScript
disabled and the proposed response headers applied. Check the following.

- Match `expectMaintenance` in `scripts/check-hosted-public-boundaries.mjs`
  against each root response. Check the exact title, canonical URL, header,
  footer, noindex and no scripts, forms, frames, redirects or refresh.
- At 320px and desktop, tab through the skip link, menus, return link and
  footer. Open and close the native disclosures with Enter or Space. Confirm
  visible focus, readable art, no horizontal overflow and no outside requests.
- Check the five official profiles, Discord invitation, Privacy, Data Deletion,
  support email and the thirteen language links to `https://mochirii.com/?lang=…`.
  The static pages are in English. Language choice and login continue on Website.
  Neither page represents an authenticated service session.

## Held routing proposal

Require separate owner approval and a verified rollback before changing the
existing maintenance host. Verify Website destinations, including Shop, Mochi
Cakes and language selection, are live first. Retain the previous deployment
and exact domain bindings until both surfaces pass.

| Verified HTTPS authority | GET or HEAD / |
| --- | --- |
| `social.mochirii.com` | `social.mochirii.com/index.html` |
| `forums.mochirii.com` | `forums.mochirii.com/index.html` |

Use two literal host rules at trusted ingress. Reject unknown authorities,
including the project fallback. Never interpolate request headers or paths
into filesystem names. Serve only the root and exact sibling CSS, image,
font and license paths on each host, with correct MIME types. Deny other
methods and return 404 for other paths, including `/robots.txt`. Keep the
service origins and private callbacks unchanged. Apply the separate
`headers.json` policy as HTTP response headers, including the script ban,
frame denial and no-store. No cookies or application proxy are required.

After any separately authorized cutover, verify both actual HTTPS responses,
negative paths and headers. On mismatch restore the recorded previous
deployment and bindings, then verify both roots again.
