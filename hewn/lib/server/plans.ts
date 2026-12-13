import "server-only";
import { nanoid } from "nanoid";
import type { TierId } from "../config";
import { one, query } from "../db";
import type { Plan } from "../plan/build";
import type { PlanFacts } from "../plan/facts";
import type { Design } from "../plan/schema";
import type { PlanSource, ProgressView } from "../types";

/**
 * Plan records: one row per generation, from request to finished booklet.
 * A plan starts from a photo, from a description in words, or as a change to
 * an earlier plan (which is left as it was).
 *
 * `progress` is what the person watching sees. `state` is the generation job's
 * private bookkeeping (which model response it is waiting on, which round it
 * is in), kept in the row so any server process can pick the job up.
 */

export type PlanStatus = "running" | "done" | "failed";
export type { LogLine, RoundReport, Stage } from "../types";
export type Progress = ProgressView;

export interface JobState {
  phase: "triage" | "design";
  round: number;
  /** The model response this job is waiting on. */
  responseId: string | null;
  /** When that response was started and last looked up (ms since epoch). */
  startedAt: number;
  checkedAt: number;
  /** Model calls that failed and were retried. */
  errors: number;
  polishing: boolean;
  /** Best accepted design so far (kept while a polish round runs). */
  best: { design: Design; score: number } | null;
  /** Last submitted design and the engine's reply, for rebuilding the conversation if the chain is lost. */
  last: { design: string; feedback: string } | null;
  /** For a change: the accepted design being changed, as JSON. */
  base?: string | null;
}

export interface Usage {
  calls: number;
  input: number;
  cached: number;
  output: number;
  reasoning: number;
  cost: number;
}

