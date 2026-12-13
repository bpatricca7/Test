import { Kit } from "./kit";

/** Chunky 2x entry bench. 48 W × 14-1/2 D × 18 H. */
export function bench() {
  const k = new Kit();
  const LEG = 16.5;
  const x0 = 2;
  const x1 = 42.5;
  const y0 = 1;
  const y1 = 12;

  const legs: [string, string, number, number][] = [
    ["leg-fl", "Front left leg", x0, y0],
    ["leg-fr", "Front right leg", x1, y0],
    ["leg-bl", "Back left leg", x0, y1],
    ["leg-br", "Back right leg", x1, y1],
  ];
  for (const [id, name, x, y] of legs) {
    k.part(id, name, "leg", "whitewood", "2x4", { len: LEG, along: "z", wide: "x", at: [x, y, 0] });
  }
  const az = LEG - 3.5;
  k.part("apron-front", "Front apron", "apron", "whitewood", "2x4", { len: x1 - x0 - 3.5, along: "x", wide: "z", at: [x0 + 3.5, y0, az] });
  k.part("apron-back", "Back apron", "apron", "whitewood", "2x4", { len: x1 - x0 - 3.5, along: "x", wide: "z", at: [x0 + 3.5, y1, az] });
  k.part("apron-left", "Left end rail", "apron", "whitewood", "2x4", { len: y1 - y0 - 1.5, along: "y", wide: "z", at: [x0, y0 + 1.5, az] });
  k.part("apron-right", "Right end rail", "apron", "whitewood", "2x4", { len: y1 - y0 - 1.5, along: "y", wide: "z", at: [x1 + 2, y0 + 1.5, az] });
  k.part("brace", "Centre brace", "rail", "whitewood", "2x4", { len: y1 - y0 - 1.5, along: "y", wide: "z", at: [23.25, y0 + 1.5, az] });

  k.part("seat-front", "Front seat board", "seat", "whitewood", "2x8", {
    len: 48,
    along: "x",
    wide: "y",
    at: [0, 0, LEG],
    note: "Round over the top edges and ends 1/4 in.",
  });
  k.part("seat-back", "Back seat board", "seat", "whitewood", "2x8", {
    len: 48,
    along: "x",
    wide: "y",
    at: [0, 7.25, LEG],
    note: "Round over the top edges and ends 1/4 in.",
  });

  k.join("apron-left", "leg-fl", "pocket_screw", true);
  k.join("apron-left", "leg-bl", "pocket_screw", true);
  k.join("apron-right", "leg-fr", "pocket_screw", true);
  k.join("apron-right", "leg-br", "pocket_screw", true);
  k.join("apron-front", "leg-fl", "pocket_screw", true);
  k.join("apron-front", "leg-fr", "pocket_screw", true);
  k.join("apron-back", "leg-bl", "pocket_screw", true);
  k.join("apron-back", "leg-br", "pocket_screw", true);
  k.join("brace", "apron-front", "pocket_screw", true);
  k.join("brace", "apron-back", "pocket_screw", true);
  k.join("apron-front", "seat-front", "pocket_screw");
  k.join("apron-back", "seat-back", "pocket_screw");
  for (const rail of ["apron-left", "apron-right", "brace"]) {
    k.join(rail, "seat-front", "figure8");
    k.join(rail, "seat-back", "figure8");
  }

  k.step(
    "Build the two leg frames",
    ["leg-fl", "leg-bl", "apron-left", "leg-fr", "leg-br", "apron-right"],
    [
      "Lay the front left and back left legs on edge, 9-1/2 in. apart, wide faces toward each other's ends.",
      "Glue and clamp the left end rail between them, flush with the tops and outside faces. Drive two 2-1/2 in. pocket screws per end.",
      "Build the right frame as a mirror image.",
    ],
    { tip: "Pick the straightest 2x4s in the stack and let them sit indoors for a week before cutting. Framing lumber is sold wet." },
  );
  k.step(
    "Connect the frames",
    ["apron-front", "apron-back", "brace"],
    [
      "Stand the leg frames upside down. Glue and screw the front apron between the two front legs, flush with their outside faces.",
      "Add the back apron the same way.",
      "Fit the centre brace midway between the frames and pocket-screw it into both aprons.",
      "Check the diagonals match, then let the glue set.",
    ],
    { caution: "Clamp each joint before driving: a 2-1/2 in. pocket screw will pull an unclamped joint out of line." },
  );
  k.step(
    "Fasten the seat",
    ["seat-front", "seat-back"],
    [
      "Lay both seat boards face down, tight together, best faces down. Centre the base on them upside down: 2 in. overhang at each end, 1 in. front and back.",
      "Drive pocket screws from the front apron up into the front board and from the back apron into the back board.",
      "Along the end rails and the centre brace, use figure-8 fasteners into each board instead of fixed screws.",
    ],
    { tip: "Each wide board is locked along one apron only, so it can swell toward the middle without splitting." },
  );

  return k.build({
    title: "Farmhouse Entry Bench",
    tagline: "A two-plank seat on a stout frame that shrugs off daily use.",
    category: "bench",
    style: "modern farmhouse",
    skill: "beginner",
    description:
      "Built entirely from 2x4s and 2x8s, this bench is heavy, forgiving and quick. Pocket screws hide under the seat and inside the frame, so no fasteners show from the front.",
    mattress: null,
    lookalike: {
      signature: [
        { feature: "Thick plank seat", howWeMatchIt: "Two 2x8s side by side with softened edges." },
        { feature: "Blocky legs flush with the frame", howWeMatchIt: "2x4 legs with aprons set flush to the outside faces." },
      ],
      differences: ["Construction lumber has rounded corners and more knots than furniture stock; sanding and a dark stain disguise both."],
    },
    extras: [{ name: "Felt furniture pads, 1-1/2 in.", qty: 4, purpose: "Protect the floor.", searchQuery: "1-1/2 in felt furniture pads", estPrice: 0.6 }],
    tools: ["tape_measure", "speed_square", "miter_saw", "drill_driver", "pocket_hole_jig", "clamps", "orbital_sander"],
    finish: {
      summary: "Weathered brown stain under a tough satin topcoat",
      colorHex: "#8A6642",
      products: [
        { name: "Sandpaper assortment, 80/120/180 grit", purpose: "Flatten and smooth framing lumber", searchQuery: "sandpaper assortment 80 120 180", estPrice: 9 },
        { name: "Pre-stain wood conditioner", purpose: "Stops softwood from blotching", searchQuery: "pre stain wood conditioner", estPrice: 13 },
        { name: "Oil-based stain, weathered oak", purpose: "Colour", searchQuery: "oil based wood stain weathered oak", estPrice: 11 },
        { name: "Oil-modified polyurethane, satin", purpose: "Wear layer for a seat", searchQuery: "polyurethane satin quart", estPrice: 18 },
      ],
      steps: [
        "Sand out mill stamps and round corners with 80 grit, then work through 120 and 180.",
        "Brush on conditioner, wait 15 minutes, wipe off.",
        "Wipe on stain along the grain, wait 5–10 minutes, wipe off the excess. Let it dry overnight.",
        "Apply three thin coats of polyurethane, sanding lightly with 220 between coats.",
      ],
    },
    estimatedHours: 3.5,
    cautions: ["Wear eye protection: framing lumber throws chips when pocket-drilled."],
  });
}
