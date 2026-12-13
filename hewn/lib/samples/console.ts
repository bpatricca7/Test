import { Kit } from "./kit";

/** Slatted red-oak console table. 50 W × 14-1/2 D × 32 H. */
export function consoleTable() {
  const k = new Kit();
  const OX = 2; // top overhang at each end
  const OY = 0.75; // top overhang front and back
  const FW = 46; // frame width
  const FD = 13; // frame depth
  const LEG = 31.25;

  const legs: [string, string, number, number][] = [
    ["leg-fl", "Front left leg", 0, 0],
    ["leg-fr", "Front right leg", FW - 1.5, 0],
    ["leg-bl", "Back left leg", 0, FD - 1.5],
    ["leg-br", "Back right leg", FW - 1.5, FD - 1.5],
  ];
  for (const [id, name, x, y] of legs) {
    k.part(id, name, "leg", "red_oak", "2x2", { len: LEG, along: "z", wide: "x", at: [OX + x, OY + y, 0] });
  }

  const az = LEG - 3.5;
  k.part("apron-front", "Front apron", "apron", "red_oak", "1x4", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + 0.25, az] });
  k.part("apron-back", "Back apron", "apron", "red_oak", "1x4", { len: FW - 3, along: "x", wide: "z", at: [OX + 1.5, OY + FD - 1, az] });
  k.part("apron-left", "Left apron", "apron", "red_oak", "1x4", { len: FD - 3, along: "y", wide: "z", at: [OX + 0.25, OY + 1.5, az] });
  k.part("apron-right", "Right apron", "apron", "red_oak", "1x4", { len: FD - 3, along: "y", wide: "z", at: [OX + FW - 1, OY + 1.5, az] });

  const sz = 6;
  k.part("stretcher-left", "Left shelf stretcher", "stretcher", "red_oak", "1x2", { len: FD - 3, along: "y", wide: "z", at: [OX + 0.375, OY + 1.5, sz] });
  k.part("stretcher-right", "Right shelf stretcher", "stretcher", "red_oak", "1x2", { len: FD - 3, along: "y", wide: "z", at: [OX + FW - 1.125, OY + 1.5, sz] });

  const slatY = [2.125, 5.25, 8.375];
  slatY.forEach((y, i) => {
    k.part(`slat-${i + 1}`, `Shelf slat ${i + 1}`, "slat", "red_oak", "1x3", {
      len: FW - 0.75,
      along: "x",
      wide: "y",
      at: [OX + 0.375, OY + y, sz + 1.5],
      note: "Ease all four long edges with 120-grit paper.",
    });
  });

  k.part("top", "Top", "top", "red_oak", "1x8", {
    len: FW + 2 * OX,
    width: 14.5,
    along: "x",
    wide: "y",
    at: [0, 0, LEG],
    note: "Glue up from two boards, then round over the top edges 1/8 in.",
  });

  for (const side of ["left", "right"] as const) {
    const f = side === "left" ? "fl" : "fr";
    const b = side === "left" ? "bl" : "br";
    k.join(`apron-${side}`, `leg-${f}`, "pocket_screw", true);
    k.join(`apron-${side}`, `leg-${b}`, "pocket_screw", true);
    k.join(`stretcher-${side}`, `leg-${f}`, "pocket_screw", true);
    k.join(`stretcher-${side}`, `leg-${b}`, "pocket_screw", true);
  }
  k.join("apron-front", "leg-fl", "pocket_screw", true);
  k.join("apron-front", "leg-fr", "pocket_screw", true);
  k.join("apron-back", "leg-bl", "pocket_screw", true);
  k.join("apron-back", "leg-br", "pocket_screw", true);
  for (let i = 1; i <= 3; i++) {
    k.join(`slat-${i}`, "stretcher-left", "wood_screw");
    k.join(`slat-${i}`, "stretcher-right", "wood_screw");
  }
  for (const a of ["apron-front", "apron-back", "apron-left", "apron-right"]) k.join(a, "top", "figure8");

  k.step(
    "Build the two end frames",
    ["leg-fl", "leg-bl", "apron-left", "stretcher-left", "leg-fr", "leg-br", "apron-right", "stretcher-right"],
    [
      "Lay the front left and back left legs flat on the bench, 10 in. apart, with their best faces down.",
      "Set the left apron between them, flush with the top of the legs and 1/4 in. back from the outside face. Glue, clamp, and drive the pocket screws.",
      "Mark 6 in. up from the foot of each leg. Fit the left shelf stretcher with its bottom edge on those marks, centred on the leg, and fasten it the same way.",
      "Repeat for the right end frame, making it a mirror image.",
    ],
    { tip: "A 1/4 in. scrap of plywood under the apron sets the reveal perfectly every time." },
  );
  k.step(
    "Join the end frames with the long aprons",
    ["apron-front", "apron-back"],
    [
      "Stand both end frames upside down on a flat surface.",
      "Glue and clamp the front apron between the two front legs, pocket holes facing in, 1/4 in. back from the leg faces. Drive the screws.",
      "Do the same with the back apron.",
      "Measure both diagonals of the frame. Nudge it until they match within 1/16 in., then leave it clamped until the glue sets.",
    ],
    { caution: "If the diagonals differ, the table will rock. Fix it now, before the glue grabs." },
  );
  k.step(
    "Fit the shelf slats",
    ["slat-1", "slat-2", "slat-3"],
    [
      "Flip the frame upright. Lay the three slats across the stretchers with 5/8 in. gaps between them and to the legs.",
      "Drill a countersunk clearance hole at each end of every slat, centred over the stretcher.",
      "Drive one screw per end. Do not glue: single screws let each slat move a little with the seasons.",
    ],
    { tip: "Two 5/8 in. spacer blocks make the gaps identical without measuring." },
  );
  k.step(
    "Attach the top",
    ["top"],
    [
      "Lay the top face down on a blanket. Centre the frame on it upside down: 2 in. overhang at each end, 3/4 in. front and back.",
      "Seat a figure-8 fastener in each recess on the aprons and screw it to the apron.",
      "Swing each fastener slightly off square, then screw it into the top with 5/8 in. screws.",
    ],
    { caution: "Never glue or hard-screw a solid top to its base. It needs to swell and shrink about 1/8 in. a year." },
  );

  return k.build({
    title: "Slatted Oak Console Table",
    tagline: "A slim entry table with a floating slatted shelf and a solid oak top.",
    category: "console_table",
    style: "warm modern",
    skill: "beginner",
    description:
      "Four square oak legs carry a recessed apron and a low slatted shelf. The joinery is all pocket screws hidden on the inside faces, so the outside reads as clean, uninterrupted oak.",
    mattress: null,
    lookalike: {
      signature: [
        { feature: "Slim square legs set at the corners", howWeMatchIt: "Solid 2x2 red oak, left square and crisp." },
        { feature: "Recessed apron with a shadow line", howWeMatchIt: "1x4 aprons set back 1/4 in. from the leg faces." },
        { feature: "Open slatted lower shelf", howWeMatchIt: "Three 1x3 oak slats on hidden stretchers, 5/8 in. gaps." },
        { feature: "Thin overhanging top", howWeMatchIt: "3/4 in. oak glued from two boards, 2 in. overhang at the ends." },
      ],
      differences: ["Pocket-screw joinery instead of mortise and tenon.", "Red oak has a pinker cast than white oak until it is stained."],
    },
    extras: [{ name: "Felt furniture pads, 1 in.", qty: 4, purpose: "Protect the floor and take up small unevenness.", searchQuery: "1 in felt furniture pads", estPrice: 0.5 }],
    tools: ["tape_measure", "speed_square", "miter_saw", "drill_driver", "pocket_hole_jig", "clamps", "orbital_sander"],
    finish: {
      summary: "Natural oak with a warm, matte hardwax-oil sheen",
      colorHex: "#C89B62",
      products: [
        { name: "Sandpaper assortment, 120/180/220 grit", purpose: "Surface prep", searchQuery: "sandpaper assortment 120 180 220", estPrice: 9 },
        { name: "Hardwax oil, natural", purpose: "Colour and protection in one coat", searchQuery: "hardwax oil wood finish natural", estPrice: 32 },
      ],
      steps: [
        "Sand every part to 120, then 180 grit. Stop at 180 on oak so the oil can soak in.",
        "Vacuum, then wipe with a barely damp rag to raise the grain. Knock it back with 220 by hand.",
        "Wipe on a thin coat of hardwax oil with a white pad. Wait 15 minutes and buff off everything that has not soaked in.",
        "Let it cure 24 hours. Apply a second thin coat to the top only.",
      ],
    },
    estimatedHours: 5,
    cautions: ["Oak splits if you skip pilot holes. Drill every one."],
  });
}
