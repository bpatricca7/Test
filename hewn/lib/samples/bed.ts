import { Kit } from "./kit";

/** Queen platform bed with a plank headboard. 63-1/2 W × 83-1/2 L. */
export function platformBed() {
  const k = new Kit();
  const W = 63.5;
  const L = 83.5;
  const RAIL_TOP = 14;
  const railZ = RAIL_TOP - 7.25;

  k.part("leg-foot-left", "Foot leg, left", "leg", "whitewood", "4x4", { len: RAIL_TOP, along: "z", wide: "x", at: [0, 0, 0] });
  k.part("leg-foot-right", "Foot leg, right", "leg", "whitewood", "4x4", { len: RAIL_TOP, along: "z", wide: "x", at: [W - 3.5, 0, 0] });
  k.part("leg-head-left", "Head post, left", "leg", "whitewood", "4x4", { len: 38, along: "z", wide: "x", at: [0, L - 3.5, 0] });
  k.part("leg-head-right", "Head post, right", "leg", "whitewood", "4x4", { len: 38, along: "z", wide: "x", at: [W - 3.5, L - 3.5, 0] });

  k.part("rail-left", "Left side rail", "rail", "whitewood", "2x8", { len: L - 7, along: "y", wide: "z", at: [0, 3.5, railZ] });
  k.part("rail-right", "Right side rail", "rail", "whitewood", "2x8", { len: L - 7, along: "y", wide: "z", at: [W - 1.5, 3.5, railZ] });
  k.part("rail-foot", "Foot rail", "rail", "whitewood", "2x8", { len: W - 7, along: "x", wide: "z", at: [3.5, 0, railZ] });
  k.part("rail-head", "Head rail", "rail", "whitewood", "2x8", { len: W - 7, along: "x", wide: "z", at: [3.5, L - 1.5, railZ] });

  const cleatZ = RAIL_TOP - 0.75 - 1.5;
  k.part("cleat-left", "Left slat cleat", "cleat", "whitewood", "2x2", { len: L - 7, along: "y", wide: "z", at: [1.5, 3.5, cleatZ] });
  k.part("cleat-right", "Right slat cleat", "cleat", "whitewood", "2x2", { len: L - 7, along: "y", wide: "z", at: [W - 3, 3.5, cleatZ] });

  const beamTop = RAIL_TOP - 0.75;
  k.part("beam", "Centre beam", "beam", "whitewood", "2x6", { len: L - 3, along: "y", wide: "z", at: [W / 2 - 0.75, 1.5, beamTop - 5.5] });
  k.part("beam-foot", "Centre support foot", "leg", "whitewood", "2x4", { len: beamTop - 5.5, along: "z", wide: "y", at: [W / 2 - 0.75, L / 2 - 1.75, 0] });

  const n = 13;
  const gap = (L - 3 - n * 3.5) / (n + 1);
  const slats: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = `slat-${String(i + 1).padStart(2, "0")}`;
    slats.push(id);
    k.part(id, `Slat ${i + 1}`, "slat", "whitewood", "1x4", {
      len: W - 3,
      along: "x",
      wide: "y",
      at: [1.5, 1.5 + gap + i * (3.5 + gap), RAIL_TOP - 0.75],
    });
  }

  k.part("headboard-low", "Lower headboard plank", "headboard", "whitewood", "1x8", { len: W - 7, along: "x", wide: "z", at: [3.5, L - 2.5, 21] });
  k.part("headboard-high", "Upper headboard plank", "headboard", "whitewood", "1x8", { len: W - 7, along: "x", wide: "z", at: [3.5, L - 2.5, 29.25] });

  k.join("rail-left", "leg-foot-left", "bed_rail_bracket");
  k.join("rail-left", "leg-head-left", "bed_rail_bracket");
  k.join("rail-right", "leg-foot-right", "bed_rail_bracket");
  k.join("rail-right", "leg-head-right", "bed_rail_bracket");
  k.join("leg-foot-left", "rail-foot", "lag_bolt");
  k.join("leg-foot-right", "rail-foot", "lag_bolt");
  k.join("leg-head-left", "rail-head", "lag_bolt");
  k.join("leg-head-right", "rail-head", "lag_bolt");
  k.join("cleat-left", "rail-left", "wood_screw", true);
  k.join("cleat-right", "rail-right", "wood_screw", true);
  k.join("beam", "rail-foot", "pocket_screw");
  k.join("beam", "rail-head", "pocket_screw");
  k.join("beam-foot", "beam", "pocket_screw");
  for (const s of slats) {
    k.join(s, "cleat-left", "wood_screw");
    k.join(s, "cleat-right", "wood_screw");
    k.join(s, "beam", "rests_on");
  }
  for (const h of ["headboard-low", "headboard-high"]) {
    k.join(h, "leg-head-left", "pocket_screw", true);
    k.join(h, "leg-head-right", "pocket_screw", true);
  }

  k.step(
    "Build the headboard end",
    ["leg-head-left", "leg-head-right", "rail-head", "headboard-low", "headboard-high"],
    [
      "Lay the two head posts on the floor, 56-1/2 in. apart.",
      "Clamp the head rail between them with its top edge 14 in. from the feet, flush with the back faces of the posts.",
      "Drill through each post and drive two lag screws with washers into each end of the rail.",
      "Pocket-screw and glue the two headboard planks between the posts, 1 in. forward of the back face, with the lower one starting 21 in. from the floor.",
    ],
    { tip: "Drive lag screws with a socket, not an impact driver on full power. Stop when the washer just dimples the wood." },
  );
  k.step(
    "Build the foot end",
    ["leg-foot-left", "leg-foot-right", "rail-foot"],
    [
      "Lay the foot legs 56-1/2 in. apart and clamp the foot rail between them, top edges flush.",
      "Drill and lag through each leg into the rail ends, two per joint.",
    ],
  );
  k.step(
    "Prepare the side rails",
    ["rail-left", "rail-right", "cleat-left", "cleat-right"],
    [
      "Glue and screw a slat cleat along the inside face of each side rail, 3/4 in. below the top edge. A slat laid on the cleat should sit flush with the rail top.",
      "Screw the hook plates of the bed-rail brackets to both ends of each rail.",
      "Screw the matching slotted plates to the inside faces of the legs so the rail tops land flush with the leg tops.",
    ],
    { caution: "Measure the bracket positions from the top of the leg on all four corners. A 1/8 in. error leaves the bed rocking." },
  );
  k.step(
    "Stand the frame and add the centre beam",
    ["beam", "beam-foot"],
    [
      "In the bedroom, stand the two ends up and hook both side rails into their brackets. Tap each down until it seats.",
      "Pocket-screw the centre support foot to the underside of the centre beam at its midpoint.",
      "Drop the beam between the head and foot rails, 3/4 in. below their top edges, and pocket-screw each end.",
    ],
    { tip: "Assemble in the room where the bed will live. The brackets let it come apart again for moving." },
  );
  k.step(
    "Lay the slats",
    slats,
    [
      "Lay the 13 slats across the cleats and the centre beam with 2-1/2 in. gaps.",
      "Drill and drive two screws through each end of every slat into the cleat.",
      "Slats simply rest on the centre beam. Do not screw them there.",
    ],
    { tip: "Cut a 2-1/2 in. spacer block and leapfrog it along as you go." },
  );

  return k.build({
    title: "Queen Platform Bed with Plank Headboard",
    tagline: "A low, solid platform frame that needs no box spring and knocks down to move.",
    category: "bed",
    style: "rustic modern",
    skill: "intermediate",
    description:
      "Chunky 4x4 posts and 2x8 rails give this bed real visual weight. A centre beam with its own foot carries the middle of the slats, so the platform stays flat and quiet under a foam or hybrid mattress.",
    mattress: "queen",
    lookalike: {
      signature: [
        { feature: "Thick square corner posts", howWeMatchIt: "Solid 4x4s, with the head posts running up to carry the headboard." },
        { feature: "Deep, plain side rails", howWeMatchIt: "2x8 rails set flush with the tops of the foot posts." },
        { feature: "Horizontal plank headboard", howWeMatchIt: "Two 1x8 planks with a slim shadow gap between them." },
      ],
      differences: ["Framing lumber instead of kiln-dried hardwood: sand thoroughly and use a conditioner before staining."],
    },
    extras: [{ name: "Felt furniture pads, heavy duty 2 in.", qty: 5, purpose: "Under each post and the centre foot.", searchQuery: "heavy duty felt furniture pads 2 in", estPrice: 0.8 }],
    tools: ["tape_measure", "speed_square", "circular_saw", "miter_saw", "drill_driver", "pocket_hole_jig", "clamps", "orbital_sander", "level"],
    finish: {
      summary: "Deep walnut-brown stain with a low-sheen protective coat",
      colorHex: "#6B4A32",
      products: [
        { name: "Sandpaper assortment, 80/120/180 grit", purpose: "Surface prep", searchQuery: "sandpaper assortment 80 120 180", estPrice: 9 },
        { name: "Pre-stain wood conditioner", purpose: "Even colour on softwood", searchQuery: "pre stain wood conditioner", estPrice: 13 },
        { name: "Oil-based stain, dark walnut", purpose: "Colour", searchQuery: "oil based wood stain dark walnut", estPrice: 11 },
        { name: "Wipe-on polyurethane, satin", purpose: "Protection", searchQuery: "wipe on polyurethane satin", estPrice: 16 },
      ],
      steps: [
        "Finish the parts before final assembly: it is far easier than working around a built bed.",
        "Sand the posts, rails and headboard planks through 80, 120 and 180 grit. Slats and cleats only need the splinters knocked off.",
        "Apply conditioner, then stain. Wipe off the excess after 5–10 minutes and let it dry overnight.",
        "Wipe on three coats of polyurethane, 3 hours apart.",
      ],
    },
    estimatedHours: 8,
    cautions: ["4x4 posts and 2x8 rails are heavy. Get a second pair of hands to stand the frame up."],
  });
}
