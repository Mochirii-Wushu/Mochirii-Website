import { parseInteraction, readInteractionBytes } from "./discord-interaction-body.ts";
import nacl from "tweetnacl";
import { hexToBytes, verifyDiscordSignature } from "./discord-signature.ts";

const encoder = new TextEncoder();

Deno.test("Discord signature helper accepts a valid raw-body signature", () => {
  const keyPair = nacl.sign.keyPair();
  const timestamp = "1780000000";
  const rawBody = JSON.stringify({ type: 1 });
  const message = encoder.encode(`${timestamp}${rawBody}`);
  const signature = nacl.sign.detached(message, keyPair.secretKey);
  const req = signedRequest(timestamp, bytesToHex(signature));

  assert(verifyDiscordSignature(req, rawBody, bytesToHex(keyPair.publicKey), Number(timestamp) * 1000), "valid signature should pass");
});

Deno.test("Discord signature helper rejects stale timestamps and malformed signatures", () => {
  const keyPair = nacl.sign.keyPair();
  const timestamp = "1780000000";
  const rawBody = JSON.stringify({ type: 1 });
  const message = encoder.encode(`${timestamp}${rawBody}`);
  const signature = nacl.sign.detached(message, keyPair.secretKey);

  assert(
    verifyDiscordSignature(signedRequest(timestamp, bytesToHex(signature)), rawBody, bytesToHex(keyPair.publicKey), Number(timestamp) * 1000 + 1_000_000) === false,
    "stale timestamp should fail",
  );
  assert(
    verifyDiscordSignature(signedRequest(timestamp, "not-hex"), rawBody, bytesToHex(keyPair.publicKey), Number(timestamp) * 1000) === false,
    "malformed signature should fail",
  );
});

Deno.test("hexToBytes validates hex input", () => {
  const bytes = hexToBytes("0a10ff");
  assert(bytes?.length === 3, "valid hex should decode");
  assert(hexToBytes("0xz") === null, "invalid hex should reject");
  assert(hexToBytes("abc") === null, "odd-length hex should reject");
});

function signedRequest(timestamp: string, signature: string): Request {
  return new Request("https://example.invalid", {
    method: "POST",
    headers: {
      "x-signature-ed25519": signature,
      "x-signature-timestamp": timestamp,
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("Discord ingress verifies exact bytes, rejects duplicate fields per object, and bounds streams", async () => {
  const read = (body: BodyInit) => readInteractionBytes(new Request("https://edge.test", {method:"POST", body}));
  const input = {type:2, id:"900000000000000001", application_id:"900000000000000002",
    guild_id:"900000000000000003",channel_id:"900000000000000004",member:{user:{id:"900000000000000005"},roles:[]},
    data:{type:1,name:"sync-events",options:[{name:"mode",type:3,value:"preview"},{name:"confirm",type:5,value:false}]},token:"example"};
  const bytes = await read(JSON.stringify(input));
  const pair = nacl.sign.keyPair();
  const sec = "1780000000";
  const signature = nacl.sign.detached(new Uint8Array([...encoder.encode(sec),...bytes]),pair.secretKey);
  const req = signedRequest(sec,bytesToHex(signature));
  assert(verifyDiscordSignature(req,bytes,bytesToHex(pair.publicKey),Number(sec)*1000),"authentic bytes");
  assert(!verifyDiscordSignature(req,new Uint8Array([...bytes,32]),bytesToHex(pair.publicKey),Number(sec)*1000),"tampering");
  assert(parseInteraction(bytes).type === 2, "separate option fields");
  assert((await read("x".repeat(65536))).length === 65536,"maximum bytes");
  for (const body of ['{"type":1,"\\u0074ype":1}', '{"type":1,"data":{"name":"x","name":"y"}}', '{"type":"1"}',
    JSON.stringify({...input,member:{roles:["a"]}}), JSON.stringify({...input,data:{...input.data,options:[{name:"confirm",type:5,value:"false"}]}}),
    "[".repeat(65)+"]".repeat(65), new Uint8Array([0xff]), "x".repeat(65537)]) {
    let failed=false;
    try { parseInteraction(await read(body)); } catch { failed=true; }
    assert(failed,"invalid or oversized request accepted");
  }
  let cancelled = false;
  const parts = new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(32769));},cancel(){cancelled=true;}});
  try {await read(parts);} catch { /* rejected */ }
  assert(cancelled,"oversized body must stop consumption");
});
