import type { Ctx } from "../physics/context";
import { SPECIES_INFO, STOCK_INFO, stockPrice } from "./catalog";
import { frac, letterLabel } from "./format";
import type { Species, Stock } from "./schema";

/**
 * Cut list and stock optimisation.
 *
 * Parts are grouped into identical pieces, lettered, and then packed onto
 * the boards and sheets a store actually sells: first-fit-decreasing along
 * the length for boards, shelf packing for 4×8 sheets. A saw kerf is lost at
 * every cut.
 */

export const KERF = 0.125;

export interface CutGroup {
  label: string;
  name: string;
  partIds: string[];
  qty: number;
  stock: Stock;
  species: Species;
  /** Size to cut, in. Includes tenon and dado allowances. */
  length: number;
  width: number;
  thickness: number;
  /** Boards edge-glued to make each part (1 = not a glue-up). */
  boardsPerPart: number;
  rip: boolean;
  shape: string;
  notes: string[];
}

export interface BoardLayout {
  stock: Stock;
  species: Species;
  /** Length of the board to buy, in. */
  length: number;
  cuts: { label: string; length: number }[];
  waste: number;
}

export interface SheetLayout {
  stock: Stock;
  species: Species;
  /** Size of the panel to buy, in. */
  width: number;
  length: number;
  rects: { label: string; x: number; y: number; w: number; h: number }[];
  yield: number;
}

export interface CutList {
  groups: CutGroup[];
  labelOf: Record<string, string>;
  boards: BoardLayout[];
  sheets: SheetLayout[];
}

const round16 = (n: number) => Math.round(n * 16) / 16;

export function buildCutList(ctx: Ctx): CutList {
  // 1. Final cut size for every part, with joinery allowances.
  const raw = ctx.parts
    .filter((p) => p.part.stock !== "premade")
    .map((p) => {
      let length = p.part.length;
      let width = p.part.width;
      const notes: string[] = [];
      let tenons = 0;
      let housed = 0;
      for (const j of ctx.joints) {
        if (j.a.id !== p.id || !j.touching || j.embed <= 0) continue;
        if (j.contact.axis === p.li) {
          length += j.embed;
          if (j.joint.method === "mortise_tenon") tenons++;
          else housed++;
        } else if (j.contact.axis === p.wi) {
          width += j.embed;
          housed++;
        }
      }
      if (tenons) notes.push(`Length includes ${tenons > 1 ? "tenons" : "a tenon"} (${frac(length - p.part.length)} in. total).`);
      if (housed) notes.push("Size includes the depth of the dado or rabbet it sits in.");
      if (p.part.note) notes.push(p.part.note);
      const s = STOCK_INFO[p.part.stock];
      const glueUp = s.cls === "board" && width > s.w + 0.03 ? Math.ceil((width - 0.03) / s.w) : 1;
      const rip = (s.cls === "board" && glueUp === 1 && width < s.w - 0.03) || (glueUp > 1 && glueUp * s.w > width + 0.06);
      if (glueUp > 1) {
        notes.unshift(`Glue up from ${glueUp} boards cut 1 in. over length, then trim to ${frac(round16(length))} × ${frac(round16(width))} in.`);
      } else if (rip) {
        notes.unshift(`Rip to ${frac(round16(width))} in. wide.`);
      }
      if (p.part.shape === "tapered" && p.part.taperTo) notes.push(`Tapers to ${frac(p.part.taperTo)} in. square at the foot.`);
      if (p.part.shape === "disc") notes.push(`Cut round: ${frac(p.part.length)} in. diameter.`);
      if (p.rotated) notes.push("Set at an angle: mark the end cuts from the assembly drawing.");
      return { p, length: round16(length), width: round16(width), glueUp, rip, notes };
    });

  // 2. Group identical pieces.
  const map = new Map<string, CutGroup>();
  for (const r of raw) {
    const part = r.p.part;
    const key = [part.stock, part.species, r.length, r.width, part.thickness, part.shape, part.taperTo ?? 0, r.notes.join("|")].join("~");
    const g = map.get(key);
    if (g) {
      g.partIds.push(part.id);
      g.qty++;
    } else {
      map.set(key, {
        label: "",
        name: part.name,
        partIds: [part.id],
        qty: 1,
        stock: part.stock,
        species: part.species,
        length: r.length,
        width: r.width,
        thickness: part.thickness,
        boardsPerPart: r.glueUp,
        rip: r.rip,
        shape: part.shape,
        notes: r.notes,
      });
    }
  }
  const groups = [...map.values()].sort(
    (a, b) => b.thickness * b.width * b.length - a.thickness * a.width * a.length || a.name.localeCompare(b.name),
  );
  const labelOf: Record<string, string> = {};
  groups.forEach((g, i) => {
    g.label = letterLabel(i);
    g.name = groupName(g.partIds.map((id) => ctx.byId.get(id)!.part.name));
    for (const id of g.partIds) labelOf[id] = g.label;
  });

  // 3. Pack boards (1-D).
  const linear = new Map<string, { stock: Stock; species: Species; pieces: { label: string; length: number }[] }>();
  const flat = new Map<string, { stock: Stock; species: Species; pieces: { label: string; w: number; h: number }[] }>();
  for (const g of groups) {
    const s = STOCK_INFO[g.stock];
    const key = `${g.stock}~${g.species}`;
    if (s.cls === "sheet") {
      if (!flat.has(key)) flat.set(key, { stock: g.stock, species: g.species, pieces: [] });
      // Keep the grain (part length) running along the sheet unless it only fits turned.
      const turn = g.width > 48 || g.length > 96;
      for (let i = 0; i < g.qty; i++) flat.get(key)!.pieces.push({ label: g.label, w: turn ? g.width : g.length, h: turn ? g.length : g.width });
    } else {
      if (!linear.has(key)) linear.set(key, { stock: g.stock, species: g.species, pieces: [] });
      const each = g.boardsPerPart > 1 ? g.length + 1 : g.length;
      for (let i = 0; i < g.qty * g.boardsPerPart; i++) linear.get(key)!.pieces.push({ label: g.label, length: each });
    }
  }

  const boards: BoardLayout[] = [];
  for (const grp of linear.values()) boards.push(...packBoards(grp.stock, grp.species, grp.pieces));
  const sheets: SheetLayout[] = [];
  for (const grp of flat.values()) sheets.push(...packSheets(grp.stock, grp.species, grp.pieces));

  return { groups, labelOf, boards, sheets };
}

