import type { Design, Species, Stock } from "../plan/schema";
import { Kit } from "./kit";

/**
 * A bookcase you can break on purpose. The landing page feeds this to the
 * real engine as its sliders move, so visitors watch the same checks a
 * generated plan has to pass.
 */

export type ShelfMaterial = "birch_ply" | "pine" | "mdf";

export interface PlaygroundParams {
  /** Overall width, inches. */
  width: number;
  material: ShelfMaterial;
  back: boolean;
}

export const PLAYGROUND_DEFAULT: PlaygroundParams = { width: 30, material: "birch_ply", back: true };

export const MATERIALS: Record<ShelfMaterial, { label: string; short: string; species: Species; stock: Stock }> = {
  birch_ply: { label: "3/4 in. birch plywood", short: "Plywood", species: "birch_ply", stock: "sheet_3_4" },
  pine: { label: "1x12 pine boards", short: "Pine", species: "pine", stock: "1x12" },
  mdf: { label: "3/4 in. MDF", short: "MDF", species: "mdf", stock: "sheet_3_4" },
};

export function playgroundDesign(p: PlaygroundParams): Design {
  const k = new Kit();
  const W = p.width;
  const D = 11.25;
  const H = 60;
  const inner = W - 1.5;
  const m = MATERIALS[p.material];

  k.part("side-left", "Left side", "side", "birch_ply", "sheet_3_4", { len: H, width: D, along: "z", wide: "y", at: [0, 0, 0] });
  k.part("side-right", "Right side", "side", "birch_ply", "sheet_3_4", { len: H, width: D, along: "z", wide: "y", at: [W - 0.75, 0, 0] });

  const shelfZ = [3.5, 17.5, 31.5, 45.5];
  const shelfIds: string[] = [];
  shelfZ.forEach((z, i) => {
    const id = i === 0 ? "bottom" : `shelf-${i}`;
    shelfIds.push(id);
    k.part(id, i === 0 ? "Bottom shelf" : `Shelf ${i}`, i === 0 ? "bottom" : "shelf", m.species, m.stock, { len: inner, width: D, along: "x", wide: "y", at: [0.75, 0, z] });
  });
  k.part("top", "Top", "top", m.species, m.stock, { len: inner, width: D, along: "x", wide: "y", at: [0.75, 0, H - 0.75] });
  k.part("kick", "Toe kick", "rail", "poplar", "1x4", { len: inner, along: "x", wide: "z", at: [0.75, 0.75, 0] });
  if (p.back) k.part("back", "Back panel", "back", "birch_ply", "sheet_1_4", { len: H, width: W, along: "z", wide: "x", at: [0, D, 0] });

  for (const id of [...shelfIds, "top"]) {
    const method = id === "top" ? "rabbet" : "dado";
    k.join(id, "side-left", method, true);
    k.join(id, "side-right", method, true);
  }
  k.join("kick", "side-left", "pocket_screw", true);
  k.join("kick", "side-right", "pocket_screw", true);
  k.join("bottom", "kick", "wood_screw", true);
  if (p.back) {
    k.join("back", "side-left", "brad_nail", true);
    k.join("back", "side-right", "brad_nail", true);
    for (const id of [...shelfIds, "top"]) k.join("back", id, "brad_nail", true);
  }

  k.step("Join the shelves to one side", ["side-left", ...shelfIds, "top"], ["Fix each shelf to the left side, front edges flush."]);
  k.step("Close the case", ["side-right", "kick"], ["Add the right side and the toe kick."]);
  if (p.back) k.step("Square the case with the back", ["back"], ["Glue and nail the back on with the diagonals equal."]);

  return k.build({
    title: "Bookcase",
    tagline: "A bookcase to test.",
    category: "bookshelf",
    style: "Plain",
    skill: "beginner",
    description: "A plain bookcase used to demonstrate the structural checks.",
    mattress: null,
    lookalike: { signature: [{ feature: "Even shelf lines", howWeMatchIt: "Four fixed shelves at equal spacing." }], differences: [] },
    extras: [],
    tools: ["tape_measure", "circular_saw", "drill_driver", "clamps"],
    finish: {
      summary: "Clear satin",
      colorHex: p.material === "mdf" ? "#CDB592" : p.material === "pine" ? "#E3C58F" : "#E6D2AC",
      products: [{ name: "Water-based polyurethane, clear satin", purpose: "Topcoat", searchQuery: "water based polyurethane clear satin quart", estPrice: 22 }],
      steps: ["Sand to 220 grit.", "Apply two thin coats."],
    },
    estimatedHours: 5,
    cautions: [],
  });
}
