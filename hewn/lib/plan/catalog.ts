import type { Species, Stock, Tool } from "./schema";

/**
 * Material and stock catalogue.
 *
 * Mechanical properties are representative published values for clear,
 * kiln-dried stock at ~12% moisture (USDA Wood Handbook, FPL-GTR-282 and APA
 * panel data), rounded. Allowable stresses are deliberately conservative
 * working values, not ultimate strengths.
 *
 * Prices are rough national averages used only to estimate a project budget.
 * They are labelled as estimates everywhere in the UI.
 */

export interface SpeciesInfo {
  id: Species;
  label: string;
  kind: "softwood" | "hardwood" | "sheet" | "premade";
  /** Modulus of elasticity along the grain / face grain, psi. */
  E: number;
  /** Ratio of across-grain to along-grain stiffness for bending. */
  crossE: number;
  /** Allowable bending stress along the grain, psi. */
  Fb: number;
  /** Ratio of across-grain to along-grain allowable bending stress. */
  crossFb: number;
  /** Allowable compression parallel to grain, psi. */
  Fc: number;
  /** Specific gravity (oven-dry), used for fastener holding. */
  G: number;
  /** Density, lb/ft³ at ~12% MC. */
  density: number;
  /** Tangential dimensional change per 1% change in moisture content. */
  shrink: number;
  /** Long-term creep multiplier applied to sustained loads. */
  creep: number;
  /** Est. price per board foot (solid) or per 4x8 sheet of 3/4 in. (sheet), USD. */
  price: number;
  /** Raw wood colour for diagrams. */
  color: string;
  storeName: string;
}

export const SPECIES_INFO: Record<Species, SpeciesInfo> = {
  pine: {
    id: "pine",
    label: "Pine",
    kind: "softwood",
    E: 1_200_000,
    crossE: 1 / 15,
    Fb: 1000,
    crossFb: 1 / 8,
    Fc: 1000,
    G: 0.42,
    density: 29,
    shrink: 0.0026,
    creep: 1.5,
    price: 3.4,
    color: "#E3C79A",
    storeName: "select pine board",
  },
  whitewood: {
    id: "whitewood",
    label: "Whitewood (SPF)",
    kind: "softwood",
    E: 1_300_000,
    crossE: 1 / 15,
    Fb: 1200,
    crossFb: 1 / 8,
    Fc: 1100,
    G: 0.42,
    density: 28,
    shrink: 0.0026,
    creep: 1.5,
    price: 0.8,
    color: "#E8D2A6",
    storeName: "prime whitewood stud",
  },
  poplar: {
    id: "poplar",
    label: "Poplar",
    kind: "hardwood",
    E: 1_500_000,
    crossE: 1 / 15,
    Fb: 1400,
    crossFb: 1 / 8,
    Fc: 1200,
    G: 0.43,
    density: 29,
    shrink: 0.0029,
    creep: 1.5,
    price: 6.5,
    color: "#D9CF9F",
    storeName: "poplar board",
  },
  red_oak: {
    id: "red_oak",
    label: "Red oak",
    kind: "hardwood",
    E: 1_800_000,
    crossE: 1 / 15,
    Fb: 2200,
    crossFb: 1 / 8,
    Fc: 1500,
    G: 0.63,
    density: 44,
    shrink: 0.0037,
    creep: 1.5,
    price: 10,
    color: "#C99B6A",
    storeName: "red oak board",
  },
  maple: {
    id: "maple",
    label: "Hard maple",
    kind: "hardwood",
    E: 1_800_000,
    crossE: 1 / 15,
    Fb: 2400,
    crossFb: 1 / 8,
    Fc: 1700,
    G: 0.63,
    density: 44,
    shrink: 0.0035,
    creep: 1.5,
    price: 11,
    color: "#E6D0A8",
    storeName: "maple board",
  },
  cedar: {
    id: "cedar",
    label: "Cedar",
    kind: "softwood",
    E: 1_100_000,
    crossE: 1 / 15,
    Fb: 800,
    crossFb: 1 / 8,
    Fc: 800,
    G: 0.35,
    density: 23,
    shrink: 0.0023,
    creep: 1.5,
    price: 4.2,
    color: "#C98F62",
    storeName: "cedar board",
  },
  birch_ply: {
    id: "birch_ply",
    label: "Birch plywood",
    kind: "sheet",
    E: 1_500_000,
    crossE: 0.6,
    Fb: 1500,
    crossFb: 0.6,
    Fc: 1100,
    G: 0.55,
    density: 42,
    shrink: 0.0002,
    creep: 2,
    price: 78,
    color: "#E7D3A9",
    storeName: "birch plywood",
  },
  oak_ply: {
    id: "oak_ply",
    label: "Oak plywood",
    kind: "sheet",
    E: 1_400_000,
    crossE: 0.6,
    Fb: 1400,
    crossFb: 0.6,
    Fc: 1100,
    G: 0.55,
    density: 40,
    shrink: 0.0002,
    creep: 2,
    price: 82,
    color: "#CFA372",
    storeName: "red oak plywood",
  },
  sanded_ply: {
    id: "sanded_ply",
    label: "Sanded pine plywood",
    kind: "sheet",
    E: 1_300_000,
    crossE: 0.6,
    Fb: 1200,
    crossFb: 0.6,
    Fc: 900,
    G: 0.5,
    density: 34,
    shrink: 0.0002,
    creep: 2,
    price: 56,
    color: "#E2C592",
    storeName: "sanded pine plywood",
  },
  mdf: {
    id: "mdf",
    label: "MDF",
    kind: "sheet",
    E: 500_000,
    crossE: 1,
    Fb: 450,
    crossFb: 1,
    Fc: 700,
    G: 0.6,
    density: 48,
    shrink: 0.0003,
    creep: 2.5,
    price: 46,
    color: "#C9B08A",
    storeName: "MDF panel",
  },
  hardboard: {
    id: "hardboard",
    label: "Hardboard",
    kind: "sheet",
    E: 600_000,
    crossE: 1,
    Fb: 600,
    crossFb: 1,
    Fc: 700,
    G: 0.6,
    density: 56,
    shrink: 0.0003,
    creep: 2.5,
    price: 40,
    color: "#8C6A45",
    storeName: "tempered hardboard",
  },
  premade: {
    id: "premade",
    label: "Purchased component",
    kind: "premade",
    E: 10_000_000,
    crossE: 1,
    Fb: 10_000,
    crossFb: 1,
    Fc: 10_000,
    G: 0.6,
    density: 40,
    shrink: 0,
    creep: 1,
    price: 0,
    color: "#3A3A3A",
    storeName: "",
  },
};