const pluralize = (s: string) => {
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  if (/s$/i.test(cap)) return cap;
  if (/(sh|ch|x)$/i.test(cap)) return `${cap}es`;
  if (/lf$/i.test(cap)) return `${cap.slice(0, -1)}ves`;
  return `${cap}s`;
};

function groupName(names: string[]): string {
  const uniq = [...new Set(names)];
  if (uniq.length === 1) return names.length > 1 ? pluralize(uniq[0]) : uniq[0];
  // "Front left leg", "Back right leg" → "Legs"; "Slat 1", "Slat 2" → "Slats".
  const words = uniq.map((n) => n.replace(/[,]/g, "").split(/\s+/));
  const has = (ws: string[], w: string) => ws.some((x) => x.toLowerCase() === w.toLowerCase());
  const common = words[0].filter((w) => !/^\d+$/.test(w) && words.every((ws) => has(ws, w)));
  if (common.length) return pluralize(common.join(" "));
  if (uniq.length === 2) return `${uniq[0]} and ${uniq[1].charAt(0).toLowerCase()}${uniq[1].slice(1)}`;
  // Otherwise name the set after the word most of them share.
  const tally = new Map<string, number>();
  for (const ws of words) for (const w of new Set(ws.map((x) => x.toLowerCase()))) if (!/^\d+$/.test(w)) tally.set(w, (tally.get(w) ?? 0) + 1);
  const top = [...tally.entries()].sort((x, y) => y[1] - x[1])[0];
  if (top && top[1] * 2 > uniq.length) return `${pluralize(top[0])} (${names.length})`;
  return `${uniq[0]} + ${uniq.length - 1} more`;
}

