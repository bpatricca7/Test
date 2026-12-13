import type { Joint, JointMethod } from "../plan/schema";
import { SPECIES_INFO } from "../plan/catalog";
import { frac } from "../plan/format";
import { contact, isEndGrain, type Contact, type RPart } from "./geometry";

/**
 * Joint mechanics.
 *
 * For every joint the designer declares, this module looks at the actual
 * contact patch between the two parts and works out:
 *   - which fastener fits (length that bites without poking through, thread
 *     type for the species, pilot sizes, how many),
 *   - how much tension, shear and bending moment the joint can carry,
 *   - whether the glue line is long-grain (strong) or end-grain (weak),
 *   - how hard the joint needs to be clamped.
 *
 * Allowable fastener loads use the NDS withdrawal form W = 2850·G²·D lb per
 * inch of thread, with a furniture-appropriate factor (design values are
 * calibrated for buildings under decades of load; ×2 lands near ultimate/2.5).
 */

export interface Hardware {
  key: string;
  label: string;
  count: number;
  /** Search phrase for store links. */
  query: string;
  /** Est. price per piece, USD. */
  each: number;
  /** Typical pack size. */
  pack: number;
}

export interface RJoint {
  joint: Joint;
  id: string;
  a: RPart;
  b: RPart;
  contact: Contact;
  touching: boolean;
  hardware: Hardware[];
  /** Number of primary fasteners. */
  n: number;
  /** Allowable tension per fastener, lb. */
  tension: number;
  /** Allowable vertical shear for the whole joint, lb. */
  shear: number;
  glueArea: number;
  glueGrain: "long" | "end" | "none";
  /** Restrains seasonal wood movement across the joint. */
  rigid: boolean;
  /** Gravity-only or adjustable connection. */
  loose: boolean;
  endGrainScrew: boolean;
  /** Extra length added to part A for a tenon or housed joint, in. */
  embed: number;
  /** Joinery prep, shown in the drilling step. */
  prep: string | null;
  /** Human description of the fastening. */
  summary: string;
  /** Clamp guidance for glued joints. */
  clamp: string | null;
  notes: string[];
  /** Fixed moment capacity for brackets, lb·in. */
  fixedMoment: number;
  /** Screw length chosen, in. */
  screwLen: number;
}

const WOOD_SCREW_LENGTHS = [0.75, 1, 1.25, 1.5, 1.625, 2, 2.5, 3, 3.5, 4];
const STRUCTURAL_LENGTHS = [4, 5, 6, 8, 10];
const BRAD_LENGTHS = [0.625, 1, 1.25, 1.5, 2];

const RIGID: JointMethod[] = [
  "pocket_screw",
  "wood_screw",
  "dowel",
  "mortise_tenon",
  "half_lap",
  "edge_glue",
  "face_glue",
  "corner_bracket",
  "lag_bolt",
  "bed_rail_bracket",
];
const LOOSE: JointMethod[] = ["rests_on", "shelf_pin"];

/** Kreg-style pocket screw length for the thickness of the drilled part. */
export function pocketScrewLength(t: number): number {
  if (t < 0.7) return 1;
  if (t < 0.85) return 1.25;
  if (t < 1.2) return 1.5;
  if (t < 1.45) return 2;
  return 2.5;
}

function screwTension(G: number, D: number, penetration: number, endGrain: boolean, sheetEdge: boolean): number {
  let t = 2 * 2850 * G * G * D * Math.max(0, penetration);
  if (endGrain) t *= 0.6;
  if (sheetEdge) t *= 0.6;
  return t;
}

function screwShear(G: number, D: number): number {
  return 2 * 75 * (G / 0.42) * Math.pow(D / 0.164, 1.8);
}

