import { submitGalleryImage } from "./index.ts";

const config = {
  supabaseUrl: "https://gallery.example.invalid",
  serviceRoleKey: "synthetic-service-key",
  ingestSecret: "synthetic-ingest-key",
  configuredGuildId: "1078630751077142608",
  configuredChannelId: "100000000000000001",
  configuredRequiredRoleIds: ["1468659807736299520", "1078630751077142615"],
};
const attachmentId = "100000000000000003";
const marker = "do-not-log-this-test-marker";
const url = `https://cdn.discordapp.com/attachments/${config.configuredChannelId}/${attachmentId}/image.png?hm=${marker}`;
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const payload = {
  guildId: config.configuredGuildId, channelId: config.configuredChannelId, messageId: "100000000000000002",
  attachmentId, discordUserId: "100000000000000004", attachmentUrl: url, sizeBytes: png.length,
  mimeType: "image/jpeg", originalFilename: "image.png",
};
const profile = {
  id: "10000000-0000-4000-8000-000000000001", member_status: "active",
  has_required_discord_roles: true, discord_roles: config.configuredRequiredRoleIds,
  discord_verified_at: new Date().toISOString(),
};
const submission = { id: "10000000-0000-4000-8000-000000000002", status: "pending", created_at: profile.discord_verified_at };

function assert(value: unknown, message = "assertion failed"): asserts value {
  if (!value) throw new Error(message);
}

function attachment(body: BodyInit | null = png, headers: HeadersInit = {}, status = 200, target = url) {
  const result = new Response(body, { status, headers, statusText: marker });
  Object.defineProperty(result, "url", { value: target });
  return result;
}

type Options = {
  metadata?: Record<string, unknown>;
  raw?: string;
  secret?: string;
  download?: () => Response;
  duplicate?: boolean;
  denied?: boolean;
  rejectedUpload?: boolean;
  insert?: () => Response;
  references?: () => Response;
};

// Use the real client and replace its only transport. Tests have no network or environment permissions.
async function exercise(options: Options = {}) {
  const calls: string[] = [];
  const logs: string[] = [];
  const inserted: Record<string, unknown>[] = [];
  const faults: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    if (target.href === url) {
      calls.push("download");
      if (init?.redirect !== "manual" || !init.signal || new Headers(init.headers).has("authorization")) faults.push("download contract");
      return options.download?.() ?? attachment();
    }
    if (target.origin !== config.supabaseUrl) faults.push("unknown origin");
    if (target.pathname === "/rest/v1/member_profiles") {
      calls.push("profile");
      return Response.json(options.denied ? [] : [profile]);
    }
    if (target.pathname === "/rest/v1/gallery_submissions") {
      if (method === "POST") {
        calls.push("insert");
        inserted.push(await new Request(input, init).json());
        return options.insert?.() ?? Response.json([submission], { status: 201 });
      }
      if (target.searchParams.has("storage_path")) {
        calls.push("references");
        if (target.searchParams.get("storage_bucket") !== "eq.member-gallery" ||
          target.searchParams.get("storage_path") !== "eq." + inserted[0].storage_path) faults.push("path mismatch");
        return options.references?.() ?? Response.json([]);
      }
      calls.push("duplicate");
      return Response.json(options.duplicate ? [submission] : []);
    }
    if (target.pathname.startsWith("/storage/v1/object/member-gallery/") && method === "POST") {
      calls.push("upload");
      if (new Headers(init?.headers).get("x-upsert") !== "false") faults.push("upsert mismatch");
      return options.rejectedUpload ? Response.json({ message: marker }, { status: 409 }) : Response.json({ Key: "synthetic" });
    }
    if (target.pathname === "/storage/v1/object/member-gallery" && method === "DELETE") {
      calls.push("cleanup");
      if (JSON.stringify(JSON.parse(String(init?.body)).prefixes) !== JSON.stringify([inserted[0].storage_path])) faults.push("cleanup mismatch");
      return Response.json([]);
    }
    faults.push("unexpected request");
    throw new Error(marker);
  };
  const request = new Request("https://ingress.example.invalid", {
    method: "POST",
    headers: { "content-type": "application/json", "x-mochirii-reaper-secret": options.secret ?? config.ingestSecret },
    body: options.raw ?? JSON.stringify({ ...payload, ...options.metadata }),
  });
  const original = console.error;
  try {
    console.error = (...args: unknown[]) => logs.push(JSON.stringify(args));
    const response = await submitGalleryImage(request, config, fetchImpl);
    const text = await response.text();
    assert(![marker, profile.id, config.ingestSecret, config.serviceRoleKey].some((value) =>
      text.includes(value) || logs.join("").includes(value)), "disclosed private details");
    assert(faults.length === 0, faults.join(", "));
    return { status: response.status, body: JSON.parse(text), calls, inserted };
  } finally {
    console.error = original;
  }
}

