import { Kit } from "./kit";

/** Pine coffee table with a lower shelf. 42 W × 20 D × 17 H. */
export function coffeeTable() {
  const k = new Kit();
  const OX = 1.5;
  const OY = 1;
  const FW = 39;
  const FD = 18;
  const LEG = 16.25;

  const legs: [string, string, number, number][] = [
    ["leg-fl", "Front left leg", 0, 0],
    ["leg-fr", "Front right leg", FW - 1.5, 0],
    ["leg-bl", "Back left leg", 0, FD - 1.5],
    ["leg-br", "Back right leg", FW - 1.5, FD - 1.5],
  ];
  for (const [id, name, x, y] of legs) {
    k.part(id, name, "leg", "pine", "2x2", { len: LEG, along: "z", wide: "x", at: [OX + x, OY + y, 0] });
  }
  const az = LEG - 3.5;
  k.part("apron-front", "Front apron", "apron", "pine", "1x4", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + 0.375, az] });
  k.part("apron-back", "Back apron", "apron", "pine", "1x4", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + FD - 1.125, az] });
  k.part("apron-left", "Left apron", "apron", "pine", "1x4", { len: FD - 3, along: "y", wide: "z", at: [OX + 0.375, OY + 1.5, az] });
  k.part("apron-right", "Right apron", "apron", "pine", "1x4", { len: FD - 3, along: "y", wide: "z", at: [OX + FW - 1.125, OY + 1.5, az] });
  k.part("brace", "Centre brace", "rail", "pine", "1x4", { len: FD - 2.25, along: "y", wide: "z", at: [OX + FW / 2 - 0.375, OY + 1.125, az] });

  const sz = 4;
  k.part("stretcher-front", "Front shelf rail", "stretcher", "pine", "1x3", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + 0.375, sz] });
  k.part("stretcher-back", "Back shelf rail", "stretcher", "pine", "1x3", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + FD - 1.125, sz] });
  k.part("shelf", "Lower shelf", "shelf", "pine", "panel_3_4", {
    len: FW - 3.25,
    width: FD - 0.75,
    along: "x",
    wide: "y",
    at: [OX + 1.625, OY + 0.375, sz + 2.5],
    note: "Notching is not needed: the shelf sits between the legs.",
  });
  k.part("top", "Top", "top", "pine", "panel_3_4", {
    len: FW + 2 * OX,
    width: FD + 2 * OY,
    along: "x",
    wide: "y",
    at: [0, 0, LEG],
    note: "Soften the top edges with a 1/8 in. round-over.",
  });

  for (const side of ["left", "right"] as const) {
    const f = side === "left" ? "fl" : "fr";
    const b = side === "left" ? "bl" : "br";
    k.join(`apron-${side}`, `leg-${f}`, "pocket_screw", true);
    k.join(`apron-${side}`, `leg-${b}`, "pocket_screw", true);
  }
  for (const pre of ["apron", "stretcher"]) {
    k.join(`${pre}-front`, "leg-fl", "pocket_screw", true);
    k.join(`${pre}-front`, "leg-fr", "pocket_screw", true);
    k.join(`${pre}-back`, "leg-bl", "pocket_screw", true);
    k.join(`${pre}-back`, "leg-br", "pocket_screw", true);
  }
  k.join("brace", "apron-front", "pocket_screw", true);
  k.join("brace", "apron-back", "pocket_screw", true);
  k.join("stretcher-front", "shelf", "z_clip");
  k.join("stretcher-back", "shelf", "z_clip");
  for (const a of ["apron-front", "apron-back", "apron-left", "apron-right"]) k.join(a, "top", "z_clip");

  k.step(
    "Build the front and back frames",
    ["leg-fl", "leg-fr", "apron-front", "stretcher-front", "leg-bl", "leg-br", "apron-back", "stretcher-back"],
    [
      "Before assembly, cut a 1/8 in. groove along the inside face of every apron and shelf rail, 1/2 in. below the top edge. The Z-clips hook into it later.",
      "Lay the two front legs 36 in. apart. Glue and pocket-screw the front apron between them, flush with the tops and 3/8 in. back from the faces.",
      "Fit the front shelf rail the same way with its bottom edge 4 in. above the feet.",
      "Build the back frame to match.",
    ],
    { tip: "Cut the clip grooves on all six rails with one saw setup so the heights match exactly." },
  );
  k.step(
    "Join the frames",
    ["apron-left", "apron-right", "brace"],
    [
      "Stand the front and back frames on their top edges, 15 in. apart.",
      "Glue and pocket-screw the left and right aprons between them.",
      "Add the centre brace between the long aprons at the midpoint. It halves the span of the top.",
      "Check the diagonals and let the glue cure.",
    ],
  );
  k.step(
    "Drop in the shelf",
    ["shelf"],
    [
      "Set the shelf panel on the two shelf rails, centred between the legs.",
      "Hook three Z-clips into each rail's groove and screw them to the underside of the shelf.",
    ],
    { caution: "Leave the 1/8 in. gaps at each end of the shelf. They close up in humid weather." },
  );
  k.step(
    "Attach the top",
    ["top"],
    [
      "Lay the top face down and centre the base on it: 1-1/2 in. overhang at the ends, 1 in. front and back.",
      "Hook Z-clips into the apron grooves, about every 12 in., and screw each to the top.",
      "On the two short aprons, seat the clips halfway into the groove so the top has room to grow.",
    ],
  );

  return k.build({
    title: "Pine Coffee Table with Shelf",
    tagline: "A relaxed two-tier table with square legs and a shelf for books and baskets.",
    category: "coffee_table",
    style: "casual cottage",
    skill: "beginner",
    description:
      "Edge-glued pine panels make the top and shelf, so there is no panel glue-up at all. Both are held with Z-clips, the traditional way to let a solid top move with the seasons.",
    mattress: null,
    lookalike: {
      signature: [
        { feature: "Two-tier silhouette", howWeMatchIt: "A full-length lower shelf 6-1/2 in. off the floor." },
        { feature: "Square legs with a slim reveal", howWeMatchIt: "2x2 legs with aprons set back 3/8 in." },
        { feature: "Thin top with a light overhang", howWeMatchIt: "3/4 in. edge-glued panel overhanging 1 to 1-1/2 in." },
      ],
      differences: ["Pine dents more easily than hardwood. A hard topcoat helps."],
    },
    extras: [{ name: "Felt furniture pads, 1 in.", qty: 4, purpose: "Protect the floor.", searchQuery: "1 in felt furniture pads", estPrice: 0.5 }],
    tools: ["tape_measure", "speed_square", "circular_saw", "miter_saw", "drill_driver", "pocket_hole_jig", "clamps", "orbital_sander"],
    finish: {
      summary: "Honey-toned stain with a durable satin topcoat",
      colorHex: "#D2A765",
      products: [
        { name: "Sandpaper assortment, 120/180/220 grit", purpose: "Surface prep", searchQuery: "sandpaper assortment 120 180 220", estPrice: 9 },
        { name: "Pre-stain wood conditioner", purpose: "Stops pine from blotching", searchQuery: "pre stain wood conditioner", estPrice: 13 },
        { name: "Oil-based stain, golden pecan", purpose: "Colour", searchQuery: "oil based wood stain golden pecan", estPrice: 11 },
        { name: "Water-based polyurethane, satin", purpose: "Hard wear layer", searchQuery: "water based polyurethane satin quart", estPrice: 22 },
      ],
      steps: [
        "Sand through 120, 180 and 220 grit.",
        "Apply conditioner, then stain within two hours. Wipe off the excess and dry overnight.",
        "Brush on three coats of polyurethane on the top and shelf, two elsewhere, sanding lightly between coats.",
      ],
    },
    estimatedHours: 4.5,
    cautions: ["Keep fingers clear when cutting the clip grooves: use a push block."],
  });
}
