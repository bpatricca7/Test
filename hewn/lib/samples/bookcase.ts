import { Kit } from "./kit";

/** Birch plywood bookcase with dadoed shelves. 28 W × 11-1/2 D × 60 H. */
export function bookcase() {
  const k = new Kit();
  const W = 28;
  const D = 11.25;
  const H = 60;
  const inner = W - 1.5;

  k.part("side-left", "Left side", "side", "birch_ply", "sheet_3_4", { len: H, width: D, along: "z", wide: "y", at: [0, 0, 0] });
  k.part("side-right", "Right side", "side", "birch_ply", "sheet_3_4", { len: H, width: D, along: "z", wide: "y", at: [W - 0.75, 0, 0] });

  const shelfZ = [3.5, 17.5, 31.5, 45.5];
  const shelfIds: string[] = [];
  shelfZ.forEach((z, i) => {
    const id = i === 0 ? "bottom" : `shelf-${i}`;
    shelfIds.push(id);
    k.part(id, i === 0 ? "Bottom shelf" : `Shelf ${i}`, i === 0 ? "bottom" : "shelf", "birch_ply", "sheet_3_4", {
      len: inner,
      width: D,
      along: "x",
      wide: "y",
      at: [0.75, 0, z],
    });
  });
  k.part("top", "Top", "top", "birch_ply", "sheet_3_4", { len: inner, width: D, along: "x", wide: "y", at: [0.75, 0, H - 0.75] });
  k.part("kick", "Toe kick", "rail", "poplar", "1x4", { len: inner, along: "x", wide: "z", at: [0.75, 0.75, 0] });
  k.part("back", "Back panel", "back", "birch_ply", "sheet_1_4", { len: H, width: W, along: "z", wide: "x", at: [0, D, 0] });

  for (const id of [...shelfIds, "top"]) {
    const method = id === "top" ? "rabbet" : "dado";
    k.join(id, "side-left", method, true);
    k.join(id, "side-right", method, true);
  }
  k.join("kick", "side-left", "pocket_screw", true);
  k.join("kick", "side-right", "pocket_screw", true);
  k.join("bottom", "kick", "wood_screw", true);
  k.join("back", "side-left", "brad_nail", true);
  k.join("back", "side-right", "brad_nail", true);
  for (const id of [...shelfIds, "top"]) k.join("back", id, "brad_nail", true);

  k.step(
    "Glue the shelves into one side",
    ["side-left", "bottom", "shelf-1", "shelf-2", "shelf-3", "top"],
    [
      "Lay the left side on the bench with its dados facing up.",
      "Brush glue into the first dado. Stand the bottom shelf in it, front edges flush, and tap it home with a block.",
      "Repeat for shelves 1, 2 and 3, then seat the top in its rabbet.",
      "Check each shelf with a square before the glue grabs.",
    ],
    { tip: "Dry-fit everything once without glue. Plywood varies, and a dado that is a hair tight is easier to fix now." },
  );
  k.step(
    "Close the case and add the toe kick",
    ["side-right", "kick"],
    [
      "Glue the dados in the right side and lower it onto the standing shelves.",
      "Clamp across the case at every shelf, front and back, until glue squeezes out evenly.",
      "Fit the toe kick under the bottom shelf, 3/4 in. back from the front edge. Pocket-screw it to both sides, then screw down through the bottom shelf into it.",
    ],
    { caution: "Use scrap blocks under the clamp jaws so they do not dent the birch face." },
  );
  k.step(
    "Square the case with the back",
    ["back"],
    [
      "Lay the case face down. Measure both diagonals and rack the case until they match.",
      "Run a bead of glue along the back edges of the sides, shelves and top.",
      "Lay the back panel on, flush all round. Nail one corner, re-check the diagonals, then nail every 6 in. into the sides and each shelf.",
    ],
    { tip: "The back is what keeps a bookcase from folding sideways. Glue plus nails makes it a rigid panel." },
  );

  return k.build({
    title: "Birch Plywood Bookcase",
    tagline: "Five fixed shelves, clean edges and a back that keeps it dead square.",
    category: "bookshelf",
    style: "Scandinavian minimal",
    skill: "intermediate",
    description:
      "A tall, narrow case cut from a single sheet and a half of birch plywood. Every shelf sits in a glued dado, so the weight of the books goes straight into the sides instead of hanging on screws.",
    mattress: null,
    lookalike: {
      signature: [
        { feature: "Thin, uniform shelf lines", howWeMatchIt: "3/4 in. birch plywood throughout, with the ply edge left showing." },
        { feature: "No visible fasteners", howWeMatchIt: "Glued dados inside; nails only on the back." },
        { feature: "Recessed plinth", howWeMatchIt: "A poplar toe kick set 3/4 in. behind the front edge." },
      ],
      differences: ["Exposed ply edges instead of solid edge banding (iron-on banding is listed as an option)."],
    },
    extras: [
      { name: "Iron-on birch edge banding, 3/4 in. × 25 ft", qty: 1, purpose: "Optional: covers the plywood edges on the front.", searchQuery: "birch iron on edge banding 3/4 in", estPrice: 9 },
    ],
    tools: ["tape_measure", "speed_square", "circular_saw", "router", "drill_driver", "pocket_hole_jig", "clamps", "brad_nailer", "orbital_sander"],
    finish: {
      summary: "Clear, water-white satin that keeps the birch pale",
      colorHex: "#E6D2AC",
      products: [
        { name: "Sandpaper assortment, 150/220 grit", purpose: "Surface prep", searchQuery: "sandpaper assortment 150 220", estPrice: 8 },
        { name: "Water-based polyurethane, clear satin", purpose: "Protective topcoat that does not yellow", searchQuery: "water based polyurethane clear satin quart", estPrice: 22 },
      ],
      steps: [
        "Sand all faces to 150, then 220 grit. Plywood veneer is thin: let the sander float.",
        "Brush on a thin coat of water-based polyurethane. Let it dry 2 hours.",
        "Sand lightly with 220 to knock down raised grain, vacuum, and apply a second coat.",
        "A third coat on the shelves helps where books slide in and out.",
      ],
    },
    estimatedHours: 6,
    cautions: ["Full sheets of plywood are heavy and awkward. Have the store make the first rip cuts, or support the sheet on foam board while you cut."],
  });
}
