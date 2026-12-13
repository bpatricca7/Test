import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { nanoid } from "nanoid";
import { FREE_CREDITS, LIMITS } from "../config";
import { one, query } from "../db";

/**
 * Workshops (accounts).
 *
 * A visitor gets an anonymous workshop the first time they need one. The
 * browser holds a random session token in an httpOnly cookie; the database
 * stores only its SHA-256 hash. A recovery key lets the same workshop be
 * opened on another device without collecting an email address.
 */

const COOKIE = "hewn_session";
const YEAR = 60 * 60 * 24 * 365;

export interface Account {
  id: string;
  credits: number;
  created_at: string;
}

/**
 * Signs recovery keys and the ids sent to third parties. The fallback is published in this
 * repository, so a production site holding live payment or model keys refuses to run on it.
 */
function secret(): string {
  const set = process.env.HEWN_SECRET;
  if (set) return set;
  if (process.env.NODE_ENV === "production" && (process.env.STRIPE_SECRET_KEY || process.env.OPENAI_API_KEY)) {
    throw new Error("HEWN_SECRET is not set. Give it a long random value before running with live keys.");
  }
  return "hewn-development-secret-change-me";
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Opaque, stable id for a workshop that is safe to send to third parties. */
export const publicId = (accountId: string) => createHmac("sha256", secret()).update(`pub:${accountId}`).digest("hex").slice(0, 32);

export function recoveryKey(accountId: string): string {
  const mac = createHmac("sha256", secret()).update(`recover:${accountId}`).digest("base64url").slice(0, 22);
  return `${accountId}.${mac}`;
}

async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  return createHmac("sha256", secret()).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

async function setSession(accountId: string) {
  const token = randomBytes(32).toString("base64url");
  await query(`INSERT INTO sessions (token_hash, account_id) VALUES ($1, $2)`, [sha(token), accountId]);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: YEAR,
  });
}

/** The current workshop, or null if this browser does not have one yet. */
export async function currentAccount(): Promise<Account | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const row = await one<Account>(
    `SELECT a.id, a.credits, a.created_at FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = $1`,
    [sha(token)],
  );
  return row;
}

/** The current workshop, creating one (with any free starter credits) if needed. */
export async function ensureAccount(): Promise<Account> {
  const existing = await currentAccount();
  if (existing) return existing;
  const id = nanoid(16);
  const ip = await clientIpHash();
  await query(`INSERT INTO accounts (id, credits, ip_hash) VALUES ($1, 0, $2)`, [id, ip]);
  if (FREE_CREDITS > 0) {
    const recent = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM accounts WHERE ip_hash = $1 AND created_at > now() - interval '30 days'`,
      [ip],
    );
    if ((recent?.n ?? 0) <= LIMITS.freeGrantsPerIp) await grant(id, FREE_CREDITS, "welcome", id);
  }
  await setSession(id);
  return (await one<Account>(`SELECT id, credits, created_at FROM accounts WHERE id = $1`, [id]))!;
}

/** Open an existing workshop in this browser using its recovery key. */
export async function restoreAccount(key: string): Promise<Account | null> {
  const [id, mac] = key.trim().split(".");
  if (!id || !mac || id.length > 40) return null;
  const expect = recoveryKey(id).split(".")[1];
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const row = await one<Account>(`SELECT id, credits, created_at FROM accounts WHERE id = $1`, [id]);
  if (!row) return null;
  await setSession(id);
  return row;
}

/**
 * Add credits. Idempotent on (reason, ref): the ledger insert and the balance
 * update are one statement, so a retried webhook can never grant twice.
 */
export async function grant(accountId: string, amount: number, reason: string, ref: string): Promise<boolean> {
  const rows = await query(
    `WITH ins AS (
       INSERT INTO ledger (id, account_id, delta, reason, ref) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (reason, ref) DO NOTHING RETURNING delta
     )
     UPDATE accounts SET credits = credits + (SELECT delta FROM ins)
     WHERE id = $2 AND EXISTS (SELECT 1 FROM ins) RETURNING credits`,
    [nanoid(), accountId, amount, reason, ref],
  );
  return rows.length > 0;
}

/** Spend credits. Returns false, changing nothing, if the balance is too low. */
export async function debit(accountId: string, amount: number, reason: string, ref: string): Promise<boolean> {
  const rows = await query(
    `WITH upd AS (
       UPDATE accounts SET credits = credits - $3 WHERE id = $2 AND credits >= $3 RETURNING id
     )
     INSERT INTO ledger (id, account_id, delta, reason, ref) SELECT $1, id, -$3, $4, $5 FROM upd RETURNING id`,
    [nanoid(), accountId, amount, reason, ref],
  );
  return rows.length > 0;
}

export interface LedgerRow {
  delta: number;
  reason: string;
  ref: string;
  created_at: string;
}

export const ledgerFor = (accountId: string) =>
  query<LedgerRow>(`SELECT delta, reason, ref, created_at FROM ledger WHERE account_id = $1 ORDER BY created_at DESC LIMIT 50`, [accountId]);
