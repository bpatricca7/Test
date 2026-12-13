import type { TierId } from "./config";
import type { Plan } from "./plan/build";
import type { PlanFacts } from "./plan/facts";

/** Shapes shared by the API routes and the browser. No server-only imports here. */

/** How a plan was started: from a photo, from a description, or as a change to an earlier plan. */
export type PlanSource = "photo" | "words" | "change";

export type Stage = "queued" | "reading" | "designing" | "testing" | "revising" | "polishing" | "done" | "failed";

export interface LogLine {
  at: string;
  kind: "info" | "good" | "bad";
  text: string;
}

export interface RoundReport {
  round: number;
  accepted: boolean;
  score: number;
  fails: { title: string; detail: string }[];
  warns: { title: string }[];
  passes: number;
}

export interface ProgressView {
  stage: Stage;
  round: number;
  rounds: number;
  subject: string | null;
  log: LogLine[];
  reports: RoundReport[];
  /** For a change: the plan it started from, in numbers. Owner only. */
  before?: PlanFacts | null;
}

export interface PlanView {
  id: string;
  status: "running" | "done" | "failed";
  tier: TierId;
  source: PlanSource;
  title: string | null;
  category: string | null;
  progress: ProgressView;
  plan: Plan | null;
  error: string | null;
  credits: number;
  refunded: boolean;
  isPublic: boolean;
  /** True when the viewer owns this plan. */
  mine: boolean;
  demo: boolean;
  hasImage: boolean;
  /** The description a words plan was made from. Owner only. */
  brief: string;
  /** The change that was asked for, and the plan it was asked of. Owner only. */
  change: string;
  parentId: string | null;
  createdAt: string;
}

export type PlanCard = Omit<PlanView, "plan" | "hasImage" | "mine" | "brief" | "change" | "parentId">;

export interface LedgerEntry {
  delta: number;
  reason: string;
  planId: string | null;
  at: string;
}

export interface MeView {
  /** Null until this browser has a workshop. */
  credits: number | null;
  recoveryKey: string | null;
  freeCredits: number;
  /** True when no model key is configured: plans are samples, not designed from the photo. */
  demo: boolean;
  /** True when card payments are configured. */
  payments: boolean;
}
