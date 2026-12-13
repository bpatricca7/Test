import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Database access.
 *
 * Postgres in production (DATABASE_URL). With no DATABASE_URL the app runs on
 * PGlite, an embedded Postgres stored in ./.data, so local development needs
 * no setup and runs the exact same SQL.
 */

export interface Row {
  [key: string]: unknown;
}

interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id text PRIMARY KEY,
    credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
    ip_hash text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS ledger (
    id text PRIMARY KEY,
    account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    delta integer NOT NULL,
    reason text NOT NULL,
    ref text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (reason, ref)
  )`,
  `CREATE INDEX IF NOT EXISTS ledger_account ON ledger (account_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS plans (
    id text PRIMARY KEY,
    account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    status text NOT NULL,
    tier text NOT NULL,
    source text NOT NULL DEFAULT 'photo',
    notes text NOT NULL DEFAULT '',
    brief text NOT NULL DEFAULT '',
    change text NOT NULL DEFAULT '',
    parent_id text,
    image text,
    image_mime text,
    title text,
    category text,
    progress jsonb NOT NULL DEFAULT '{}'::jsonb,
    state jsonb NOT NULL DEFAULT '{}'::jsonb,
    plan jsonb,
    usage jsonb NOT NULL DEFAULT '{}'::jsonb,
    error text,
    credits integer NOT NULL DEFAULT 0,
    refunded boolean NOT NULL DEFAULT false,
    is_public boolean NOT NULL DEFAULT false,
    demo boolean NOT NULL DEFAULT false,
    tick_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS plans_account ON plans (account_id, created_at DESC)`,
  // Added after the first release; existing databases pick these up on start.
  `ALTER TABLE plans ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'photo'`,
  `ALTER TABLE plans ADD COLUMN IF NOT EXISTS brief text NOT NULL DEFAULT ''`,
  `ALTER TABLE plans ADD COLUMN IF NOT EXISTS change text NOT NULL DEFAULT ''`,
  `ALTER TABLE plans ADD COLUMN IF NOT EXISTS parent_id text`,
];

async function connect(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  let driver: Driver;
  if (url) {
    const { Pool } = await import("pg");
    const local = /localhost|127\.0\.0\.1/.test(url);
    const pool = new Pool({
      connectionString: url,
      max: 10,
      ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    driver = {
      async query<T>(sql: string, params: unknown[] = []) {
        const res = await pool.query(sql, params);
        return res.rows as T[];
      },
    };
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const setting = process.env.HEWN_DATA_DIR;
    const memory = setting === "memory";
    const dir = setting && !memory ? setting : path.join(process.cwd(), ".data");
    if (!memory) mkdirSync(dir, { recursive: true });
    const lite = memory ? new PGlite() : new PGlite(path.join(dir, "pglite"));
    await lite.waitReady;
    driver = {
      async query<T>(sql: string, params: unknown[] = []) {
        const res = await lite.query(sql, params);
        return res.rows as T[];
      },
    };
  }
  for (const stmt of SCHEMA) await driver.query(stmt);
  return driver;
}

const g = globalThis as unknown as { __hewnDb?: Promise<Driver> };

export function db(): Promise<Driver> {
  if (!g.__hewnDb) {
    g.__hewnDb = connect().catch((err) => {
      g.__hewnDb = undefined;
      throw err;
    });
  }
  return g.__hewnDb;
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db()).query<T>(sql, params);
}

export async function one<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(sql, params))[0] ?? null;
}
