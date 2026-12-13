import { Kit } from "./kit";

/** Mid-century open nightstand on tapered legs. 20 W × 16-1/4 D × 24 H. */
export function nightstand() {
  const k = new Kit();
  const W = 20;
  const D = 16;
  const LEG = 8;
  const boxH = 16;

  const legs: [string, string, number, number][] = [
    ["leg-fl", "Front left leg", 1, 1],
    ["leg-fr", "Front right leg", W - 2.5, 1],
    ["leg-bl", "Back left leg", 1, D - 2.5],
    ["leg-br", "Back right leg", W - 2.5, D - 2.5],
  ];
  for (const [id, name, x, y] of legs) {
    k.part(id, name, "leg", "poplar", "2x2", {
      len: LEG,
      along: "z",
      wide: "x",
      at: [x, y, 0],
      shape: "tapered",
      taperTo: 1,
      note: "Taper the two inside faces from full size at the top to 1 in. at the floor.",
    });
  }

  k.part("bottom", "Case bottom", "bottom", "birch_ply", "sheet_3_4", { len: W, width: D, along: "x", wide: "y", at: [0, 0, LEG] });
  k.part("side-left", "Left side", "side", "birch_ply", "sheet_3_4", { len: boxH - 1.5, width: D, along: "z", wide: "y", at: [0, 0, LEG + 0.75] });
  k.part("side-right", "Right side", "side", "birch_ply", "sheet_3_4", { len: boxH - 1.5, width: D, along: "z", wide: "y", at: [W - 0.75, 0, LEG + 0.75] });
  k.part("top", "Top", "top", "birch_ply", "sheet_3_4", { len: W, width: D, along: "x", wide: "y", at: [0, 0, LEG + boxH - 0.75] });
  k.part("shelf", "Shelf", "shelf", "birch_ply", "sheet_3_4", { len: W - 1.5, width: D - 0.5, along: "x", wide: "y", at: [0.75, 0.5, LEG + 7.5] });
  k.part("back", "Back panel", "back", "birch_ply", "sheet_1_4", { len: W, width: boxH, along: "x", wide: "z", at: [0, D, LEG] });

  k.join("side-left", "bottom", "pocket_screw", true);
  k.join("side-right", "bottom", "pocket_screw", true);
  k.join("side-left", "top", "pocket_screw", true);
  k.join("side-right", "top", "pocket_screw", true);
  k.join("shelf", "side-left", "dado", true);
  k.join("shelf", "side-right", "dado", true);
  for (const p of ["side-left", "side-right", "top", "bottom", "shelf"]) k.join("back", p, "brad_nail", true);
  for (const [id] of legs) k.join(id, "bottom", "mounting_plate");

  k.step(
    "Assemble the case",
    ["bottom", "side-left", "side-right", "shelf", "top"],
    [
      "Glue the shelf into the dados in both sides, set back 1/2 in. from the front edge.",
      "Stand that H-shaped assembly on the case bottom, flush at the ends and edges. Glue, clamp, and drive pocket screws from the outside faces of the sides down into the bottom.",
      "Glue and clamp the top on, and drive pocket screws up into it from the sides.",
    ],
    { tip: "Put the pocket holes on the outside faces of the sides, at the very top and bottom. The top hides one row, and the other faces the floor." },
  );
  k.step(
    "Square it with the back",
    ["back"],
    [
      "Lay the case on its front. Check the diagonals and adjust until they match.",
      "Glue the back edges, lay the back panel on, and nail it every 6 in. into the sides, top, bottom and shelf.",
    ],
  );
  k.step(
    "Mount the legs",
    ["leg-fl", "leg-fr", "leg-bl", "leg-br"],
    [
      "Turn the case upside down. Mark a point 1-3/4 in. in from both edges at each corner.",
      "Centre a mounting plate on each mark and fasten it with four 5/8 in. screws.",
      "Thread the hanger bolt into the top of each leg and spin the legs on, tapers facing inward.",
    ],
    { caution: "Use screws no longer than 5/8 in. here. Anything longer comes through the inside of the cabinet." },
  );

  return k.build({
    title: "Mid-Century Open Nightstand",
    tagline: "A crisp birch box floating on slim tapered legs.",
    category: "nightstand",
    style: "mid-century modern",
    skill: "intermediate",
    description:
      "One open cubby, one shelf, and four tapered legs. The case is a simple plywood box held square by its back panel; the legs spin onto steel plates so they can come off for moving.",
    mattress: null,
    lookalike: {
      signature: [
        { feature: "Box floating above the floor", howWeMatchIt: "8 in. legs set 1 in. in from every corner." },
        { feature: "Tapered round-feel legs", howWeMatchIt: "2x2 poplar tapered on two faces down to 1 in." },
        { feature: "Pale wood with thin edges", howWeMatchIt: "3/4 in. birch plywood with edge banding on the front." },
      ],
      differences: ["Legs are square-tapered rather than turned.", "Open cubby instead of a drawer, to keep the build approachable."],
    },
    extras: [
      { name: "Straight top plates with hanger bolts (4-pack)", qty: 1, purpose: "Mounts the legs to the case.", searchQuery: "straight top plate table leg mounting hanger bolt", estPrice: 9 },
      { name: "Iron-on birch edge banding, 3/4 in. × 25 ft", qty: 1, purpose: "Covers the plywood edges on the front.", searchQuery: "birch iron on edge banding 3/4 in", estPrice: 9 },
    ],
    tools: ["tape_measure", "speed_square", "circular_saw", "router", "drill_driver", "pocket_hole_jig", "clamps", "brad_nailer", "orbital_sander", "hand_saw"],
    finish: {
      summary: "Clear satin on the birch, with legs stained a shade darker",
      colorHex: "#DDC49A",
      products: [
        { name: "Sandpaper assortment, 150/220 grit", purpose: "Surface prep", searchQuery: "sandpaper assortment 150 220", estPrice: 8 },
        { name: "Water-based polyurethane, clear satin", purpose: "Topcoat", searchQuery: "water based polyurethane clear satin quart", estPrice: 22 },
        { name: "Gel stain, walnut", purpose: "Optional contrast on the legs", searchQuery: "gel stain walnut half pint", estPrice: 12 },
      ],
      steps: [
        "Iron on the edge banding, trim it flush, and sand everything to 220.",
        "If you want contrast, stain the legs with gel stain before mounting them.",
        "Apply three thin coats of water-based polyurethane, sanding lightly between coats.",
      ],
    },
    estimatedHours: 4,
    cautions: ["Tapering legs on a table saw needs a taper jig. A hand saw and a plane work just as well for four short legs."],
  });
}