export function resolveJoint(joint: Joint, a: RPart, b: RPart): RJoint {
  const c = contact(a, b);
  const touching = c.kind !== "none";
  const k = c.axis;
  // Patch dimensions.
  const dims = [0, 1, 2].filter((i) => i !== k).map((i) => c.extent[i]);
  const long = Math.max(dims[0] ?? 0, dims[1] ?? 0);
  const short = Math.min(dims[0] ?? 0, dims[1] ?? 0);
  const tA = a.max[k] - a.min[k];
  const dB = b.max[k] - b.min[k];
  const spA = SPECIES_INFO[a.part.species];
  const spB = SPECIES_INFO[b.part.species];
  const hardB = spB.kind === "hardwood" && spB.G > 0.5;
  const endB = isEndGrain(b, k);
  const endA = isEndGrain(a, k);
  const sheetEdgeB = b.sheet && b.ti !== k;
  const m = joint.method;

  const out: RJoint = {
    joint,
    id: joint.id,
    a,
    b,
    contact: c,
    touching,
    hardware: [],
    n: 0,
    tension: 0,
    shear: 0,
    glueArea: joint.glue ? c.area : 0,
    glueGrain: joint.glue ? (endA || endB ? "end" : "long") : "none",
    rigid: RIGID.includes(m) || ((m === "dado" || m === "rabbet" || m === "brad_nail") && joint.glue),
    loose: LOOSE.includes(m),
    endGrainScrew: false,
    embed: 0,
    prep: null,
    summary: "",
    clamp: null,
    notes: [],
    fixedMoment: 0,
    screwLen: 0,
  };
  if (!touching) return out;

  const glueShear = joint.glue && out.glueGrain === "long" ? 150 * c.area : 0;

  switch (m) {
    case "pocket_screw": {
      // Pocket holes are drilled in A; the screw exits A's end/edge into B.
      const tStock = a.part.thickness;
      const L = pocketScrewLength(tStock);
      const thread = hardB ? "fine" : "coarse";
      const n = long < 2.5 ? 1 : Math.max(2, Math.round(long / 6));
      out.n = n;
      out.screwLen = L;
      out.tension = screwTension(spB.G, 0.164, L * 0.5, endB, sheetEdgeB);
      out.shear = n * screwShear(spB.G, 0.164) * 0.8 + glueShear;
      out.endGrainScrew = endB;
      out.hardware.push({
        key: `pocket-${L}-${thread}`,
        label: `Pocket-hole screws, ${frac(L)} in. ${thread}-thread`,
        count: n,
        query: `${frac(L)} in. ${thread} thread pocket hole screws`,
        each: 0.09,
        pack: 100,
      });
      out.prep = `${n} pocket hole${n > 1 ? "s" : ""} in ${a.part.name} (jig set for ${frac(tStock)} in. stock)`;
      out.summary = `${n} × ${frac(L)} in. ${thread}-thread pocket screw${n > 1 ? "s" : ""}${joint.glue ? " + glue" : ""}`;
      out.notes.push(
        "Clamp the joint flush before driving: the angled screw tries to slide the board about 1/32 in. as it pulls tight.",
      );
      break;
    }
    case "wood_screw":
    case "slotted_screw": {
      const structural = tA > 2.3;
      const D = tA >= 1.4 ? 0.19 : 0.164;
      const gauge = D > 0.17 ? "#10" : "#8";
      let L: number;
      if (structural) {
        L = STRUCTURAL_LENGTHS.find((x) => x >= tA + 1.5) ?? 10;
      } else {
        const cap = tA + dB - 0.125;
        const target = tA + Math.min(tA >= 1.4 ? 1.5 : 1, Math.max(0.375, dB - 0.125));
        const fits = WOOD_SCREW_LENGTHS.filter((x) => x <= cap + 1e-6);
        L = fits.find((x) => x >= target - 1e-6) ?? fits[fits.length - 1] ?? WOOD_SCREW_LENGTHS[0];
      }
      const pen = Math.max(0, L - tA);
      const n = c.area < 2.5 ? 1 : Math.max(2, Math.round(long / 8));
      out.n = n;
      out.screwLen = L;
      out.tension = screwTension(spB.G, D, pen, endB, sheetEdgeB);
      out.shear = n * screwShear(spB.G, D) + glueShear;
      out.endGrainScrew = endB;
      const pilot = hardB ? (D > 0.17 ? "9/64" : "1/8") : D > 0.17 ? "1/8" : "7/64";
      const clearance = D > 0.17 ? "3/16" : "11/64";
      if (m === "slotted_screw") {
        out.hardware.push({
          key: `washer-screw-${L}`,
          label: `${gauge} × ${frac(L)} in. washer-head screws`,
          count: n,
          query: `${gauge} x ${frac(L)} in washer head wood screws`,
          each: 0.14,
          pack: 50,
        });
        out.prep = `${n} slotted hole${n > 1 ? "s" : ""} (3/16 × 1/2 in., slot running across the grain of ${b.part.name}) through ${a.part.name}`;
        out.summary = `${n} × ${gauge} × ${frac(L)} in. washer-head screw${n > 1 ? "s" : ""} in slotted holes`;
        out.notes.push(
          "Snug the screws, then back off a quarter turn so the wood can slide in the slot as humidity changes.",
        );
      } else {
        out.hardware.push({
          key: structural ? `structural-${L}` : `wood-screw-${gauge}-${L}`,
          label: structural ? `Structural wood screws, ${frac(L)} in.` : `${gauge} × ${frac(L)} in. wood screws`,
          count: n,
          query: structural ? `${frac(L)} in structural wood screw` : `${gauge} x ${frac(L)} in wood screws`,
          each: structural ? 0.9 : 0.1,
          pack: structural ? 12 : 50,
        });
        out.prep = `${n} countersunk ${clearance} in. clearance hole${n > 1 ? "s" : ""} through ${a.part.name}; ${pilot} in. pilot into ${b.part.name}`;
        out.summary = `${n} × ${structural ? "structural" : gauge} × ${frac(L)} in. screw${n > 1 ? "s" : ""}${joint.glue ? " + glue" : ""}`;
      }
      if (!structural && pen < 0.5) out.notes.push(`Only ${frac(pen)} in. of thread bites into ${b.part.name}.`);
      break;
    }
    case "dowel": {
      const tMin = Math.min(a.part.thickness, short || a.part.thickness);
      const d = tMin >= 1.25 ? 0.5 : tMin >= 0.7 ? 0.375 : 0.25;
      const dl = d >= 0.5 ? 2 : d >= 0.375 ? 1.5 : 1;
      const n = Math.max(2, Math.min(Math.floor(long / (d * 3)), Math.round(long / 4) + 1));
      out.n = n;
      out.tension = Math.PI * d * (dl / 2) * 150;
      out.shear = n * 1000 * d * d + glueShear;
      out.hardware.push({
        key: `dowel-${d}`,
        label: `${frac(d)} × ${frac(dl)} in. fluted dowel pins`,
        count: n,
        query: `${frac(d)} in x ${frac(dl)} in fluted dowel pins`,
        each: 0.12,
        pack: 30,
      });
      out.prep = `${n} × ${frac(d)} in. dowel holes, ${frac(dl / 2 + 1 / 16)} in. deep, in both ${a.part.name} and ${b.part.name}`;
      out.summary = `${n} × ${frac(d)} in. glued dowels`;
      out.notes.push("Drill each hole 1/16 in. deeper than half the dowel so trapped glue has somewhere to go.");
      break;
    }
    case "mortise_tenon": {
      const tenonL = Math.min(1.5, Math.max(0.5, Math.round(dB * 0.6 * 8) / 8));
      const tenonT = Math.max(0.25, Math.round((a.part.thickness / 3) * 8) / 8);
      const tenonW = Math.max(0.5, long - 1);
      out.n = 1;
      out.embed = tenonL;
      out.tension = 150 * 2 * tenonW * tenonL;
      out.shear = 400 * tenonW * tenonT + 150 * 2 * tenonW * tenonL;
      out.glueArea = 2 * tenonW * tenonL;
      out.glueGrain = "long";
      out.prep = `Mortise ${frac(tenonT)} × ${frac(tenonW)} in., ${frac(tenonL + 1 / 16)} in. deep in ${b.part.name}; matching tenon on ${a.part.name}`;
      out.summary = `${frac(tenonT)} × ${frac(tenonW)} × ${frac(tenonL)} in. glued mortise and tenon`;
      out.notes.push("The tenon should slide home with hand pressure. If it needs a mallet, pare the cheeks.");
      break;
    }
    case "dado":
    case "rabbet": {
      const depth = Math.max(0.125, Math.round((Math.min(b.part.thickness, 0.75) / 3) * 16) / 16);
      out.embed = depth;
      out.n = 0;
      out.shear = 400 * depth * long + glueShear;
      out.tension = 0;
      out.prep = `${frac(a.part.thickness)} in. wide ${m}, ${frac(depth)} in. deep, in ${b.part.name} for ${a.part.name}`;
      out.summary = `${frac(depth)} in. deep ${m}${joint.glue ? ", glued" : ""}`;
      out.notes.push("Measure the actual thickness of your stock before cutting: 3/4 in. plywood is usually 23/32 in.");
      break;
    }
    case "half_lap": {
      out.shear = 150 * c.area;
      out.tension = 0;
      out.prep = `Half-lap notch where ${a.part.name} crosses ${b.part.name}`;
      out.summary = "glued half-lap";
      break;
    }
    case "edge_glue":
    case "face_glue": {
      out.shear = 150 * c.area;
      out.summary = m === "edge_glue" ? "edge-glued" : "face-glued";
      out.glueArea = c.area;
      out.glueGrain = endA || endB ? "end" : "long";
      break;
    }
    case "brad_nail": {
      const L = BRAD_LENGTHS.find((x) => x >= tA + 0.6) ?? 2;
      const n = Math.max(2, Math.round(long / 6));
      out.n = n;
      out.screwLen = L;
      out.tension = 15;
      out.shear = n * 35 + glueShear;
      out.hardware.push({
        key: `brad-${L}`,
        label: `18-gauge brad nails, ${frac(L)} in.`,
        count: n,
        query: `18 gauge ${frac(L)} in brad nails`,
        each: 0.01,
        pack: 1000,
      });
      out.summary = `${n} × ${frac(L)} in. brads${joint.glue ? " + glue" : ""}`;
      break;
    }
    case "figure8":
    case "z_clip": {
      const n = Math.max(1, Math.round(long / 12) + (long > 10 ? 1 : 0));
      out.n = n;
      out.tension = screwTension(spB.G, 0.164, 0.5, false, false);
      out.shear = n * 60;
      const isFig = m === "figure8";
      out.hardware.push({
        key: isFig ? "figure8" : "zclip",
        label: isFig ? "Figure-8 tabletop fasteners" : "Z-clip tabletop fasteners",
        count: n,
        query: isFig ? "figure 8 desk top fasteners" : "table top fasteners z clips",
        each: 0.6,
        pack: 10,
      });
      out.hardware.push({
        key: "pan-screw-5/8",
        label: "#8 × 5/8 in. pan-head screws",
        count: isFig ? n * 2 : n,
        query: "#8 x 5/8 in pan head wood screws",
        each: 0.08,
        pack: 50,
      });
      out.prep = isFig
        ? `${n} shallow 3/4 in. recess${n > 1 ? "es" : ""} in the top edge of ${a.part.name} for figure-8 fasteners`
        : `1/8 in. saw-kerf groove, 1/2 in. below the top edge, inside face of ${a.part.name}`;
      out.summary = `${n} ${isFig ? "figure-8 fastener" : "Z-clip"}${n > 1 ? "s" : ""}`;
      out.notes.push("These fasteners pivot or slide, so a solid top can swell and shrink without cracking.");
      break;
    }
    case "corner_bracket": {
      out.n = 1;
      out.fixedMoment = 1500;
      out.tension = 300;
      out.shear = 400;
      out.hardware.push({
        key: "corner-brace",
        label: "Steel corner braces, 2 in.",
        count: 1,
        query: "2 in steel corner brace",
        each: 1.4,
        pack: 4,
      });
      out.hardware.push({
        key: "wood-screw-#8-0.75",
        label: "#8 × 3/4 in. wood screws",
        count: 4,
        query: "#8 x 3/4 in wood screws",
        each: 0.08,
        pack: 50,
      });
      out.summary = "steel corner brace";
      break;
    }
    case "lag_bolt": {
      const L = [2.5, 3, 3.5, 4, 5, 6].find((x) => x >= tA + 1.75) ?? 6;
      const n = Math.max(1, Math.min(3, Math.round(long / 3)));
      out.n = n;
      out.screwLen = L;
      out.tension = screwTension(spB.G, 0.3125, Math.max(0, L - tA), endB, false);
      out.shear = n * 2 * 220 * (spB.G / 0.42);
      out.endGrainScrew = endB;
      out.hardware.push({
        key: `lag-${L}`,
        label: `5/16 × ${frac(L)} in. lag screws with washers`,
        count: n,
        query: `5/16 x ${frac(L)} in lag screw`,
        each: 0.75,
        pack: 1,
      });
      out.prep = `${n} × 5/16 in. clearance hole${n > 1 ? "s" : ""} through ${a.part.name}; 3/16 in. pilot into ${b.part.name}`;
      out.summary = `${n} × 5/16 × ${frac(L)} in. lag screw${n > 1 ? "s" : ""}`;
      break;
    }
    case "bed_rail_bracket": {
      out.n = 1;
      out.fixedMoment = 2500;
      out.tension = 500;
      out.shear = 600;
      out.hardware.push({
        key: "bed-rail-bracket",
        label: "Bed rail brackets",
        count: 1,
        query: "bed rail brackets",
        each: 5.5,
        pack: 4,
      });
      out.summary = "hook-on bed rail bracket";
      out.notes.push("Brackets let the frame knock down for moving. Seat each hook fully before loading the bed.");
      break;
    }
    case "mounting_plate": {
      out.n = 1;
      out.tension = screwTension(spB.G, 0.164, 0.5, false, false);
      out.fixedMoment = 2 * out.tension * 1.25;
      out.shear = 300;
      out.hardware.push({
        key: "pan-screw-5/8",
        label: "#8 × 5/8 in. pan-head screws",
        count: 4,
        query: "#8 x 5/8 in pan head wood screws",
        each: 0.08,
        pack: 50,
      });
      out.summary = "screwed mounting plate";
      break;
    }
    case "shelf_pin": {
      out.n = 2;
      out.shear = 2 * 50;
      out.hardware.push({
        key: "shelf-pin",
        label: "1/4 in. shelf pins",
        count: 2,
        query: "1/4 in shelf pins",
        each: 0.25,
        pack: 12,
      });
      out.prep = `1/4 in. shelf-pin holes, 3/8 in. deep, in ${b.part.name}`;
      out.summary = "rests on shelf pins";
      break;
    }
    case "rests_on": {
      out.shear = c.axis === 2 ? 1e6 : 0;
      out.summary = "rests in place";
      break;
    }
    case "hinge": {
      out.n = 2;
      out.shear = 150;
      out.hardware.push({ key: "hinge", label: "Cabinet hinges", count: 2, query: "cabinet door hinges", each: 3.5, pack: 2 });
      out.summary = "pair of hinges";
      break;
    }
    case "drawer_slide": {
      out.n = 1;
      out.shear = 75;
      out.hardware.push({
        key: "drawer-slide",
        label: "Full-extension drawer slides (each)",
        count: 1,
        query: "full extension ball bearing drawer slides",
        each: 9,
        pack: 2,
      });
      out.summary = "drawer slide";
      break;
    }
  }

  if (joint.glue && out.glueArea > 0 && out.glueGrain === "long") {
    const hard = spA.kind === "hardwood" && spA.G > 0.5;
    const psi = hard ? 200 : 125;
    const force = out.glueArea * psi;
    if (m === "edge_glue" || m === "face_glue") {
      const clamps = Math.max(2, Math.ceil(long / 8));
      out.clamp = `${Math.round(out.glueArea)} in² of glue line × ${psi} psi ≈ ${Math.round(force / 50) * 50} lb of clamping force. Use ${clamps} bar clamps, about every ${Math.round(long / clamps)} in., alternating above and below, and tighten until a thin, even bead squeezes out.`;
    } else if (force > 200) {
      out.clamp = `Clamp until a fine bead of glue squeezes out along the joint (about ${psi} psi); wipe it with a damp rag within 10 minutes.`;
    }
  }
  return out;
}

