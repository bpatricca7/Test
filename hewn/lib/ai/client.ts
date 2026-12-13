import "server-only";
import OpenAI from "openai";
import type { Design } from "../plan/schema";
import { SAMPLES } from "../samples";
import { DESIGN_TOOL_NAME } from "./prompt";

/**
 * The model API as the pipeline sees it: start a response, look it up later.
 * The real client is OpenAI's Responses API. The demo client replays a sample
 * design (flawed first, then fixed) so the whole product can be run and tested
 * without an API key.
 */

export interface AiUsage {
  input_tokens?: number;
  input_tokens_details?: { cached_tokens?: number } | null;
  output_tokens?: number;
  output_tokens_details?: { reasoning_tokens?: number } | null;
}

export interface AiOutputItem {
  type: string;
  name?: string;
  arguments?: string;
  call_id?: string;
  content?: { type: string; text?: string }[];
}

export interface AiResponse {
  id: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled" | "incomplete";
  output: AiOutputItem[];
  usage?: AiUsage | null;
  error?: { message?: string; code?: string } | null;
  incomplete_details?: { reason?: string } | null;
}

export interface AiClient {
  demo: boolean;
  create(body: Record<string, unknown>): Promise<AiResponse>;
  retrieve(id: string): Promise<AiResponse>;
}

export const outputText = (r: AiResponse) =>
  r.output
    .filter((i) => i.type === "message")
    .flatMap((i) => i.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");

export const isDemo = () => process.env.HEWN_DEMO === "1" || !process.env.OPENAI_API_KEY;

function openaiClient(): AiClient {
  const client = new OpenAI({ timeout: 90_000, maxRetries: 2 });
  return {
    demo: false,
    create: async (body) => (await client.responses.create(body as never)) as unknown as AiResponse,
    retrieve: async (id) => (await client.responses.retrieve(id)) as unknown as AiResponse,
  };
}

/* ───────────────────────────── demo client ───────────────────────────── */

const SLIDING = new Set(["z_clip", "figure8", "slotted_screw"]);

function without(d: Design, ids: Set<string>): Design {
  const joints = d.joints.filter((j) => !ids.has(j.a) && !ids.has(j.b));
  const kept = new Set(joints.map((j) => j.id));
  return {
    ...d,
    parts: d.parts.filter((p) => !ids.has(p.id)),
    joints,
    steps: d.steps.map((s) => ({ ...s, parts: s.parts.filter((p) => !ids.has(p)), joints: s.joints.filter((j) => kept.has(j)) })),
  };
}

/** A believable first-draft mistake for each sample, so the demo shows the engine catching one. */
const FIRST_DRAFT: Record<string, (d: Design) => Design> = {
  "slatted-oak-console-table": (d) => ({
    ...d,
    joints: d.joints.map((j) => (SLIDING.has(j.method) ? { ...j, method: "wood_screw" as const, glue: true } : j)),
  }),
  "pine-coffee-table": (d) => ({
    ...d,
    joints: d.joints.map((j) => (SLIDING.has(j.method) ? { ...j, method: "wood_screw" as const, glue: true } : j)),
  }),
  "birch-plywood-bookcase": (d) => ({ ...d, parts: d.parts.map((p) => (p.role === "shelf" ? { ...p, species: "mdf" as const } : p)) }),
  "queen-platform-bed": (d) => {
    const beams = new Set(d.parts.filter((p) => p.role === "beam").map((p) => p.id));
    const first = without(d, beams);
    const jointed = new Set(first.joints.flatMap((j) => [j.a, j.b]));
    return without(first, new Set(first.parts.filter((p) => !jointed.has(p.id)).map((p) => p.id)));
  },
};

const DEMO_SLUGS = Object.keys(SAMPLES);
const demoDelay = () => Number(process.env.HEWN_DEMO_DELAY_MS ?? 6500);

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 97) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Pulls the image out of a request body so the demo can pick a sample deterministically. */
function imageOf(body: Record<string, unknown>): string {
  const input = body.input;
  if (!Array.isArray(input)) return "";
  for (const item of input) {
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const c of content) if ((c as { type?: string }).type === "input_image") return String((c as { image_url?: string }).image_url ?? "");
  }
  return "";
}

function demoClient(): AiClient {
  const parse = (id: string) => {
    const [, round, idx, at] = id.split("_");
    return { round: Number(round), idx: Number(idx), at: Number(at) };
  };
  return {
    demo: true,
    async create(body) {
      if (body.text) {
        const text = JSON.stringify({ buildable: true, subject: "a piece of furniture (demo mode does not read the photo)", reason: "" });
        return { id: `demotriage_${Date.now()}`, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: null };
      }
      const prev = typeof body.previous_response_id === "string" ? parse(body.previous_response_id) : null;
      const idx = prev ? prev.idx : hash(imageOf(body)) % DEMO_SLUGS.length;
      const round = prev ? prev.round + 1 : 1;
      return { id: `demo_${round}_${idx}_${Date.now()}`, status: "queued", output: [] };
    },
    async retrieve(id) {
      const { round, idx, at } = parse(id);
      if (Date.now() - at < demoDelay()) return { id, status: "in_progress", output: [] };
      const slug = DEMO_SLUGS[idx] ?? DEMO_SLUGS[0];
      const good = SAMPLES[slug]();
      const design = round === 1 && FIRST_DRAFT[slug] ? FIRST_DRAFT[slug](good) : good;
      return {
        id,
        status: "completed",
        output: [{ type: "function_call", name: DESIGN_TOOL_NAME, call_id: `call_${id}`, arguments: JSON.stringify(design) }],
        usage: null,
      };
    },
  };
}

const g = globalThis as unknown as { __hewnAi?: AiClient };

export function aiClient(): AiClient {
  if (!g.__hewnAi) g.__hewnAi = isDemo() ? demoClient() : openaiClient();
  return g.__hewnAi;
}

/** For tests: swap in a scripted client. */
export function setAiClient(client: AiClient | undefined) {
  g.__hewnAi = client;
}