Deno.test("rejects unauthenticated, oversized, malformed and ineligible submissions before download", async () => {
  const bad = await exercise({ secret: "" });
  assert(bad.status === 401 && !bad.calls.length);
  for (const options of [
    { raw: JSON.stringify({ ...payload, title: "a".repeat(65536) }) },
    { raw: JSON.stringify(payload).slice(0, -1) + ',"instagramOptIn":true,"instagramOptIn":false}' },
    { metadata: { title: "a".repeat(81) } }, { metadata: { caption: "b".repeat(301) } },
    { metadata: { instagramOptIn: "true" } }, { metadata: { instagramOptIn: null } },
    { metadata: { attachmentUrl: url.replace(config.configuredChannelId, "100000000000000005") } },
    ...[0, 0.5, 8_388_609, 52_428_801, "8"].map((sizeBytes) => ({ metadata: { sizeBytes } })),
    ...[url.replace("cdn.", "other."), url.replace("cdn.", "user@cdn."), url.replace(".com/", ".com:81/"),
      url.replace(attachmentId, "100000000000000005"), url + "#fragment", url.replace("/attachments/", "/x/attachments/")]
      .map((attachmentUrl) => ({ metadata: { attachmentUrl } })),
  ]) {
    const result = await exercise(options);
    assert(result.status === 400 && !result.calls.length);
  }
  const denied = await exercise({ denied: true });
  assert(denied.status === 403 && !denied.calls.includes("download"));
});

