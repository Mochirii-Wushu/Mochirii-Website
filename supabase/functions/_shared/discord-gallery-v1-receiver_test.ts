import {
  GALLERY_INGEST_PATH,
  galleryContextDigest,
  parseGalleryKeys,
  verifyGalleryIngest,
} from "./discord-gallery-v1-receiver.ts";

const encoder = new TextEncoder();
const key = "0123456789abcdef0123456789abcdef";
const context = {
  guildId: "9000000000000001",
  channelId: "9000000000000002",
  requiredRoleIds: ["9000000000000004", "9000000000000003"],
};
const nowMs = 1790000000000;
const origin = "https://project.synthetic.test";
const nonce = "0123456789abcdef0123456789abcdef";
const headers = {
  "content-type": "application/json",
  "x-mochirii-gallery-key-id": "primary",
  "x-mochirii-gallery-timestamp": "1790000000",
  "x-mochirii-gallery-nonce": nonce,
};
const body = {
  guildId: context.guildId,
  channelId: context.channelId,
  messageId: "9000000000000005",
  attachmentId: "9000000000000006",
  discordUserId: "9000000000000007",
  attachmentUrl:
    "https://cdn.discordapp.com/attachments/9000000000000002/9000000000000006/image.png",
  mimeType: "image/png",
  sizeBytes: 12345,
  originalFilename: "image.png",
  title: "Gallery moment",
  caption: null,
  instagramOptIn: false,
  authorizationContextVersion: "discord-gallery-authorization-context.v1",
  authorizationContextSha256:
    "af0e2e6f1bcc2f15633ed33fc8947684c0f86abf50fa82d51c7f849bd72450d2",
};
function assert(value: unknown): asserts value {
  if (!value) throw new Error("Assertion failed");
}
const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0"))
    .join("");
async function request(
  raw: string,
  alter = {},
  url = origin + GALLERY_INGEST_PATH,
) {
  const hash = toHex(
    await crypto.subtle.digest("SHA-256", encoder.encode(raw)),
  );
  const imported = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sign = toHex(
    await crypto.subtle.sign(
      "HMAC",
      imported,
      encoder.encode(
        [
          "v1",
          "primary",
          "POST",
          GALLERY_INGEST_PATH,
          "1790000000",
          nonce,
          hash,
        ].join("\n"),
      ),
    ),
  );
  return new Request(url, {
    method: "POST",
    headers: {
      ...headers,
      "x-mochirii-gallery-signature": "v1=" + sign,
      ...alter,
    },
    body: raw,
  });
}
function options() {
  const used = new Set<string>();
  let consumed = 0;
  return {
    config: {
      allowedOrigin: origin,
      keys: { primary: key },
      context,
      nowMs,
      consumeNonce: (k: string, n: string) => {
        consumed++;
        const token = k + ":" + n;
        if (used.has(token)) return Promise.resolve(false);
        used.add(token);
        return Promise.resolve(true);
      },
    },
    count: () => consumed,
  };
}
Deno.test("published synthetic context vector and ASCII role sorting", async () => {
  assert(
    await galleryContextDigest(context) === body.authorizationContextSha256,
  );
  assert(
    await galleryContextDigest({
      ...context,
      requiredRoleIds: ["9000000000000000", "10000000000000000"],
    }) === "70e0d0f32e819025ab8b35831e2ccd53fc2d6a95599141d4fd7761a6d79fdbab",
  );
  assert(
    await galleryContextDigest({
      ...context,
      requiredRoleIds: ["9000000000000003", "9000000000000003"],
    }) === null,
  );
});
Deno.test("valid exact signature, replay fails and nonce store unavailable is 503", async () => {
  const { config, count } = options();
  assert(
    (await verifyGalleryIngest(await request(JSON.stringify(body)), config)).ok,
  );
  const replay = await verifyGalleryIngest(
    await request(JSON.stringify(body)),
    config,
  );
  assert(!replay.ok && replay.status === 401 && count() === 2);
  const unavailable = await verifyGalleryIngest(
    await request(JSON.stringify(body)),
    {
      ...config,
      consumeNonce: () => Promise.reject(new Error()),
    },
  );
  assert(!unavailable.ok && unavailable.status === 503);
});
Deno.test("invalid signature, origin, path, timestamp, body and legacy ambiguity precede nonce", async () => {
  const { config, count } = options();
  const cases = [
    request(JSON.stringify(body), {
      "x-mochirii-gallery-signature": "v1=" + "0".repeat(64),
    }),
    request(JSON.stringify(body), {}, origin + GALLERY_INGEST_PATH + "?x=1"),
    request(
      JSON.stringify(body),
      {},
      "https://wrong.synthetic.test" + GALLERY_INGEST_PATH,
    ),
    request(JSON.stringify(body), {
      "x-mochirii-gallery-timestamp": "1789999900",
    }),
    request(JSON.stringify(body), { "x-mochirii-reaper-secret": "legacy" }),
    request("\ufeff" + JSON.stringify(body)),
    request("a".repeat(16385)),
  ];
  for (const req of cases) {
    assert(!(await verifyGalleryIngest(await req, config)).ok);
  }
  assert(count() === 0);
});
Deno.test("strict payload consent, exact shape, attachment channel, type/size and context", async () => {
  for (
    const changes of [
      { unknown: true },
      { instagramOptIn: "true" },
      { mimeType: "image/jpeg" },
      { sizeBytes: 8388609 },
      { title: " leading" },
      { title: "A".repeat(81) },
      { caption: "B".repeat(301) },
      { caption: "a\nb" },
      { authorizationContextSha256: "a".repeat(64) },
      {
        attachmentUrl: body.attachmentUrl.replace(
          "9000000000000002",
          "9000000000000008",
        ),
      },
      { discordUserId: "18446744073709551616" },
      { caption: "\ufeff" },
    ]
  ) {
    const { config, count } = options();
    assert(
      !(await verifyGalleryIngest(
        await request(JSON.stringify({ ...body, ...changes })),
        config,
      )).ok,
    );
    // Raw U+FEFF is rejected even before consumption.
    assert(count() <= 1);
  }
  const { config, count } = options();
  assert(
    !(await verifyGalleryIngest(
      await request(
        JSON.stringify(body).replace(
          '"instagramOptIn":false',
          '"instagramOptIn":true,"instagramOptIn":false',
        ),
      ),
      config,
    )).ok,
  );
  assert(count() === 1);
});
Deno.test("key configuration fails closed", () => {
  assert(parseGalleryKeys(JSON.stringify({ primary: key }))?.primary === key);
  assert(
    !parseGalleryKeys('{"primary":"' + key + '","primary":"' + key + '"}'),
  );
  assert(!parseGalleryKeys(JSON.stringify({ primary: key, secondary: key })));
  assert(!parseGalleryKeys(JSON.stringify({ primary: "short" })));
});

