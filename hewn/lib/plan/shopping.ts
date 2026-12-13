import type { Ctx } from "../physics/context";
import { SPECIES_INFO, STOCK_INFO, lengthLabel, stockPrice } from "./catalog";
import { type CutList, sheetLabel, sheetPrice } from "./cutlist";
import { frac } from "./format";
import type { Design } from "./schema";

/**
 * Shopping list.
 *
 * Neither Home Depot nor Lowe's offers a public product API, so every line
 * links to that store's own search for exactly the item, size and species.
 * The shopper lands on live local stock and pricing. `StoreProvider` is the
 * seam where a licensed product feed can be dropped in later.
 */

export interface StoreLink {
  store: "homedepot" | "lowes";
  label: string;
  url: string;
}

export interface StoreProvider {
  id: StoreLink["store"];
  label: string;
  searchUrl(query: string): string;
}

export const STORES: StoreProvider[] = [
  { id: "homedepot", label: "Home Depot", searchUrl: (q) => `https://www.homedepot.com/s/${encodeURIComponent(q)}` },
  { id: "lowes", label: "Lowe's", searchUrl: (q) => `https://www.lowes.com/search?searchTerm=${encodeURIComponent(q)}` },
];

export const storeLinks = (query: string): StoreLink[] => STORES.map((s) => ({ store: s.id, label: s.label, url: s.searchUrl(query) }));

export type ShopSection = "lumber" | "sheet" | "hardware" | "parts" | "finish";

export interface ShopItem {
  section: ShopSection;
  name: string;
  detail: string;
  qty: number;
  /** "each", "box", "sheet"… */
  unit: string;
  /** Estimated price per unit, USD. */
  each: number;
  total: number;
  query: string;
  links: StoreLink[];
}