export type StockClass = "board" | "panel" | "sheet" | "dowel" | "premade";

export interface StockInfo {
  id: Stock;
  label: string;
  cls: StockClass;
  /** Actual thickness, in. (diameter for dowels). */
  t: number;
  /** Actual width, in. (max width for panels/sheets). */
  w: number;
  /** Nominal dimensions for board-foot pricing. */
  nominal: [number, number];
  /** Purchasable lengths, in. */
  lengths: number[];
  species: Species[];
}

const B1 = [48, 72, 96];
const B2 = [96, 120, 144];
const SOLID_1X: Species[] = ["pine", "poplar", "red_oak", "maple", "cedar", "whitewood"];
const SOLID_2X: Species[] = ["whitewood", "cedar", "pine", "poplar", "red_oak"];
const SHEETS: Species[] = ["birch_ply", "oak_ply", "sanded_ply", "mdf"];

export const STOCK_INFO: Record<Stock, StockInfo> = {
  "1x2": { id: "1x2", label: "1×2", cls: "board", t: 0.75, w: 1.5, nominal: [1, 2], lengths: B1, species: SOLID_1X },
  "1x3": { id: "1x3", label: "1×3", cls: "board", t: 0.75, w: 2.5, nominal: [1, 3], lengths: B1, species: SOLID_1X },
  "1x4": { id: "1x4", label: "1×4", cls: "board", t: 0.75, w: 3.5, nominal: [1, 4], lengths: B1, species: SOLID_1X },
  "1x6": { id: "1x6", label: "1×6", cls: "board", t: 0.75, w: 5.5, nominal: [1, 6], lengths: B1, species: SOLID_1X },
  "1x8": { id: "1x8", label: "1×8", cls: "board", t: 0.75, w: 7.25, nominal: [1, 8], lengths: B1, species: SOLID_1X },
  "1x10": { id: "1x10", label: "1×10", cls: "board", t: 0.75, w: 9.25, nominal: [1, 10], lengths: B1, species: SOLID_1X },
  "1x12": { id: "1x12", label: "1×12", cls: "board", t: 0.75, w: 11.25, nominal: [1, 12], lengths: B1, species: SOLID_1X },
  "2x2": { id: "2x2", label: "2×2", cls: "board", t: 1.5, w: 1.5, nominal: [2, 2], lengths: [36, 72, 96], species: SOLID_2X },
  "2x3": { id: "2x3", label: "2×3", cls: "board", t: 1.5, w: 2.5, nominal: [2, 3], lengths: [96], species: ["whitewood"] },
  "2x4": { id: "2x4", label: "2×4", cls: "board", t: 1.5, w: 3.5, nominal: [2, 4], lengths: B2, species: ["whitewood", "cedar"] },
  "2x6": { id: "2x6", label: "2×6", cls: "board", t: 1.5, w: 5.5, nominal: [2, 6], lengths: B2, species: ["whitewood", "cedar"] },
  "2x8": { id: "2x8", label: "2×8", cls: "board", t: 1.5, w: 7.25, nominal: [2, 8], lengths: B2, species: ["whitewood", "cedar"] },
  "2x10": { id: "2x10", label: "2×10", cls: "board", t: 1.5, w: 9.25, nominal: [2, 10], lengths: B2, species: ["whitewood"] },
  "2x12": { id: "2x12", label: "2×12", cls: "board", t: 1.5, w: 11.25, nominal: [2, 12], lengths: B2, species: ["whitewood"] },
  "4x4": { id: "4x4", label: "4×4", cls: "board", t: 3.5, w: 3.5, nominal: [4, 4], lengths: [72, 96], species: ["whitewood", "cedar"] },
  panel_3_4: {
    id: "panel_3_4",
    label: "Edge-glued panel, 3/4 in.",
    cls: "panel",
    t: 0.75,
    w: 24,
    nominal: [1, 24],
    lengths: [36, 48, 72],
    species: ["pine"],
  },
  sheet_3_4: { id: "sheet_3_4", label: "3/4 in. sheet", cls: "sheet", t: 0.75, w: 48, nominal: [0.75, 48], lengths: [96], species: SHEETS },
  sheet_1_2: { id: "sheet_1_2", label: "1/2 in. sheet", cls: "sheet", t: 0.5, w: 48, nominal: [0.5, 48], lengths: [96], species: SHEETS },
  sheet_1_4: {
    id: "sheet_1_4",
    label: "1/4 in. sheet",
    cls: "sheet",
    t: 0.25,
    w: 48,
    nominal: [0.25, 48],
    lengths: [96],
    species: [...SHEETS, "hardboard"],
  },
  sheet_1_8: { id: "sheet_1_8", label: "1/8 in. sheet", cls: "sheet", t: 0.125, w: 48, nominal: [0.125, 48], lengths: [96], species: ["hardboard"] },
  dowel_3_4: { id: "dowel_3_4", label: "3/4 in. round dowel", cls: "dowel", t: 0.75, w: 0.75, nominal: [1, 1], lengths: [48], species: ["poplar", "red_oak", "pine"] },
  dowel_1: { id: "dowel_1", label: "1 in. round dowel", cls: "dowel", t: 1, w: 1, nominal: [1, 1], lengths: [48], species: ["poplar", "red_oak", "pine"] },
  dowel_1_1_4: {
    id: "dowel_1_1_4",
    label: "1-1/4 in. round dowel",
    cls: "dowel",
    t: 1.25,
    w: 1.25,
    nominal: [1.25, 1.25],
    lengths: [48, 72],
    species: ["poplar", "red_oak", "pine"],
  },
  premade: { id: "premade", label: "Purchased", cls: "premade", t: 0, w: 0, nominal: [0, 0], lengths: [], species: ["premade"] },
};