Deno.test("exact Reaper repository signer vector interoperates; normalized request-target limitation is explicit", async () => {
  // Synthetic vector in Reaper contracts/fixtures/gallery-ingest-hmac-v1.json.
  const raw =
    '{"guildId":"100000000000000001","channelId":"100000000000000003","messageId":"100000000000000005","attachmentId":"100000000000000007","discordUserId":"100000000000000006","attachmentUrl":"https://cdn.discordapp.com/attachments/100000000000000003/100000000000000007/image.jpg","mimeType":"image/jpeg","sizeBytes":12345,"originalFilename":"image.jpg","title":"Lantern Moment","caption":"A gallery submission.","instagramOptIn":false,"authorizationContextVersion":"discord-gallery-authorization-context.v1","authorizationContextSha256":"32e93e5487862efcf892c76fb4573a5f511c17cfc059ef3c99c4f15a40760050"}';
  const config = {
    allowedOrigin: origin,
    keys: { primary: key },
    nowMs,
    context: {
      guildId: "100000000000000001",
      channelId: "100000000000000003",
      requiredRoleIds: ["100000000000000008", "100000000000000009"],
    },
    consumeNonce: () => Promise.resolve(true),
  };
  const fixtureHeaders = {
    ...headers,
    "x-mochirii-gallery-signature":
      "v1=3c8def2e853b0632d5844ecef82f1845553b63fed916ace7f4c6f91b3c829ad5",
  };
  const req = (url: string, extra = {}) =>
    new Request(url, {
      method: "POST",
      body: raw,
      headers: { ...fixtureHeaders, ...extra },
    });
  assert(
    (await verifyGalleryIngest(req(origin + GALLERY_INGEST_PATH), config)).ok,
  );
  assert(
    !(await verifyGalleryIngest(
      req(origin + "/functions/v1/%73ubmit-discord-gallery-image"),
      config,
    )).ok,
  );
  assert(
    !(await verifyGalleryIngest(
      req(origin + GALLERY_INGEST_PATH, {
        "x-mochirii-gallery-nonce": nonce + "," + nonce,
      }),
      config,
    )).ok,
  );
  // WHATWG normalizes this alias before delivery; the Edge request cannot recover
  // a raw target. Actual gateway normalization remains an activation gate.
  const collapsed = req(origin + "/alias/.." + GALLERY_INGEST_PATH);
  assert(collapsed.url === origin + GALLERY_INGEST_PATH);
  assert((await verifyGalleryIngest(collapsed, config)).ok);
});

Deno.test("signed exact Gallery limits, consent integrity and authorization role binding", async () => {
  const maximum = JSON.stringify({
    ...body, title: "A".repeat(80), caption: "B".repeat(300),
    sizeBytes: 8 * 1024 * 1024, instagramOptIn: true,
  });
  const { config, count } = options();
  const original = await request(maximum);
  const tampered = new Request(original.url, {
    method: "POST", headers: original.headers, body: maximum.replace("true", "false"),
  });
  const changed = await verifyGalleryIngest(tampered, config);
  assert(!changed.ok && changed.status === 401 && count() === 0);
  const exact = await verifyGalleryIngest(original, config);
  assert(exact.ok && exact.payload.instagramOptIn && count() === 1);
  for (const requiredRoleIds of [
    ["9000000000000003"], ["9000000000000004", "9000000000000004"],
    ["9000000000000004", "9000000000000009"],
  ]) {
    const denied = await verifyGalleryIngest(await request(maximum), {
      ...options().config, context: { ...context, requiredRoleIds },
    });
    assert(!denied.ok);
  }
});