Deno.test("streams exact bounded bytes, sniffs advisory MIME, queues privately once and leaves duplicate consent unchanged", async () => {
  const result = await exercise({ download: () => attachment(new ReadableStream({
    start(controller) {
      for (const byte of png) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  })) });
  assert(result.status === 200 && !result.body.duplicate, result.calls.join(", "));
  assert(result.calls.join() === "duplicate,profile,download,upload,insert");
  const row = result.inserted[0];
  assert(row.status === "pending" && row.mime_type === "image/png" && row.size_bytes === png.length);
  assert(row.instagram_opt_in === false && row.instagram_opt_in_at === null);
  const explicit = await exercise({ metadata: { title: "a".repeat(80), caption: "b".repeat(300), instagramOptIn: true } });
  assert(explicit.status === 200 && explicit.inserted[0].status === "pending");
  assert(explicit.inserted[0].instagram_opt_in === true && explicit.inserted[0].instagram_opt_in_source === "discord_slash_command");
  const retry = await exercise({ duplicate: true, metadata: { instagramOptIn: true } });
  assert(retry.status === 200 && retry.body.duplicate && retry.calls.join() === "duplicate");
});

Deno.test("cancels at first excess byte even without a header or with a false exact length", async () => {
  for (const length of [null, "8", "9", "8.0", "52428801"]) {
    let cancelled = false;
    let reads = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(++reads === 1 ? png : Uint8Array.of(0)); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    const result = await exercise({ download: () => attachment(stream, length ? { "content-length": length } : {}) });
    assert(result.status === (length === "52428801" ? 413 : 400));
    assert(cancelled && !stream.locked && reads === (length === null || length === "8" ? 2 : 0));
    assert(!result.calls.includes("upload"));
  }
});

Deno.test("rejects short, invalid, redirected, failed and interrupted attachments without leaking details", async () => {
  for (const download of [
    () => attachment(png.slice(0, 7)), () => attachment(new Uint8Array(8)), () => attachment(null),
    () => attachment(png, {}, 302), () => attachment(png, {}, 200, url + "changed"),
    () => { throw new Error(marker); },
    () => attachment(new ReadableStream({ start(controller) { controller.error(new Error(marker)); } })),
  ]) {
    const result = await exercise({ download });
    assert([400, 502].includes(result.status) && !result.calls.includes("upload"));
  }
});

Deno.test("ambiguous inserts and rejected uploads never delete a potentially committed original", async () => {
  const failed = await exercise({ rejectedUpload: true });
  assert(failed.status === 500 && failed.calls.join() === "duplicate,profile,download,upload,duplicate");
  for (const insert of [
    () => Response.json([]), () => Response.json({ code: "23505", message: marker }, { status: 502 }),
    () => { throw new Error(marker); },
  ]) {
    const result = await exercise({ insert });
    assert(result.status === 500 && result.calls.at(-1) === "insert");
  }
});

Deno.test("only a confirmed constraint rejection and empty successful path lookup allow targeted cleanup", async () => {
  const insert = () => Response.json({ code: "23505", message: marker }, { status: 409 });
  for (const references of [
    () => Response.json([submission]), () => Response.json({ message: marker }, { status: 403 }),
    () => new Response(null, { status: 204 }),
  ]) {
    const result = await exercise({ insert, references });
    assert(result.status === 500 && result.calls.at(-1) === "references");
  }
  const result = await exercise({ insert });
  assert(result.status === 500 && result.calls.join() === "duplicate,profile,download,upload,insert,references,cleanup");
});

Deno.test("signed receiver requires replay and reservation before download, retains uncertain objects and never falls back", async () => {
  const { galleryContextDigest, GALLERY_INGEST_PATH } = await import("../_shared/discord-gallery-v1-receiver.ts");
  const secret = "synthetic-v1-key-material".repeat(2), origin = "https://receiver.synthetic.test";
  const signedConfig = { ...config, ingressOrigin:origin, ingestProtocol:"hmac-v1", hmacKeysJson:JSON.stringify({fixture:secret}) };
  const auth = await galleryContextDigest({guildId:config.configuredGuildId,channelId:config.configuredChannelId,requiredRoleIds:config.configuredRequiredRoleIds});
  const body=JSON.stringify({...payload,mimeType:"image/png",title:"Synthetic",caption:null,instagramOptIn:false,
    authorizationContextVersion:"discord-gallery-authorization-context.v1",authorizationContextSha256:auth});
  const encoder=new TextEncoder();
  const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,"0")).join("");
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const timestamp=Math.floor(Date.now()/1000).toString();
  async function signedRequest() {
    const nonce=hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
    const digest=hex(await crypto.subtle.digest("SHA-256",encoder.encode(body)));
    const signature=hex(await crypto.subtle.sign("HMAC",key,encoder.encode(["v1","fixture","POST",GALLERY_INGEST_PATH,timestamp,nonce,digest].join("\n"))));
    return new Request(origin+GALLERY_INGEST_PATH,{method:"POST",body,headers:{"content-type":"application/json",
      "x-mochirii-gallery-key-id":"fixture","x-mochirii-gallery-timestamp":timestamp,"x-mochirii-gallery-nonce":nonce,
      "x-mochirii-gallery-signature":"v1="+signature}});
  }
  const uploadId="10000000-0000-4000-8000-000000000011",writerId="10000000-0000-4000-8000-000000000012";
  const path=profile.id+"/tus-v1/"+uploadId+".png";
  for (const mode of ["ok","replay","denied","upload-uncertain","duplicate","mime-mismatch","nonce-down","invalid-path","invalid-receipt","published","wrong-writer","held"]) {
    const calls:string[]=[];
    const transport:typeof fetch=async(input,init)=>{
      const target=new URL(input instanceof Request?input.url:String(input));
      if(target.href===url){
        calls.push("download");
        assert(init?.redirect==="manual" && !new Headers(init.headers).has("authorization"));
        return attachment(png,{"content-type":mode==="mime-mismatch"?"image/jpeg":"image/png"});
      }
      if(target.pathname.endsWith("/discord_gallery_v1_consume_nonce")) {
        calls.push("nonce");
        if (mode==="nonce-down") return Response.json(null);
        return Response.json(mode!=="replay");
      }
      if(target.pathname.endsWith("/discord_gallery_v1_reserve")){
        calls.push("reserve");
        const sent=await new Request(input,init).json();
        assert(!Object.hasOwn(sent.p_meta,"attachmentUrl") && sent.p_meta.instagramOptIn===false);
        if (mode==="held") return Response.json({ok:true,state:"held"});
        if (mode==="invalid-receipt") return Response.json({ok:true,state:"submitted",submissionId:uploadId});
        return Response.json(mode==="denied"?{ok:false}:mode==="duplicate"?{ok:true,state:"submitted",submissionId:uploadId,status:"pending",createdAt:"2027-01-01"}:
          {ok:true,state:"reserved",uploadId,writerId,path:mode==="invalid-path"?path+".jpg":path});
      }
      if(target.pathname.startsWith("/storage/v1/object/member-gallery/")){
        calls.push("upload");
        assert(target.pathname==="/storage/v1/object/member-gallery/"+path && init?.method==="POST");
        assert(new Headers(init?.headers).get("x-upsert")==="false");
        return mode==="upload-uncertain"?Response.json({message:"uncertain"},{status:500}):Response.json({Key:"synthetic"});
      }
      if(target.pathname.endsWith("/discord_gallery_v1_complete")){
        calls.push("complete");const sent=await new Request(input,init).json();
        assert(sent.p_id===uploadId&&sent.p_writer===writerId&&sent.p_digest===hex(await crypto.subtle.digest("SHA-256",png)));
        return Response.json({ok:true,state:"submitted",submissionId:mode==="wrong-writer"?writerId:uploadId,
          status:mode==="published"?"approved":"pending",createdAt:"2027-01-01"});
      }
      throw new Error("Unexpected synthetic transport");
    };
    const result=await submitGalleryImage(await signedRequest(),signedConfig,transport);
    const expected=({ok:["nonce","reserve","download","upload","complete"],replay:["nonce"],denied:["nonce","reserve"],
      "nonce-down":["nonce"],"invalid-path":["nonce","reserve"],"invalid-receipt":["nonce","reserve"],held:["nonce","reserve"],
      published:["nonce","reserve","download","upload","complete"],"wrong-writer":["nonce","reserve","download","upload","complete"],
      "upload-uncertain":["nonce","reserve","download","upload"],duplicate:["nonce","reserve"],"mime-mismatch":["nonce","reserve","download"]} as Record<string,string[]>)[mode];
    assert(JSON.stringify(calls)===JSON.stringify(expected),mode+":"+JSON.stringify(calls));
    assert(result.ok===(mode==="ok"||mode==="duplicate"),mode+":"+result.status);
    assert(result.headers.get("cache-control")==="no-store");
    const reply=await result.json();
    assert(reply.ok===result.ok);
    if (result.ok) assert(reply.duplicate===(mode==="duplicate") && reply.data.status==="pending");
    else assert(["invalid_request","invalid_discord_submission","invalid_attachment_content","verification_unavailable"].includes(reply.error));
  }
});
