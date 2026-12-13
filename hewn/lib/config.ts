/**
 * Product configuration: brand, tiers, credit packs.
 * Everything a non-engineer might want to tune lives here.
 */

export const BRAND = {
  name: "Hewn",
  tagline: "See it. Build it.",
  description:
    "Snap a photo of furniture you love, or describe it in words. Hewn designs a look-alike you can build from Home Depot and Lowe's lumber, load-tests it, and hands you the full step-by-step plan.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  /** Shown on the legal pages when set. */
  contact: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
};

/** The card shown when a link to the site is shared, for every page without its own. */
export const SHARE_IMAGE = {
  url: "/og/home.png",
  width: 1200,
  height: 630,
  alt: "Hewn. See it. Build it. A line drawing of a console table on a dark drafting grid.",
};

export type TierId = "standard" | "pro" | "max";

export interface Tier {
  id: TierId;
  name: string;
  /** Reasoning effort sent to the model. */
  effort: "high" | "xhigh" | "max";
  credits: number;
  /** Design attempts allowed before giving up (each is checked by the physics engine). */
  rounds: number;
  /** Credits to change a finished plan at this tier, and the attempts that buys. */
  changeCredits: number;
  changeRounds: number;
  maxOutputTokens: number;
  blurb: string;
  bestFor: string;
  eta: string;
}

export const TIERS: Record<TierId, Tier> = {
  standard: {
    id: "standard",
    name: "Standard",
    effort: "high",
    credits: 10,
    rounds: 3,
    changeCredits: 5,
    changeRounds: 3,
    maxOutputTokens: 64_000,
    blurb: "Deep reasoning. Great for tables, benches, shelves and simple cases.",
    bestFor: "Straightforward pieces",
    eta: "2–4 min",
  },
  pro: {
    id: "pro",
    name: "Pro",
    effort: "xhigh",
    credits: 20,
    rounds: 4,
    changeCredits: 10,
    changeRounds: 3,
    maxOutputTokens: 100_000,
    blurb: "Extra-high reasoning for closer look-alikes and trickier joinery.",
    bestFor: "Cabinets, beds, detailed pieces",
    eta: "4–8 min",
  },
  max: {
    id: "max",
    name: "Max",
    effort: "max",
    credits: 45,
    rounds: 5,
    changeCredits: 20,
    changeRounds: 3,
    maxOutputTokens: 128_000,
    blurb: "Maximum reasoning. The model works the design until every detail holds up.",
    bestFor: "Complex or statement pieces",
    eta: "8–20 min",
  },
};

export const TIER_LIST: Tier[] = [TIERS.standard, TIERS.pro, TIERS.max];

/** Look a tier up by an id that came from a request. */
export const tierOf = (id: unknown): Tier | null => (typeof id === "string" && Object.hasOwn(TIERS, id) ? TIERS[id as TierId] : null);

export interface Pack {
  id: string;
  name: string;
  credits: number;
  /** Price in US cents. */
  price: number;
  note: string;
  featured?: boolean;
}

export const PACKS: Pack[] = [
  { id: "starter", name: "Starter", credits: 30, price: 1200, note: "3 Standard plans" },
  { id: "builder", name: "Builder", credits: 80, price: 2900, note: "8 Standard or 4 Pro plans", featured: true },
  { id: "workshop", name: "Workshop", credits: 200, price: 6400, note: "20 Standard, 10 Pro or 4 Max plans" },
];

/** Credits granted to a brand-new workshop (0 disables the free trial). */
export const FREE_CREDITS = Number(process.env.HEWN_FREE_CREDITS ?? 10);

/** The model behind the designer. */
export const AI_MODEL = process.env.HEWN_MODEL ?? "gpt-6.3-astra";

/** How the model is named in the interface. */
export const AI_MODEL_LABEL = "Astra 6.3";

export const EFFORT_LABEL: Record<Tier["effort"], string> = { high: "High", xhigh: "Extra-high", max: "Maximum" };

/** List price of the model in USD per million tokens, for the cost log. */
export const MODEL_PRICE = { input: 8, cached: 0.4, output: 40 };

export const LIMITS = {
  maxImageBytes: 6 * 1024 * 1024,
  maxNotes: 600,
  /** A plan described in words instead of a photo. */
  minBrief: 12,
  maxBrief: 1200,
  /** A change asked of a finished plan. */
  minChange: 4,
  maxChange: 600,
  /** Plans one workshop may have in progress at once. */
  concurrent: 2,
  /** New workshops (free credits) per network address per 30 days. */
  freeGrantsPerIp: 2,
};

export const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
