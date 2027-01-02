// Server-side stage adapter. Never attach role selectors to a public request handler.
// Membership, authority, proof and pricing are checked transactionally by mochi_member_v1.
import { randomUUID } from "node:crypto";
import { validSetup } from "../../apps/web/lib/jade-pavilion/setup.ts";

export const roles = [
  "member",
  "peer",
  "registrar",
  "reviewer",
  "appeal",
  "corrector",
  "newcomer",
  "revoked",
];
const operations = [
  "status",
  "opt-in",
  "login",
  "setup",
  "reauth",
  "register",
  "submit",
  "confirm",
  "approve",
  "deny",
  "appeal",
  "correct",
  "redeem",
  "equip",
  "unequip",
  "share",
  "view",
  "withdraw",
  "export",
  "download",
  "close",
];
const caseOps = [
  "submit",
  "confirm",
  "approve",
  "deny",
  "appeal",
  "correct",
  "download",
];
export function parse(body) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype) return;
  const { role, action, id, fields, kind, reason, slot, requestId } = body;
  if (!roles.includes(role) || !operations.includes(action)) return;
  const opts = {};
  if (Object.hasOwn(body, "handle")) {
    if (!(action === "view" || (action === "share" && body.sharing === true)) ||
      typeof body.handle !== "string" || !/^[a-z][a-z0-9-]{1,22}[a-z0-9]$/.test(body.handle) ||
      /--|[0-9]{6}/.test(body.handle)) return;
    opts.handle = body.handle;
  }
  if (action === "setup") {
    if (
      !validSetup(body.task, body.answer) ||
      typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
        .test(requestId)
    ) return;
    Object.assign(opts, { task: body.task, answer: body.answer, requestId });
  } else if (caseOps.includes(action)) {
    if (
      typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
        .test(id)
    ) return;
    opts.id = id;
  } else if (["redeem", "equip", "unequip"].includes(action)) {
    if (action !== "unequip") {
      if (typeof id !== "string" || !/^[a-z0-9-]{1,48}$/.test(id)) return;
      opts.id = id;
    }
    if (action === "unequip" || (action === "equip" && slot !== undefined)) {
      if (
        ![
          "badge",
          "sticker",
          "sticker-2",
          "sticker-3",
          "frame",
          "banner",
          "nameplate",
          "row",
          "plate",
          "color",
          "font",
          "effect",
        ].includes(slot)
      ) return;
      opts.slot = slot;
    }
    if (
      requestId !== undefined && (typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
          .test(requestId))
    ) return;
    opts.requestId = requestId ?? randomUUID();
  } else if (action === "register") {
    if (!["guide", "site", "discord", "mentoring"].includes(kind)) return;
    opts.kind = kind;
  } else if (action === "share") {
    const { alias, bio, sharing, revision } = body;
    if (
      role !== "member" ||
      (sharing !== undefined && typeof sharing !== "boolean")
    ) return;
    if (
      fields !== undefined &&
      (!Array.isArray(fields) || fields.length > 5 ||
        new Set(fields).size !== fields.length ||
        !fields.every((v) =>
          ["bio", "equipped", "achievements", "links", "gallery"].includes(v)
        ))
    ) return;
    if (
      (sharing === true && fields === undefined) ||
      (sharing === false && fields?.length)
    ) return;
    opts.fields = fields ?? [];
    opts.sharing = sharing ?? (fields !== undefined);
    if (alias !== undefined) {
      if (typeof alias !== "string" || alias.length < 2 || alias.length > 40) {
        return;
      }
      opts.alias = alias;
    }
    if (bio !== undefined) {
      if (typeof bio !== "string" || bio.length > 1000) return;
      opts.bio = bio;
    }
    if (revision !== undefined) {
      if (typeof revision !== "string" || !/^[0-9a-f]{64}$/.test(revision)) {
        return;
      }
      opts.revision = revision;
    }
  }
  if (action === "close" && role !== "member") return;
  if (["deny", "correct"].includes(action)) {
    if (
      reason !== undefined &&
      !["error", "duplicate", "unverified", "ineligible"].includes(reason)
    ) return;
    opts.reason = reason ?? (action === "deny" ? "unverified" : "error");
  }
  if (
    Object.keys(body).some((k) =>
      k !== "role" && k !== "action" && !Object.hasOwn(opts, k)
    )
  ) return;
  return { role, action, opts };
}

// The private review supplies an isolated synthetic authenticator. Production
// cannot opt in through a request body and no identity or credential is exported.
export function createPilot(
  { enabled = false, authorize, rpc, afterWithdrawal, dispose } = {},
) {
  const closed = { status: "disabled" };
  let active = 0, stopped = false;
  return {
    async run(input) {
      if (
        enabled !== true || typeof authorize !== "function" ||
        typeof rpc !== "function" ||
        typeof afterWithdrawal !== "function"
      ) return closed;
      const parsed = parse(input);
      if (!parsed) return { status: "invalid" };
      if (stopped || active >= 12) return { status: "unavailable" };
      active++;
      try {
        const session = await authorize(parsed.role, parsed.action);
        if (!session) return { status: "session-required" };
        const response = await rpc(session, parsed.action, parsed.opts);
        if (
          ["withdraw", "close"].includes(parsed.action) &&
          response.status === "ok"
        ) {
          return await afterWithdrawal(session, parsed.action, response);
        }
        return response;
      } finally {
        active--;
      }
    },
    async dispose() {
      if (stopped) return;
      stopped = true;
      await dispose?.();
    },
  };
}