/** Estimated shelf price for one piece of stock at a given length. */
export function stockPrice(stock: Stock, species: Species, lengthIn: number): number {
  const s = STOCK_INFO[stock];
  const sp = SPECIES_INFO[species];
  if (s.cls === "premade") return 0;
  if (s.cls === "sheet") {
    // Sheet price scales with thickness and with the fraction of a 4x8 sheet.
    const thicknessFactor = s.t >= 0.7 ? 1 : s.t >= 0.45 ? 0.72 : s.t >= 0.2 ? 0.42 : 0.3;
    const base = species === "hardboard" ? 30 : sp.price;
    return round2(base * thicknessFactor * (lengthIn / 96));
  }
  if (s.cls === "dowel") {
    const perFt = species === "red_oak" ? 3.2 : 1.9;
    return round2(perFt * s.t * s.t * (lengthIn / 12) + 1.5);
  }
  if (s.cls === "panel") {
    return round2(0.031 * s.w * lengthIn + 6);
  }
  const boardFeet = (s.nominal[0] * s.nominal[1] * (lengthIn / 12)) / 12;
  return round2(Math.max(2.5, boardFeet * sp.price));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Feet-and-inches label for a stock length. */
export function lengthLabel(lengthIn: number): string {
  return lengthIn % 12 === 0 ? `${lengthIn / 12} ft` : `${lengthIn} in.`;
}

export const TOOL_INFO: Record<Tool, { label: string; why: string }> = {
  tape_measure: { label: "Tape measure", why: "Every cut starts here." },
  speed_square: { label: "Speed square", why: "Marks square lines and guides crosscuts." },
  circular_saw: { label: "Circular saw", why: "Crosscuts and breaks down sheet goods." },
  miter_saw: { label: "Miter saw", why: "Fast, repeatable square and angled crosscuts." },
  table_saw: { label: "Table saw", why: "Rips boards to exact width." },
  jigsaw: { label: "Jigsaw", why: "Curves and notches." },
  drill_driver: { label: "Drill / driver", why: "Pilot holes and driving screws." },
  pocket_hole_jig: { label: "Pocket-hole jig", why: "Hidden, strong screw joints without mortises." },
  doweling_jig: { label: "Doweling jig", why: "Keeps dowel holes aligned across both parts." },
  clamps: { label: "Bar clamps", why: "Hold joints flush while glue cures and screws pull tight." },
  orbital_sander: { label: "Random-orbit sander", why: "Smooths surfaces through the grits." },
  router: { label: "Router", why: "Edge profiles, dados and rabbets." },
  brad_nailer: { label: "Brad nailer", why: "Pins backs and trim while glue sets." },
  chisels: { label: "Chisels", why: "Squares mortises and pares joints to fit." },
  hand_saw: { label: "Hand saw", why: "Flush cuts and small trimming." },
  level: { label: "Level", why: "Checks flat and plumb during assembly." },
};

/** Design live loads by furniture type. psf = pounds per square foot, point loads in pounds. */
export interface UseLoads {
  /** Sustained distributed load on tops. */
  topPsf: number;
  /** Short-term concentrated load on tops (someone leaning or sitting). */
  topPoint: number;
  /** Sustained distributed load on shelves and bottoms. */
  shelfPsf: number;
  /** Concentrated load per seat. */
  seatPoint: number;
  /** Sideways push the piece must resist without racking, lb. */
  lateral: number;
  /** Downward load at the worst edge for the tip test, lb. */
  edgeLoad: number;
}

export const USE_LOADS: Record<string, UseLoads> = {
  dining_table: { topPsf: 20, topPoint: 250, shelfPsf: 15, seatPoint: 0, lateral: 60, edgeLoad: 150 },
  desk: { topPsf: 20, topPoint: 250, shelfPsf: 20, seatPoint: 0, lateral: 60, edgeLoad: 150 },
  console_table: { topPsf: 15, topPoint: 200, shelfPsf: 15, seatPoint: 0, lateral: 50, edgeLoad: 100 },
  coffee_table: { topPsf: 15, topPoint: 250, shelfPsf: 15, seatPoint: 0, lateral: 50, edgeLoad: 200 },
  side_table: { topPsf: 15, topPoint: 150, shelfPsf: 15, seatPoint: 0, lateral: 40, edgeLoad: 75 },
  nightstand: { topPsf: 15, topPoint: 150, shelfPsf: 20, seatPoint: 0, lateral: 40, edgeLoad: 75 },
  bench: { topPsf: 20, topPoint: 0, shelfPsf: 20, seatPoint: 300, lateral: 90, edgeLoad: 250 },
  stool: { topPsf: 20, topPoint: 0, shelfPsf: 15, seatPoint: 300, lateral: 70, edgeLoad: 200 },
  chair: { topPsf: 20, topPoint: 0, shelfPsf: 15, seatPoint: 300, lateral: 80, edgeLoad: 200 },
  bookshelf: { topPsf: 20, topPoint: 100, shelfPsf: 40, seatPoint: 0, lateral: 50, edgeLoad: 50 },
  media_console: { topPsf: 25, topPoint: 150, shelfPsf: 25, seatPoint: 0, lateral: 50, edgeLoad: 100 },
  cabinet: { topPsf: 20, topPoint: 150, shelfPsf: 30, seatPoint: 0, lateral: 50, edgeLoad: 75 },
  dresser: { topPsf: 20, topPoint: 150, shelfPsf: 25, seatPoint: 0, lateral: 50, edgeLoad: 75 },
  bed: { topPsf: 20, topPoint: 0, shelfPsf: 20, seatPoint: 300, lateral: 120, edgeLoad: 250 },
  wall_shelf: { topPsf: 20, topPoint: 50, shelfPsf: 25, seatPoint: 0, lateral: 20, edgeLoad: 30 },
  planter: { topPsf: 40, topPoint: 100, shelfPsf: 40, seatPoint: 0, lateral: 40, edgeLoad: 50 },
  other: { topPsf: 20, topPoint: 200, shelfPsf: 25, seatPoint: 0, lateral: 50, edgeLoad: 100 },
};

/** Sleeping surface sizes, in. (width x length), plus design load, lb. */
export const MATTRESS: Record<string, { w: number; l: number; load: number }> = {
  twin: { w: 38, l: 75, load: 400 },
  full: { w: 54, l: 75, load: 650 },
  queen: { w: 60, l: 80, load: 750 },
  king: { w: 76, l: 80, load: 800 },
};
