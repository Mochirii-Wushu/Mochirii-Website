import { createHash, randomBytes, randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { personas, sessionLifetime } from "./fixture-config.ts";
import { cakePolicy, setupTasks, validSetup } from "./setup.ts";
import { fitsSlot, missingOffers, reviewById } from "../member-perks/jade-expansion.ts";
import type { EquipmentSlot, FixtureClaim, FixturePersona, JadeAccount, JadeMutation, JadePavilionResult, LedgerEntry, RewardId } from "./types.ts";

const applicationId = 0x4a414445;

function transaction<T>(db: DatabaseSync, work: () => T, readOnly = false): T {
  db.exec(readOnly ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    const value = work();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openFixtureStore(path: string) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF;");
    const marker = () => db.prepare("PRAGMA application_id").get()?.application_id;
    if (marker() !== applicationId) {
      transaction(db, () => {
        if (marker() === applicationId) return;
        const tables = db.prepare("SELECT count(*) AS count FROM sqlite_schema").get()?.count;
        if (marker() !== 0 || tables !== 0 || (path !== ":memory:" && statSync(path).size !== 0)) {
          throw new Error("Not a Jade fixture database");
        }
        db.exec(`
          PRAGMA application_id = ${applicationId};
          CREATE TABLE owners (
            id TEXT PRIMARY KEY, persona TEXT NOT NULL, display_consent INTEGER NOT NULL DEFAULT 0
              CHECK (display_consent IN (0, 1))
          ) STRICT;
          CREATE TABLE sessions (
            digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES owners(id), expires_at INTEGER NOT NULL
          ) STRICT;
          CREATE TABLE ledger (
            id INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES owners(id), reason TEXT NOT NULL,
            request_id TEXT NOT NULL, delta INTEGER NOT NULL, time TEXT NOT NULL,
            reward TEXT, version TEXT, reverses INTEGER UNIQUE REFERENCES ledger(id), UNIQUE (owner, request_id)
          ) STRICT;
          CREATE TRIGGER preserve_ledger_update BEFORE UPDATE ON ledger
            BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
          CREATE TRIGGER preserve_ledger_delete BEFORE DELETE ON ledger
            BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
          CREATE TABLE entitlements (
            owner TEXT NOT NULL REFERENCES owners(id), reward TEXT NOT NULL, version TEXT NOT NULL,
            ledger_entry INTEGER NOT NULL UNIQUE REFERENCES ledger(id), PRIMARY KEY(owner, reward)
          ) STRICT;
          CREATE TABLE equipment (
            owner TEXT NOT NULL, slot TEXT NOT NULL, reward TEXT NOT NULL, PRIMARY KEY(owner, slot),
            FOREIGN KEY(owner, reward) REFERENCES entitlements(owner, reward)
          ) STRICT;
          CREATE TABLE mutations (
            owner TEXT NOT NULL REFERENCES owners(id), request_id TEXT NOT NULL, payload TEXT NOT NULL,
            status TEXT NOT NULL, PRIMARY KEY(owner, request_id)
          ) STRICT;
        `);
      });
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function tokenDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function findOwner(db: DatabaseSync, token?: string) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
  const row = db.prepare("SELECT owner FROM sessions WHERE digest = ? AND expires_at > ?")
    .get(tokenDigest(token), Date.now());
  return row?.owner as string | undefined;
}

function balance(db: DatabaseSync, owner: string) {
  return Number(db.prepare("SELECT coalesce(sum(delta), 0) AS cakes FROM ledger WHERE owner = ?").get(owner)?.cakes);
}

function readAccount(db: DatabaseSync, owner: string): JadeAccount {
  const profile = db.prepare("SELECT persona, display_consent FROM owners WHERE id = ?").get(owner);
  const persona = profile?.persona as FixturePersona;
  const equipped = db.prepare("SELECT slot, reward FROM equipment WHERE owner = ? ORDER BY slot").all(owner);
  const rows = db.prepare(`
    SELECT id, reason, reward, delta, time FROM ledger WHERE owner = ? ORDER BY id DESC
  `).all(owner);
  const ledger = rows.map((row): LedgerEntry => {
    const reward = reviewById.get(String(row.reward));
    const setupTask = setupTasks.find(task => row.reason === "setup:" + task);
    if (setupTask) return {
      id: Number(row.id), label: "Account setup", cakes: Number(row.delta), time: String(row.time), rewardId: null, setupTask,
    };
    const label = row.reason === "guide"
      ? "Guide contribution"
      : row.reason === "correction"
      ? "Mochi Cakes correction"
      : row.reason === "onboarding"
      ? "Starting balance"
      : `${row.reason === "reversal" ? "Reversed" : "Redeemed"} ${reward?.name ?? "a reward"}`;
    return { id: Number(row.id), label, cakes: Number(row.delta), time: String(row.time), rewardId: reward?.id ?? null };
  });

  return {
    persona,
    displayName: personas[persona].name,
    balance: balance(db, owner),
    owned: db.prepare("SELECT reward FROM entitlements WHERE owner = ? ORDER BY ledger_entry")
      .all(owner).map((entry) => entry.reward as RewardId),
    equipped: Object.fromEntries(equipped.map((entry) => [entry.slot, entry.reward])) as Partial<Record<EquipmentSlot, RewardId>>,
    publicDisplay: profile?.display_consent === 1,
    ledger,
  };
}

export function createFixtureSession(db: DatabaseSync, persona: FixturePersona, existing?: string) {
  return transaction(db, () => {
    const active = findOwner(db, existing);
    if (active) return { account: readAccount(db, active) };
    const owner = randomUUID();
    const token = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO owners (id, persona) VALUES (?, ?)").run(owner, persona);
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(tokenDigest(token), owner, Date.now() + sessionLifetime * 1000);
    db.prepare("INSERT INTO ledger (owner, reason, request_id, delta, time) VALUES (?, 'onboarding', 'onboarding', ?, ?)")
      .run(owner, personas[persona].openingCakes, new Date().toISOString());
    return { account: readAccount(db, owner), token };
  });
}

export function readFixtureSession(db: DatabaseSync, token?: string): JadePavilionResult {
  return transaction(db, () => {
    const owner = findOwner(db, token);
    return owner ? { status: "ok", account: readAccount(db, owner) } : { status: "session-required" };
  }, true);
}

export function closeFixtureSession(db: DatabaseSync, token: string) {
  db.prepare("DELETE FROM sessions WHERE digest = ?").run(tokenDigest(token));
}

function payloadFor(mutation: JadeMutation | FixtureClaim) {
  switch (mutation.operation) {
    case "setup": return JSON.stringify(["setup", mutation.task]);
    case "claim-guide":
    case "correct-guide": return JSON.stringify([mutation.operation]);
    case "redeem": return JSON.stringify(["redeem", mutation.rewardId]);
    case "equip": return JSON.stringify(["equip", mutation.slot, mutation.rewardId]);
    case "consent": return JSON.stringify(["consent", mutation.enabled]);
  }
}

function changeFixture(
  db: DatabaseSync,
  owner: string,
  mutation: JadeMutation | FixtureClaim,
): "ok" | "invalid" | "insufficient" | "not-owned" | "conflict" {
  if (mutation.operation === "setup") {
    const key = "setup:" + mutation.task;
    const row = db.prepare(`INSERT INTO ledger (owner, reason, request_id, delta, time)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner, request_id) DO NOTHING`)
      .run(owner, key, key, cakePolicy.setup.rate, new Date().toISOString());
    return row.changes ? "ok" : "conflict";
  }
  if (mutation.operation === "claim-guide") {
    // One pre-approved contribution per fictional owner, independent of request retries.
    db.prepare(`INSERT INTO ledger (owner, reason, request_id, delta, time)
      VALUES (?, 'guide', 'approved-guide', 5, ?) ON CONFLICT(owner, request_id) DO NOTHING`)
      .run(owner, new Date().toISOString());
    return "ok";
  }
  if (mutation.operation === "correct-guide") {
    const credit = db.prepare("SELECT id FROM ledger WHERE owner = ? AND reason = 'guide'").get(owner);
    if (!credit) return "invalid";
    if (db.prepare("SELECT 1 FROM ledger WHERE owner = ? AND reverses = ?").get(owner, credit.id)) return "ok";
    const spent = db.prepare("SELECT 1 FROM ledger WHERE owner = ? AND id > ? AND delta < 0").get(owner, credit.id);
    if (spent || balance(db, owner) < 5) return "insufficient";
    db.prepare(`INSERT INTO ledger (owner, reason, request_id, delta, time, reverses)
      VALUES (?, 'correction', 'corrected-guide', -5, ?, ?)`).run(owner, new Date().toISOString(), credit.id);
    return "ok";
  }
  if (mutation.operation === "consent") {
    db.prepare("UPDATE owners SET display_consent = ? WHERE id = ?").run(Number(mutation.enabled), owner);
    return "ok";
  }
  if (mutation.operation === "equip") {
    if (mutation.rewardId === null) {
      db.prepare("DELETE FROM equipment WHERE owner = ? AND slot = ?").run(owner, mutation.slot);
      return "ok";
    }
    const offer = reviewById.get(mutation.rewardId);
    if (!offer || !fitsSlot(mutation.slot, offer)) return "invalid";
    if (!db.prepare("SELECT 1 FROM entitlements WHERE owner = ? AND reward = ?").get(owner, offer.id)) return "not-owned";
    if (offer.slot === "sticker") {
      // The three-piece Lotus Hello occupies the full strip. Single stickers may move between slots.
      if (offer.id === "lotus-hello") {
        db.prepare("DELETE FROM equipment WHERE owner = ? AND slot IN ('sticker', 'sticker-2', 'sticker-3')").run(owner);
      } else {
        db.prepare("DELETE FROM equipment WHERE owner = ? AND reward IN ('lotus-hello', ?)").run(owner, offer.id);
      }
    }
    db.prepare(`
      INSERT INTO equipment VALUES (?, ?, ?)
      ON CONFLICT(owner, slot) DO UPDATE SET reward = excluded.reward
    `).run(owner, mutation.slot, offer.id);
    return "ok";
  }
  const owned = db.prepare("SELECT reward FROM entitlements WHERE owner = ?").all(owner);
  const missing = missingOffers(mutation.rewardId, owned.map((row) => String(row.reward)));
  if (!missing) return "invalid";
  if (balance(db, owner) < missing.reduce((total, item) => total + item.cost, 0)) return "insufficient";
  const debit = db.prepare(`
    INSERT INTO ledger (owner, reason, request_id, delta, time, reward, version)
    VALUES (?, 'redemption', ?, ?, ?, ?, ?)
  `);
  const grant = db.prepare("INSERT INTO entitlements VALUES (?, ?, ?, ?)");
  const time = new Date().toISOString();
  for (const item of missing) {
    const key = item.id === mutation.rewardId ? mutation.requestId : mutation.requestId + ":" + item.id;
    const entry = debit.run(owner, key, -item.cost, time, item.id, item.version);
    grant.run(owner, item.id, item.version, entry.lastInsertRowid);
  }
  return "ok";
}

export function mutateFixture(db: DatabaseSync, token: string, mutation: JadeMutation | FixtureClaim): JadePavilionResult {
  return transaction(db, () => {
    const owner = findOwner(db, token);
    if (!owner) return { status: "session-required" };
    if (mutation.operation === "setup") {
      if (!validSetup(mutation.task, mutation.answer)) return { status: "invalid" };
      if (mutation.persona !== db.prepare("SELECT persona FROM owners WHERE id = ?").get(owner)?.persona) {
        return { status: "conflict" };
      }
    }
    const payload = payloadFor(mutation);
    const prior = db.prepare("SELECT payload, status FROM mutations WHERE owner = ? AND request_id = ?")
      .get(owner, mutation.requestId);
    if (prior && prior.payload !== payload) return { status: "conflict" };
    const status = prior
      ? prior.status as ReturnType<typeof changeFixture>
      : changeFixture(db, owner, mutation);
    if (!prior) db.prepare("INSERT INTO mutations VALUES (?, ?, ?, ?)").run(owner, mutation.requestId, payload, status);
    return status === "ok" ? { status, account: readAccount(db, owner) } : { status };
  });
}

// The fixture runner may reverse a redemption. Member-facing actions cannot call this function.
export function reverseFixtureRedemption(db: DatabaseSync, token: string, ledgerId: number): JadePavilionResult {
  return transaction(db, () => {
    const owner = findOwner(db, token);
    if (!owner) return { status: "session-required" };
    const original = db.prepare(`
      SELECT reward, version, delta FROM ledger WHERE owner = ? AND id = ? AND reason = 'redemption'
    `).get(owner, ledgerId);
    if (!original) return { status: "not-owned" };
    const prior = db.prepare("SELECT 1 FROM ledger WHERE owner = ? AND reverses = ?").get(owner, ledgerId);
    if (!prior) {
      db.prepare("DELETE FROM equipment WHERE owner = ? AND reward = ?").run(owner, original.reward);
      db.prepare("DELETE FROM entitlements WHERE owner = ? AND ledger_entry = ?").run(owner, ledgerId);
      db.prepare(`
        INSERT INTO ledger (owner, reason, request_id, delta, time, reward, version, reverses)
        VALUES (?, 'reversal', ?, ?, ?, ?, ?, ?)
      `).run(owner, `reversal:${ledgerId}`, -Number(original.delta), new Date().toISOString(), original.reward, original.version, ledgerId);
    }
    return { status: "ok", account: readAccount(db, owner) };
  });
}
