const maximum = 64 * 1024;

export async function readInteractionBytes(request: Pick<Request, "headers" | "body">, byteLimit = maximum): Promise<Uint8Array> {
  if (!Number.isSafeInteger(byteLimit) || byteLimit < 1 || byteLimit > maximum) throw new RangeError();
  const declared = request.headers.get("content-length");
  if (request.headers.has("content-encoding") ||
      (declared !== null && !/^(0|[1-9][0-9]*)$/.test(declared))) throw new SyntaxError("Invalid encoding.");
  if (Number(declared) > byteLimit) throw new RangeError();
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SyntaxError("Incomplete request.")), 1200);
  });
  const bytes = new Uint8Array(byteLimit);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      if (!value.length || used + value.length > byteLimit) throw new RangeError();
      bytes.set(value, used);
      used += value.length;
    }
    if (declared !== null && used !== Number(declared)) throw new SyntaxError("Incomplete body.");
    return bytes.subarray(0, used);
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

// Called only after signature verification. JSON.parse validates grammar.
// A key belongs to its own object, including when two options have the same field names.
export function parseBoundedJsonObject(bytes: Uint8Array) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const scopes: Set<string>[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{" || text[i] === "[") {
      if (scopes.length >= 64) throw new SyntaxError("Too deeply nested.");
      scopes.push(new Set());
    } else if (text[i] === "}" || text[i] === "]") {
      scopes.pop();
    } else if (text[i] === '"') {
      const start = i++;
      for (; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === '"') break;
      }
      let next = i + 1;
      while (next < text.length && /\s/.test(text[next])) next++;
      if (text[next] === ":") {
        const key = JSON.parse(text.slice(start, i + 1));
        const scope = scopes.at(-1);
        if (!scope || scope.has(key)) throw new SyntaxError("Duplicate field.");
        scope.add(key);
      }
    }
  }
  const payload = JSON.parse(text);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new SyntaxError("Expected object.");
  return payload;
}

export function parseInteraction(bytes: Uint8Array): Record<string, unknown> {
  const payload = parseBoundedJsonObject(bytes);
  if (![1, 2, 3, 5].includes(payload.type)) throw new SyntaxError("Unexpected interaction.");
  if (payload.type === 1) return payload;
  const id = (v: unknown) => typeof v === "string" && /^[1-9]\d{15,19}$/.test(v) && BigInt(v) <= 18446744073709551615n;
  const member = payload.member;
  const data = payload.data;
  if (![payload.id, payload.application_id, payload.guild_id, payload.channel_id, member?.user?.id].every(id) ||
      !Array.isArray(member.roles) || member.roles.length > 250 || !member.roles.every(id) ||
      new Set(member.roles).size !== member.roles.length || (member.user.bot !== undefined && member.user.bot !== false) ||
      typeof payload.token !== "string" || !/^[\w.-]{1,512}$/.test(payload.token) ||
      !data || typeof data !== "object" || Array.isArray(data)) throw new SyntaxError("Invalid interaction.");
  if (payload.type === 2) {
    if (data.type !== 1 || typeof data.name !== "string" || !/^[a-z0-9_-]{1,32}$/.test(data.name) ||
        (data.options !== undefined && (!Array.isArray(data.options) || data.options.length > 25))) throw new SyntaxError("Invalid command.");
    const names = new Set<string>();
    for (const option of data.options ?? []) {
      if (typeof option?.name !== "string" || names.has(option.name) ||
          (option.name === "image" ? option.type !== 11 || !id(option.value) :
            ["confirm", "share_to_instagram"].includes(option.name) ? option.type !== 5 || typeof option.value !== "boolean" :
            option.type !== 3 || typeof option.value !== "string")) throw new SyntaxError("Invalid command option.");
      names.add(option.name);
    }
  } else if (typeof data.custom_id !== "string" || data.custom_id.length > 100) throw new SyntaxError("Invalid control.");
  return payload;
}