/**
 * Bending-moment capacity of a joint about a horizontal axis, using the
 * extent of the contact patch along `armAxis` as the lever arm, lb·in.
 *
 * Screws and dowels on the tension side pull against the opposite edge of
 * the patch bearing in compression.
 */
export function momentCapacity(j: RJoint, armAxis: number): number {
  if (!j.touching) return 0;
  if (j.fixedMoment) return j.fixedMoment;
  const c = j.contact;
  if (c.axis === armAxis) return 0;
  const e = c.extent[armAxis];
  if (e <= 0) return 0;
  const other = [0, 1, 2].find((i) => i !== c.axis && i !== armAxis)!;
  const along = e >= c.extent[other];
  const m = j.joint.method;
  let cap = 0;
  if (["pocket_screw", "wood_screw", "dowel", "lag_bolt", "slotted_screw"].includes(m)) {
    const n = j.n;
    const T = j.tension;
    if (n === 1 || !along) {
      cap = n * T * (e / 2);
    } else {
      const margin = Math.min(0.75, e / 4);
      const dMax = e - margin;
      for (let i = 0; i < n; i++) {
        const d = margin + (i * (e - 2 * margin)) / (n - 1);
        cap += (T * d * d) / dMax;
      }
    }
  } else if (m === "mortise_tenon") {
    const tenonW = Math.max(0.5, Math.max(c.extent[armAxis], c.extent[other]) - 1);
    const w = along ? tenonW : Math.max(0.25, j.a.part.thickness / 3);
    cap = 150 * 2 * (tenonW * j.embed) * (w / 3) + 400 * 0.25 * j.embed * (w * 0.66);
  } else if (m === "figure8" || m === "z_clip" || m === "brad_nail") {
    cap = j.n * j.tension * (e / 2) * 0.5;
  }
  if (j.joint.glue && j.glueGrain === "long" && m !== "mortise_tenon") {
    cap += 150 * j.glueArea * (e / 6);
  }
  if ((m === "dado" || m === "rabbet" || m === "half_lap") && j.joint.glue) {
    cap += 150 * c.area * (e / 6);
  }
  return cap;
}
