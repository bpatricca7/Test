import "server-only";
import OpenAI from "openai";
import { SAMPLES } from "../samples";
import { FIRST_DRAFT } from "../samples/drafts";
import { DESIGN_TOOL_NAME } from "./prompt";

/**
 * The model API as the pipeline sees it: start a response, look it up later.
 * The real client is OpenAI's Responses API. The demo client replays a sample
 * design (flawed first, then fixed) so the whole product can be run and tested
 * without an API key. It does not read the photo, the description or a
 * requested change.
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

const DEMO_SLUGS = Object.keys(SAMPLES);
const demoDelay = () => Number(process.env.HEWN_DEMO_DELAY_MS ?? 6500);

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 97) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Pulls the image and the text out of a request body so the demo can pick a sample deterministically. */
function partsOf(body: Record<string, unknown>): { image: string; text: string } {
  let image = "";
  let text = "";
  const input = body.input;
  if (!Array.isArray(input)) return { image, text };
  for (const item of input) {
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const c of content as { type?: string; image_url?: string; text?: string }[]) {
      if (c.type === "input_image" && !image) image = String(c.image_url ?? "");
      if (c.type === "input_text") text += `${c.text ?? ""}\n`;
    }
  }
  return { image, text };
}

/** Words that point a described piece at the nearest library design. */
const DEMO_WORDS: [RegExp, string][] = [
  [/\bbed\b|headboard|mattress/i, "queen-platform-bed"],
  [/book|shel(f|ves)|cubby/i, "birch-plywood-bookcase"],
  [/bench|mudroom|seat/i, "farmhouse-entry-bench"],
  [/night ?stand|bedside|side table|end table/i, "mid-century-nightstand"],
  [/coffee|cocktail/i, "pine-coffee-table"],
  [/console|sofa table|entry ?way|hall/i, "slatted-oak-console-table"],
];

/**
 * Which sample the demo replays, and from which round.
 * A photo picks by its bytes. A description picks by what it mentions. A change
 * replays the library design it was asked of, unchanged: the demo cannot edit.
 */
function demoPick(body: Record<string, unknown>): { idx: number; round: number } {
  const { image, text } = partsOf(body);
  const slugOf = (slug: string) => Math.max(0, DEMO_SLUGS.indexOf(slug));
  const accepted = text.indexOf("The accepted design:");
  if (accepted >= 0) {
    const design = text.slice(accepted);
    const idx = DEMO_SLUGS.findIndex((slug) => design.includes(JSON.stringify(SAMPLES[slug]().title)));
    // Round 2 skips the deliberately flawed first draft.
    return { idx: Math.max(0, idx), round: 2 };
  }
  if (image) return { idx: hash(image) % DEMO_SLUGS.length, round: 1 };
  const wanted = text.split("What I want:").pop() ?? text;
  // The piece is usually named first ("an entry bench with a shelf"), so the earliest match wins.
  const found = DEMO_WORDS.map(([rx, slug]) => ({ at: wanted.search(rx), slug }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  return { idx: found ? slugOf(found.slug) : hash(wanted) % DEMO_SLUGS.length, round: 1 };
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
        const text = JSON.stringify({ buildable: true, subject: "a piece of furniture (demo mode does not read the request)", reason: "" });
        return { id: `demotriage_${Date.now()}`, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: null };
      }
      const prev = typeof body.previous_response_id === "string" ? parse(body.previous_response_id) : null;
      const { idx, round } = prev ? { idx: prev.idx, round: prev.round + 1 } : demoPick(body);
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