export interface Shopping {
  items: ShopItem[];
  subtotals: Record<ShopSection, number>;
  total: number;
  low: number;
  high: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function item(section: ShopSection, name: string, detail: string, qty: number, unit: string, each: number, query: string): ShopItem {
  return { section, name, detail, qty, unit, each: r2(each), total: r2(each * qty), query, links: storeLinks(query) };
}

function boardQuery(stock: keyof typeof STOCK_INFO, species: keyof typeof SPECIES_INFO, length: number): string {
  const s = STOCK_INFO[stock];
  const sp = SPECIES_INFO[species];
  const ft = length % 12 === 0 ? `${length / 12} ft` : `${length} in`;
  if (s.cls === "dowel") return `${frac(s.t)} in x ${length} in ${sp.label.toLowerCase()} round dowel`;
  if (s.cls === "panel") return `3/4 in x ${s.w} in x ${ft} edge glued pine panel`;
  const nominal = `${s.nominal[0]} in x ${s.nominal[1]} in x ${ft}`;
  if (species === "whitewood") return `${nominal} ${s.nominal[0] >= 2 ? "prime kiln dried whitewood lumber" : "whitewood board"}`;
  return `${nominal} ${sp.storeName}`;
}

export function buildShopping(design: Design, ctx: Ctx, cut: CutList, needsAnchor: boolean): Shopping {
  const items: ShopItem[] = [];

  // Lumber: one line per stock × species × length.
  const boards = new Map<string, { stock: keyof typeof STOCK_INFO; species: keyof typeof SPECIES_INFO; length: number; qty: number; labels: Set<string> }>();
  for (const b of cut.boards) {
    const key = `${b.stock}~${b.species}~${b.length}`;
    if (!boards.has(key)) boards.set(key, { stock: b.stock, species: b.species, length: b.length, qty: 0, labels: new Set() });
    const e = boards.get(key)!;
    e.qty++;
    b.cuts.forEach((c) => e.labels.add(c.label));
  }
  for (const b of boards.values()) {
    const s = STOCK_INFO[b.stock];
    const sp = SPECIES_INFO[b.species];
    const name =
      s.cls === "dowel"
        ? `${s.label}, ${sp.label.toLowerCase()}, ${lengthLabel(b.length)}`
        : s.cls === "panel"
          ? `Edge-glued pine panel, 3/4 in. × ${s.w} in. × ${lengthLabel(b.length)}`
          : `${s.label} ${sp.label.toLowerCase()}, ${lengthLabel(b.length)}`;
    items.push(
      item(
        "lumber",
        name,
        `Parts ${[...b.labels].sort().join(", ")}${s.cls === "board" ? ` · actual ${frac(s.t)} × ${frac(s.w)} in.` : ""}`,
        b.qty,
        b.qty === 1 ? "board" : "boards",
        stockPrice(b.stock, b.species, b.length),
        boardQuery(b.stock, b.species, b.length),
      ),
    );
  }

  // Sheet goods.
  const sheets = new Map<string, { label: string; qty: number; each: number; query: string; labels: Set<string> }>();
  for (const sh of cut.sheets) {
    const label = sheetLabel(sh);
    if (!sheets.has(label)) {
      const s = STOCK_INFO[sh.stock];
      sheets.set(label, {
        label,
        qty: 0,
        each: sheetPrice(sh),
        query: `${frac(s.t)} in x ${sh.width / 12} ft x ${sh.length / 12} ft ${SPECIES_INFO[sh.species].storeName}`,
        labels: new Set(),
      });
    }
    const e = sheets.get(label)!;
    e.qty++;
    sh.rects.forEach((r) => e.labels.add(r.label));
  }
  for (const s of sheets.values()) {
    items.push(item("sheet", s.label.charAt(0).toUpperCase() + s.label.slice(1), `Parts ${[...s.labels].sort().join(", ")}`, s.qty, s.qty === 1 ? "panel" : "panels", s.each, s.query));
  }

  // Hardware from every joint, with spares, rounded up to whole packs.
  const hw = new Map<string, { label: string; need: number; pack: number; each: number; query: string }>();
  let glueArea = 0;
  for (const j of ctx.joints) {
    if (!j.touching) continue;
    if (j.joint.glue) glueArea += Math.max(j.glueArea, j.contact.area);
    for (const h of j.hardware) {
      if (!hw.has(h.key)) hw.set(h.key, { label: h.label, need: 0, pack: h.pack, each: h.each, query: h.query });
      hw.get(h.key)!.need += h.count;
    }
  }
  for (const g of cut.groups) {
    if (g.boardsPerPart > 1) glueArea += g.qty * (g.boardsPerPart - 1) * g.length * g.thickness;
  }
  for (const h of hw.values()) {
    const spare = h.pack >= 20 ? Math.max(2, Math.ceil(h.need * 0.1)) : 0;
    const packs = Math.max(1, Math.ceil((h.need + spare) / h.pack));
    const unit = h.pack === 1 ? "each" : `pack of ${h.pack}`;
    items.push(item("hardware", h.label, `${h.need} needed${spare ? `, plus ${spare} spare` : ""}`, packs, unit, h.each * h.pack, h.query));
  }
  if (glueArea > 0) {
    const big = glueArea > 900;
    items.push(
      item(
        "hardware",
        `Wood glue, ${big ? "16 oz" : "8 oz"}`,
        `About ${Math.round(glueArea)} in² of glue line`,
        1,
        "bottle",
        big ? 8 : 5,
        `wood glue ${big ? "16 oz" : "8 oz"}`,
      ),
    );
  }
  const hasAnchor = design.extras.some((e) => /anti[- ]?tip|anchor|wall strap|furniture strap/i.test(`${e.name} ${e.purpose}`));
  if (needsAnchor && !hasAnchor) {
    items.push(item("hardware", "Furniture anti-tip kit", "Straps the piece to a wall stud", 1, "kit", 8, "furniture anti tip kit"));
  }
  if (design.category === "wall_shelf") {
    items.push(item("hardware", "#10 × 3 in. cabinet screws", "Through the cleat into wall studs", 1, "pack of 25", 9, "#10 x 3 in cabinet screws"));
  }

  // Purchased components and extras.
  const premade = new Map<string, { qty: number; each: number; query: string }>();
  for (const p of design.parts) {
    if (!p.premade) continue;
    const e = premade.get(p.premade.product) ?? { qty: 0, each: p.premade.estPrice, query: p.premade.searchQuery };
    e.qty++;
    premade.set(p.premade.product, e);
  }
  for (const [name, e] of premade) items.push(item("parts", name, "Purchased component", e.qty, "each", e.each, e.query));
  for (const e of design.extras) {
    if (e.qty <= 0) continue;
    items.push(item("parts", e.name, e.purpose, Math.ceil(e.qty), "each", e.estPrice, e.searchQuery));
  }

  for (const f of design.finish.products) items.push(item("finish", f.name, f.purpose, 1, "each", f.estPrice, f.searchQuery));

  const subtotals: Record<ShopSection, number> = { lumber: 0, sheet: 0, hardware: 0, parts: 0, finish: 0 };
  for (const it of items) subtotals[it.section] = r2(subtotals[it.section] + it.total);
  const total = r2(Object.values(subtotals).reduce((a, b) => a + b, 0));
  return { items, subtotals, total, low: Math.round((total * 0.85) / 5) * 5, high: Math.round((total * 1.2) / 5) * 5 };
}