export interface PlanRow {
  id: string;
  account_id: string;
  status: PlanStatus;
  tier: TierId;
  source: PlanSource;
  notes: string;
  brief: string;
  change: string;
  parent_id: string | null;
  image_mime: string | null;
  title: string | null;
  category: string | null;
  progress: Progress;
  state: JobState;
  plan: Plan | null;
  usage: Usage;
  error: string | null;
  credits: number;
  refunded: boolean;
  is_public: boolean;
  demo: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

const COLS = `id, account_id, status, tier, source, notes, brief, change, parent_id, image_mime, title, category, progress, state, plan, usage, error, credits, refunded, is_public, demo, created_at, updated_at`;
const SUMMARY = `id, account_id, status, tier, source, title, category, progress, error, credits, refunded, is_public, demo, created_at, updated_at`;
const JSON_FIELDS = new Set(["progress", "state", "plan", "usage"]);

export const newPlanId = () => nanoid(14);

const RECEIVED: Record<PlanSource, string> = { photo: "Photo received", words: "Description received", change: "Change received" };

export async function createPlan(input: {
  id: string;
  accountId: string;
  tier: TierId;
  rounds: number;
  credits: number;
  demo: boolean;
  source?: PlanSource;
  notes?: string;
  /** The uploaded photo, base64. A change carries its parent's photo along. */
  image?: string | null;
  mime?: string | null;
  /** The description, for a plan made from words. */
  brief?: string;
  /** For a change: what was asked, the plan it was asked of, and that plan's accepted design. */
  change?: string;
  parentId?: string | null;
  base?: Design | null;
  before?: PlanFacts | null;
}): Promise<void> {
  const source = input.source ?? "photo";
  const progress: Progress = {
    stage: "queued",
    round: 0,
    rounds: input.rounds,
    subject: null,
    log: [{ at: new Date().toISOString(), kind: "info", text: RECEIVED[source] }],
    reports: [],
    before: input.before ?? null,
  };
  const state: JobState = {
    // A change starts from a design that is already known to be furniture, so there is nothing to screen.
    phase: source === "change" ? "design" : "triage",
    round: 0,
    responseId: null,
    startedAt: 0,
    checkedAt: 0,
    errors: 0,
    polishing: false,
    best: null,
    last: null,
    base: input.base ? JSON.stringify(input.base) : null,
  };
  const usage: Usage = { calls: 0, input: 0, cached: 0, output: 0, reasoning: 0, cost: 0 };
  await query(
    `INSERT INTO plans (id, account_id, status, tier, source, notes, brief, change, parent_id, image, image_mime, progress, state, usage, credits, demo)
     VALUES ($1, $2, 'running', $3, $4, $5, $6, $7, $8, $9, $10, $11::text::jsonb, $12::text::jsonb, $13::text::jsonb, $14, $15)`,
    [
      input.id,
      input.accountId,
      input.tier,
      source,
      input.notes ?? "",
      input.brief ?? "",
      input.change ?? "",
      input.parentId ?? null,
      input.image ?? null,
      input.image ? (input.mime ?? "image/jpeg") : null,
      JSON.stringify(progress),
      JSON.stringify(state),
      JSON.stringify(usage),
      input.credits,
      input.demo,
    ],
  );
}

export const getPlan = (id: string) => one<PlanRow>(`SELECT ${COLS} FROM plans WHERE id = $1`, [id]);

export const planImage = (id: string) => one<{ image: string | null; image_mime: string | null }>(`SELECT image, image_mime FROM plans WHERE id = $1`, [id]);

export type PlanSummary = Omit<PlanRow, "plan" | "state" | "usage" | "notes" | "brief" | "change" | "parent_id" | "image_mime">;

export const listPlans = (accountId: string) =>
  query<PlanSummary>(`SELECT ${SUMMARY} FROM plans WHERE account_id = $1 ORDER BY created_at DESC LIMIT 60`, [accountId]);

export async function runningCount(accountId: string): Promise<number> {
  const row = await one<{ n: number }>(`SELECT count(*)::int AS n FROM plans WHERE account_id = $1 AND status = 'running'`, [accountId]);
  return row?.n ?? 0;
}

export const runningIds = async () => (await query<{ id: string }>(`SELECT id FROM plans WHERE status = 'running' ORDER BY created_at LIMIT 25`)).map((r) => r.id);

/**
 * Take the job's lease. Only one process works a plan at a time; a lease left
 * behind by a crashed process expires after 75 seconds.
 */
export const claimPlan = (id: string) =>
  one<PlanRow>(
    `UPDATE plans SET tick_at = now()
     WHERE id = $1 AND status = 'running' AND (tick_at IS NULL OR tick_at < now() - interval '75 seconds')
     RETURNING ${COLS}`,
    [id],
  );

export type PlanPatch = Partial<Pick<PlanRow, "status" | "title" | "category" | "progress" | "state" | "plan" | "usage" | "error" | "refunded" | "is_public">>;

/** Write changes and (by default) give the lease back. */
export async function savePlan(id: string, patch: PlanPatch, release = true): Promise<void> {
  const sets: string[] = ["updated_at = now()"];
  const params: unknown[] = [id];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (JSON_FIELDS.has(key)) {
      params.push(value === null ? null : JSON.stringify(value));
      sets.push(`${key} = $${params.length}::text::jsonb`);
    } else {
      params.push(value);
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (release) sets.push("tick_at = NULL");
  await query(`UPDATE plans SET ${sets.join(", ")} WHERE id = $1`, params);
}

export async function setPublic(id: string, accountId: string, isPublic: boolean): Promise<boolean> {
  const rows = await query(`UPDATE plans SET is_public = $3, updated_at = now() WHERE id = $1 AND account_id = $2 AND status = 'done' RETURNING id`, [
    id,
    accountId,
    isPublic,
  ]);
  return rows.length > 0;
}

/** Remove a finished or failed plan. Plans still being generated cannot be deleted. */
export async function deletePlan(id: string, accountId: string): Promise<boolean> {
  const rows = await query(`DELETE FROM plans WHERE id = $1 AND account_id = $2 AND status <> 'running' RETURNING id`, [id, accountId]);
  return rows.length > 0;
}

export const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());