/** First-fit-decreasing, trying each stock length the store sells and keeping the cheapest result. */
function packBoards(stock: Stock, species: Species, pieces: { label: string; length: number }[]): BoardLayout[] {
  const info = STOCK_INFO[stock];
  const lengths = [...info.lengths].sort((a, b) => a - b);
  const sorted = [...pieces].sort((a, b) => b.length - a.length);
  const longest = sorted[0]?.length ?? 0;
  let best: { cost: number; layout: BoardLayout[] } | null = null;

  for (const base of lengths) {
    if (base + 1e-6 < longest) continue;
    const bins: { used: number; cuts: { label: string; length: number }[] }[] = [];
    for (const pc of sorted) {
      let placed = false;
      for (const b of bins) {
        if (b.used + pc.length + KERF <= base + 1e-6) {
          b.cuts.push(pc);
          b.used += pc.length + KERF;
          placed = true;
          break;
        }
      }
      if (!placed) bins.push({ used: pc.length + KERF, cuts: [pc] });
    }
    // Shrink each board to the shortest length that still fits its cuts.
    const layout = bins.map((b) => {
      const need = b.used - KERF;
      const len = lengths.find((l) => l + 1e-6 >= need) ?? base;
      return { stock, species, length: len, cuts: b.cuts, waste: Math.max(0, len - need) };
    });
    const cost = layout.reduce((s, b) => s + stockPrice(stock, species, b.length), 0);
    if (!best || cost < best.cost - 0.01) best = { cost, layout };
  }
  return best?.layout ?? [];
}

interface Rect {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shelf packing: rows of parts along the panel, tallest rows first. */
function shelfPack(pieces: { label: string; w: number; h: number }[], W: number, H: number): Rect[][] | null {
  const sorted = [...pieces].sort((a, b) => b.h - a.h || b.w - a.w);
  const sheets: { shelves: { y: number; h: number; x: number }[]; rects: Rect[] }[] = [];
  for (const pc of sorted) {
    if (pc.w > W + 1e-6 || pc.h > H + 1e-6) return null;
    let done = false;
    for (const sh of sheets) {
      for (const shelf of sh.shelves) {
        if (pc.h <= shelf.h + 1e-6 && shelf.x + pc.w <= W + 1e-6) {
          sh.rects.push({ label: pc.label, x: shelf.x, y: shelf.y, w: pc.w, h: pc.h });
          shelf.x += pc.w + KERF;
          done = true;
          break;
        }
      }
      if (done) break;
      const last = sh.shelves[sh.shelves.length - 1];
      const y = last ? last.y + last.h + KERF : 0;
      if (y + pc.h <= H + 1e-6) {
        sh.shelves.push({ y, h: pc.h, x: pc.w + KERF });
        sh.rects.push({ label: pc.label, x: 0, y, w: pc.w, h: pc.h });
        done = true;
        break;
      }
    }
    if (!done) sheets.push({ shelves: [{ y: 0, h: pc.h, x: pc.w + KERF }], rects: [{ label: pc.label, x: 0, y: 0, w: pc.w, h: pc.h }] });
  }
  return sheets.map((s) => s.rects);
}

/** Panel sizes home centres stock: 2×4 ft and 4×4 ft project panels, and full 4×8 sheets. */
const PANEL_SIZES: [number, number][] = [
  [48, 24],
  [48, 48],
  [96, 48],
];

function packSheets(stock: Stock, species: Species, pieces: { label: string; w: number; h: number }[]): SheetLayout[] {
  const layout = (rects: Rect[], length: number, width: number): SheetLayout => ({
    stock,
    species,
    length,
    width,
    rects,
    yield: rects.reduce((s, r) => s + r.w * r.h, 0) / (length * width),
  });
  // Everything on the smallest single panel that holds it.
  for (const [L, W] of PANEL_SIZES) {
    const packed = shelfPack(pieces, L, W);
    if (packed && packed.length === 1) return [layout(packed[0], L, W)];
  }
  // Otherwise full sheets, with the last one downsized if its parts allow.
  const full = shelfPack(pieces, 96, 48) ?? [];
  return full.map((rects, i) => {
    if (i === full.length - 1) {
      for (const [L, W] of PANEL_SIZES) {
        const again = shelfPack(rects, L, W);
        if (again && again.length === 1) return layout(again[0], L, W);
      }
    }
    return layout(rects, 96, 48);
  });
}

export function sheetPrice(l: SheetLayout): number {
  const full = stockPrice(l.stock, l.species, 96);
  const frac_ = (l.length * l.width) / (96 * 48);
  // Smaller panels cost more per square foot.
  const premium = frac_ >= 1 ? 1 : frac_ >= 0.5 ? 1.15 : 1.3;
  return Math.round(full * frac_ * premium * 100) / 100;
}

export function sheetLabel(l: SheetLayout): string {
  const s = STOCK_INFO[l.stock];
  const sp = SPECIES_INFO[l.species];
  return `${frac(s.t)} in. × ${l.width / 12} ft × ${l.length / 12} ft ${sp.label.toLowerCase()}`;
}
