import {
  allowedImageFilename,
  asArray,
  asRecord,
  attachmentOption,
  validGalleryCommand,
  booleanOption,
  interactionMessage,
  normalizedMime,
  safeString,
  stringOption,
  successMessage,
} from "./discord-interaction-helpers.ts";

Deno.test("Discord interaction helpers build ephemeral messages", async () => {
  const response = interactionMessage("Queued.");
  const body = await response.json();

  assert(response.status === 200, "interaction response should default to 200");
  assert(body.type === 4, "interaction response should be a channel message");
  assert(body.data.content === "Queued.", "message content should be preserved");
  assert(body.data.flags === 64, "message should be ephemeral");
  assert(Array.isArray(body.data.allowed_mentions.parse), "allowed mentions parse list should exist");
  assert(body.data.allowed_mentions.parse.length === 0, "allowed mentions should be disabled");
});

Deno.test("Discord interaction helpers parse command options", () => {
  const data = {
    options: [
      { name: "title", type: 3, value: "A".repeat(120) },
      { name: "share_to_instagram", type: 5, value: true },
      { name: "image", type: 11, value: "123456789012345678" },
    ],
    resolved: {
      attachments: {
        "123456789012345678": {
          filename: "screen.webp",
          content_type: "image/webp",
          url: "https://cdn.example.invalid/screen.webp",
        },
      },
    },
  };

  assert(stringOption(data, "title", 20) === "A".repeat(20), "string options should be trimmed to max length");
  assert(booleanOption(data, "share_to_instagram") === true, "boolean option should parse true");
  assert(attachmentOption(data, "image").filename === "screen.webp", "attachment should resolve by snowflake id");
});

Deno.test("Discord interaction helpers bound gallery upload inputs", () => {
  assert(normalizedMime("image/jpg; charset=utf-8") === "image/jpeg", "image/jpg should normalize to jpeg");
  assert(normalizedMime("image/svg+xml") === null, "svg should not be allowed");
  assert(allowedImageFilename("photo.PNG") === true, "png filename should be allowed");
  assert(allowedImageFilename("payload.zip") === false, "archive filename should be rejected");
  assert(safeString("  hello  ", 3) === "hel", "safeString should trim and bound text");
});

Deno.test("Discord interaction helpers normalize safe records and messages", () => {
  assert(Object.keys(asRecord(null)).length === 0, "null should normalize to empty record");
  assert(asArray("not-list").length === 0, "non-array should normalize to empty array");
  assert(
    successMessage(true, false).includes("Instagram sharing is enabled"),
    "success message should mention enabled Instagram review",
  );
  assert(
    successMessage(false, true).includes("already submitted"),
    "duplicate message should mention existing queue item",
  );
});

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("retry cannot report a different Instagram choice for an existing image", () => {
  const duplicate = successMessage(true, true);
  if (duplicate !== successMessage(false, true) || !duplicate.includes("unchanged")) {
    throw new Error("Duplicate response must preserve the original sharing choice");
  }
});

Deno.test("Gallery command binds the exact image, roles, optional metadata and sharing choice", () => {
  const id = "910000000000000001";
  const member = { roles: [id, "910000000000000002"], user: { bot: false } };
  const image = { name: "image", type: 11, value: id };
  const title = { name: "title", type: 3, value: "A".repeat(80) };
  const caption = { name: "subtitle", type: 3, value: "B".repeat(300) };
  const share = { name: "share_to_instagram", type: 5, value: true };
  const data = { name: "submit", type: 1, options: [image], resolved: { attachments: { [id]: { id } } } };
  assert(validGalleryCommand(data, member), "optional values may be omitted");
  assert(validGalleryCommand({ ...data, options: [image, title, caption, share] }, member), "exact limits");
  for (const options of [[], [share], [image, image], [image, share, share],
    [image, { ...share, value: "true" }], [image, { ...share, name: "confirm" }],
    [image, { ...title, value: title.value + "A" }], [image, { ...caption, value: caption.value + "B" }],
    [image, { ...title, value: "a\nb" }], [image, { ...title, value: " trim" }],
    [image, { ...title, type: 5 }], [image, { ...caption, name: "caption" }]]) {
    assert(!validGalleryCommand({ ...data, options }, member), "malformed option set");
  }
  assert(!validGalleryCommand({ ...data, resolved: { attachments: { [id]: { id: member.roles[1] } } } }, member), "mismatched attachment");
  for (const patch of [{ pending: true }, { user: { bot: true } }, { roles: [id, id] }, { roles: [1] }]) {
    assert(!validGalleryCommand(data, { ...member, ...patch }), "invalid member");
  }
});
