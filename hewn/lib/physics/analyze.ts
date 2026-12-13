import { MATTRESS, SPECIES_INFO, STOCK_INFO } from "../plan/catalog";
import { frac, plural } from "../plan/format";
import type { Design } from "../plan/schema";
import { buildContext, type Check, type Ctx, type Level } from "./context";
import { analyzeMovement } from "./movement";
import { analyzeRacking, analyzeTipping } from "./stability";
import { analyzeBeams, analyzeJointShear, analyzeLegs, analyzeSurfaces } from "./strength";

/**
 * The structural review every design must pass before it becomes a plan.
 *
 * `analyze` is pure and deterministic: the same design always produces the
 * same report. The AI designer calls it through a tool loop and has to fix
 * every `fail` before a plan is delivered; `warn` items are shown to the
 * builder as things to watch.
 */

export interface Analysis {
  accepted: boolean;
  /** 0–100. 100 = no warnings. */
  score: number;
  verdict: string;
  checks: Check[];
  counts: Record<Level, number>;
  metrics: {
    weight: number;
    width: number;
    depth: number;
    height: number;
    /** Design live load the piece was checked against, lb. */
    ratedLoad: number;
    maxSag: number;
    tipAngle: number | null;
    cgHeight: number | null;
    legSafety: number | null;
    rackX: number | null;
    rackY: number | null;
    lockedMovement: number;
    needsAnchor: boolean;
    joints: number;
    fasteners: number;
  };
}

const SCREW_METHODS = new Set(["pocket_screw", "wood_screw", "slotted_screw", "lag_bolt"]);

function validate(design: Design): Check[] {
  const out: Check[] = [];
  const fail = (id: string, title: string, detail: string, fix?: string, parts?: string[], joints?: string[]) =>
    out.push({ id, group: "geometry", level: "fail", title, detail, fix, parts, joints });

  if (!design.parts.length) {
    fail("no-parts", "The design has no parts", "A plan needs at least one part.");
    return out;
  }
  if (design.parts.length > 160) {
    fail("too-many-parts", "Too many parts", `${design.parts.length} parts is beyond what a home build booklet can cover. Simplify to under 160.`);
  }
  const seen = new Set<string>();
  for (const p of design.parts) {
    if (seen.has(p.id)) fail(`dup-${p.id}`, `Duplicate part id "${p.id}"`, "Every part needs a unique id.", "Rename one of them.", [p.id]);
    seen.add(p.id);
    const nums = [p.length, p.width, p.thickness, p.x, p.y, p.z];
    if (nums.some((n) => !Number.isFinite(n))) {
      fail(`nan-${p.id}`, `${p.name}: invalid number`, "A dimension or position is not a finite number.", undefined, [p.id]);
    } else if (p.length <= 0 || p.width <= 0 || p.thickness <= 0) {
      fail(`size-${p.id}`, `${p.name}: zero or negative size`, "Length, width and thickness must all be positive.", undefined, [p.id]);
    } else if (p.length > 144 || p.width > 96) {
      fail(`huge-${p.id}`, `${p.name}: larger than any stock`, `${frac(p.length)} × ${frac(p.width)} in. cannot be bought or moved.`, undefined, [p.id]);
    }
    if (p.lengthAxis === p.widthAxis) {
      fail(
        `axis-${p.id}`,
        `${p.name}: length and width point the same way`,
        `lengthAxis and widthAxis are both "${p.lengthAxis}".`,
        "Give the width a different axis; thickness takes the third.",
        [p.id],
      );
    }
  }
  const jseen = new Set<string>();
  const pairs = new Map<string, string>();
  for (const j of design.joints) {
    if (jseen.has(j.id)) fail(`dupj-${j.id}`, `Duplicate joint id "${j.id}"`, "Every joint needs a unique id.", "Rename one of them.", undefined, [j.id]);
    jseen.add(j.id);
    if (!seen.has(j.a) || !seen.has(j.b)) {
      fail(
        `ref-${j.id}`,
        `Joint "${j.id}" refers to a part that does not exist`,
        `It joins "${j.a}" to "${j.b}".`,
        "Use ids from the parts list.",
        undefined,
        [j.id],
      );
      continue;
    }
    if (j.a === j.b) {
      fail(`self-${j.id}`, `Joint "${j.id}" joins a part to itself`, `Both sides are "${j.a}".`, undefined, [j.a], [j.id]);
      continue;
    }
    const key = [j.a, j.b].sort().join("|");
    const prev = pairs.get(key);
    if (prev) {
      fail(
        `pair-${j.id}`,
        `"${j.a}" and "${j.b}" are joined twice`,
        `Joints "${prev}" and "${j.id}" connect the same two parts.`,
        "Keep one joint per pair of parts. Set glue: true on it to add glue.",
        [j.a, j.b],
        [prev, j.id],
      );
    }
    pairs.set(key, j.id);
  }
  return out;
}

function checkGeometry(ctx: Ctx) {
  const wall = ctx.design.category === "wall_shelf";
  const below = ctx.parts.filter((p) => p.min[2] < -0.06);
  if (below.length && !wall) {
    ctx.add({
      id: "below-floor",
      group: "geometry",
      level: "fail",
      title: "Parts extend below the floor",
      detail: `${below.map((p) => p.part.name).slice(0, 4).join(", ")} ${below.length > 1 ? "have" : "has"} a negative z. The floor is z = 0.`,
      parts: below.map((p) => p.id),
      fix: "Shift the whole design up so its lowest point sits at z = 0.",
    });
  }
  if (!ctx.ground.length) {
    ctx.add({
      id: "floating",
      group: "geometry",
      level: "fail",
      title: wall ? "Nothing reaches the wall" : "Nothing touches the floor",
      detail: wall
        ? "A wall shelf needs a cleat, bracket or back that sits flush against the wall (the maximum-y plane)."
        : `The lowest part starts ${frac(ctx.bbox.min[2])} in. above the floor.`,
      fix: wall ? "Put the mounting cleat or back flush with the back plane." : "Move the design down so the feet sit at z = 0.",
    });
  }

  // Two solid parts cannot occupy the same space.
  const hits: { a: string; b: string; depth: number; names: string }[] = [];
  for (const p of ctx.parts) {
    for (const n of ctx.neighbors.get(p.id) ?? []) {
      if (n.contact.kind !== "penetrate" || p.id > n.other.id) continue;
      const loose = p.part.species === "premade" || n.other.part.species === "premade" || p.part.shape !== "board" || n.other.part.shape !== "board";
      if (n.contact.depth <= (loose ? 0.4 : 0.045)) continue;
      hits.push({ a: p.id, b: n.other.id, depth: n.contact.depth, names: `${p.part.name} and ${n.other.part.name}` });
    }
  }
  if (hits.length) {
    hits.sort((x, y) => y.depth - x.depth);
    for (const h of hits.slice(0, 8)) {
      ctx.add({
        id: `collide-${h.a}-${h.b}`,
        group: "geometry",
        level: "fail",
        title: `${h.names} overlap`,
        detail: `They occupy the same space by ${frac(h.depth)} in. Parts are modelled butt to butt; the engine adds tenon and dado depth itself.`,
        parts: [h.a, h.b],
        fix: `Shorten or move one of them by ${frac(h.depth)} in. so their faces just meet.`,
      });
    }
    if (hits.length > 8) {
      ctx.add({
        id: "collide-more",
        group: "geometry",
        level: "fail",
        title: `${hits.length - 8} more overlapping pairs`,
        detail: "Recheck every part position against its neighbours.",
      });
    }
  } else {
    ctx.add({
      id: "no-collisions",
      group: "geometry",
      level: "pass",
      title: "Every part has its own space",
      detail: `${plural(ctx.parts.length, "part")} checked against each other: no two overlap.`,
    });
  }

  // Everything must be attached to something that reaches the floor.
  const adrift = ctx.parts.filter((p) => !ctx.depth.has(p.id));
  if (adrift.length && ctx.ground.length) {
    ctx.add({
      id: "disconnected",
      group: "geometry",
      level: "fail",
      title: `${plural(adrift.length, "part")} not connected to the rest`,
      detail: `${adrift
        .slice(0, 6)
        .map((p) => p.part.name)
        .join(", ")}${adrift.length > 6 ? "…" : ""} ${adrift.length > 1 ? "have" : "has"} no joint or resting contact leading back to the ${wall ? "wall" : "floor"}.`,
      parts: adrift.map((p) => p.id),
      fix: "Position each part so it touches its neighbour and declare the joint between them.",
    });
  } else if (ctx.ground.length) {
    ctx.add({
      id: "connected",
      group: "geometry",
      level: "pass",
      title: "One connected structure",
      detail: `Every part traces a path of joints down to the ${wall ? "wall" : "floor"}.`,
    });
  }

  const jointed = new Set<string>();
  for (const j of ctx.joints) {
    jointed.add(j.a.id);
    jointed.add(j.b.id);
  }
  const loose = ctx.parts.filter((p) => !jointed.has(p.id) && ctx.parts.length > 1);
  if (loose.length) {
    ctx.add({
      id: "unjointed",
      group: "joinery",
      level: "fail",
      title: `${plural(loose.length, "part")} with no joint`,
      detail: `${loose
        .slice(0, 6)
        .map((p) => p.part.name)
        .join(", ")} ${loose.length > 1 ? "are" : "is"} not attached to anything.`,
      parts: loose.map((p) => p.id),
      fix: "Declare a joint for each (use rests_on for parts that are only held by gravity).",
    });
  }

  const size = [0, 1, 2].map((k) => ctx.bbox.max[k] - ctx.bbox.min[k]);
  const o = ctx.design.overall;
  const off = Math.max(Math.abs(size[0] - o.width), Math.abs(size[1] - o.depth), Math.abs(size[2] - o.height));
  if (off > 1) {
    ctx.add({
      id: "overall",
      group: "geometry",
      level: "info",
      title: "Overall size taken from the parts",
      detail: `The parts measure ${frac(size[0])} × ${frac(size[1])} × ${frac(size[2])} in. (W × D × H); the stated overall size was ${frac(o.width)} × ${frac(o.depth)} × ${frac(o.height)} in. The booklet uses the measured size.`,
    });
  }
}

function checkJoinery(ctx: Ctx) {
  let endGrain = 0;
  let bad = 0;
  for (const j of ctx.joints) {
    const m = j.joint.method;
    const names = `${j.a.part.name} to ${j.b.part.name}`;
    if (!j.touching) {
      bad++;
      ctx.add({
        id: `gap-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: the parts do not touch`,
        detail: `Joint "${j.id}" (${m.replace(/_/g, " ")}) is declared, but there is a ${frac(Math.max(j.contact.gap, 1 / 16))} in. gap between the parts (or they only meet at an edge).`,
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Move or resize one part so a face of each lies flat against the other.",
      });
      continue;
    }
    const k = j.contact.axis;
    const tA = j.a.max[k] - j.a.min[k];
    const dB = j.b.max[k] - j.b.min[k];

    if ((m === "edge_glue" || m === "face_glue") && j.glueGrain === "end") {
      bad++;
      ctx.add({
        id: `endglue-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: glue alone on end grain`,
        detail: "End grain is a bundle of open straws: it drinks the glue and the joint snaps under a light knock.",
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Use pocket_screw, dowel or mortise_tenon for this joint.",
      });
    }
    if ((m === "edge_glue" || m === "face_glue") && !j.joint.glue) {
      bad++;
      ctx.add({
        id: `noglue-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: glue joint without glue`,
        detail: `Joint "${j.id}" is a ${m.replace(/_/g, " ")} joint with glue set to false.`,
        joints: [j.id],
        fix: "Set glue: true.",
      });
    }
    if (m === "pocket_screw" && j.a.part.thickness < 0.5) {
      bad++;
      ctx.add({
        id: `thinpocket-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: too thin for pocket holes`,
        detail: `${j.a.part.name} is ${frac(j.a.part.thickness)} in. thick. Pocket holes need at least 1/2 in. stock.`,
        parts: [j.a.id],
        joints: [j.id],
        fix: "Use brad_nail with glue, or a dado, for thin panels.",
      });
    }
    if (SCREW_METHODS.has(m) && dB < 0.45) {
      bad++;
      ctx.add({
        id: `thinbite-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: nothing for the screw to bite`,
        detail: `The screw would enter the ${frac(dB)} in. face of ${j.b.part.name} and come out the other side.`,
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Swap a and b so the fastener passes through the thin part into the thick one, or use brad_nail.",
      });
    } else if ((m === "wood_screw" || m === "slotted_screw") && tA <= 2.3 && j.screwLen - tA < 0.36) {
      ctx.add({
        id: `shallow-${j.id}`,
        group: "joinery",
        level: "warn",
        title: `${names}: shallow screw bite`,
        detail: `Only ${frac(Math.max(0, j.screwLen - tA))} in. of thread reaches ${j.b.part.name}. Aim for at least 1/2 in.`,
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Drive the screw from the thinner part into the thicker one, or thicken the receiving part.",
      });
    }
    if (SCREW_METHODS.has(m) && j.b.part.species === "mdf" && j.b.ti !== k) {
      ctx.add({
        id: `mdfedge-${j.id}`,
        group: "joinery",
        level: "warn",
        title: `${names}: screw into an MDF edge`,
        detail: "MDF splits along its layers when a screw is driven into its edge, and the threads strip easily.",
        parts: [j.b.id],
        joints: [j.id],
        fix: "Use plywood for this part, or join it with a glued dado.",
      });
    }
    if (m === "rests_on" && k !== 2) {
      bad++;
      ctx.add({
        id: `rests-${j.id}`,
        group: "joinery",
        level: "fail",
        title: `${names}: cannot rest sideways`,
        detail: "rests_on only works when one part sits on top of the other. These two meet on a vertical face, so gravity would drop the part.",
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Fasten it (pocket_screw, dowel, shelf_pin) or add a cleat underneath.",
      });
    }
    if (!j.loose && j.contact.area < 0.3 && !j.a.rotated && !j.b.rotated) {
      ctx.add({
        id: `sliver-${j.id}`,
        group: "joinery",
        level: "warn",
        title: `${names}: barely touching`,
        detail: `The parts share only ${j.contact.area.toFixed(2)} in² of contact, too little to fasten reliably.`,
        parts: [j.a.id, j.b.id],
        joints: [j.id],
        fix: "Reposition so the parts overlap by at least the thickness of the thinner one.",
      });
    }
    if (j.endGrainScrew) endGrain++;
  }

  if (endGrain) {
    ctx.add({
      id: "end-grain-screws",
      group: "joinery",
      level: "info",
      title: `${plural(endGrain, "joint")} screwed into end grain`,
      detail:
        "Threads hold about 40% less in end grain, so those joints were rated at reduced strength in every check here. The plan adds glue or extra screws where it matters.",
    });
  }
  if (!bad && ctx.joints.length) {
    const fasteners = ctx.joints.reduce((s, j) => s + j.hardware.reduce((a, h) => a + h.count, 0), 0);
    ctx.add({
      id: "joinery-ok",
      group: "joinery",
      level: "pass",
      title: "Every joint has real contact and a fastener that fits",
      detail: `${plural(ctx.joints.length, "joint")} checked. Screw lengths were chosen from the actual thickness at each joint so nothing pokes through (${fasteners} fasteners in total).`,
    });
  }
}

function checkBuildability(ctx: Ctx) {
  let problems = 0;
  let rips = 0;
  let glueUps = 0;
  for (const p of ctx.parts) {
    const part = p.part;
    const s = STOCK_INFO[part.stock];
    const fail = (id: string, title: string, detail: string, fix: string) => {
      problems++;
      ctx.add({ id: `${id}-${p.id}`, group: "buildability", level: "fail", title: `${part.name}: ${title}`, detail, parts: [p.id], fix });
    };
    if (s.cls === "premade" || part.species === "premade") {
      if (part.stock !== "premade" || part.species !== "premade") {
        fail("premade", "mixed premade settings", "Purchased parts need both stock and species set to 'premade'.", "Set both to 'premade' and fill in the premade product.");
      } else if (!part.premade) {
        fail("premade", "no product given", "A purchased part needs a product description and search phrase.", "Fill in the premade object.");
      }
      continue;
    }
    if (!s.species.includes(part.species)) {
      fail(
        "species",
        `${s.label} is not sold in ${SPECIES_INFO[part.species].label.toLowerCase()}`,
        `Home centres stock ${s.label} in ${s.species.map((x) => SPECIES_INFO[x].label.toLowerCase()).join(", ")}.`,
        `Change the species to one of those, or pick a stock that comes in ${SPECIES_INFO[part.species].label.toLowerCase()}.`,
      );
    }
    if (Math.abs(part.thickness - s.t) > 0.03) {
      fail(
        "thickness",
        `${s.label} is ${frac(s.t)} in. thick`,
        `The part is drawn ${frac(part.thickness)} in. thick. Thickness cannot be changed without a planer.`,
        `Set thickness to ${s.t}, or laminate two parts with a face_glue joint.`,
      );
    }
    const maxLen = Math.max(...s.lengths);
    if (s.cls === "board") {
      if (part.length > maxLen + 0.01) {
        fail("length", "longer than the stock is sold", `${frac(part.length)} in. is longer than the ${frac(maxLen)} in. maximum for ${s.label}.`, "Shorten the part or change stock.");
      }
      if (part.width > s.w + 0.03) glueUps++;
      else if (part.width < s.w - 0.03) rips++;
    } else if (s.cls === "panel") {
      if (part.width > s.w + 0.01 || part.length > maxLen + 0.01) {
        fail("panel", "bigger than a project panel", `Edge-glued panels come up to ${s.w} × ${maxLen} in. This part is ${frac(part.length)} × ${frac(part.width)} in.`, "Use sheet_3_4 plywood, or a glue-up of 1x boards.");
      }
    } else if (s.cls === "sheet") {
      const a = Math.min(part.length, part.width);
      const b = Math.max(part.length, part.width);
      if (a > 48.01 || b > 96.01) {
        fail("sheet", "bigger than a 4 × 8 sheet", `${frac(part.length)} × ${frac(part.width)} in. does not fit a 48 × 96 in. sheet.`, "Split it into two parts with a seam over a support.");
      }
    } else if (s.cls === "dowel") {
      if (part.shape !== "cylinder" || Math.abs(part.width - s.t) > 0.03) {
        fail("dowel", "dowel stock must be a cylinder", `A ${s.label} is ${frac(s.t)} in. in diameter.`, `Set shape to 'cylinder' and width and thickness to ${s.t}.`);
      }
      if (part.length > maxLen + 0.01) {
        fail("length", "longer than the stock is sold", `${frac(part.length)} in. is longer than the ${frac(maxLen)} in. dowel.`, "Shorten the part.");
      }
    }
    if (part.shape === "tapered" && (!part.taperTo || part.taperTo <= 0.4 || part.taperTo > Math.min(part.width, part.thickness) + 0.01)) {
      fail("taper", "invalid taper", "taperTo must be between 1/2 in. and the leg's full size.", "Set taperTo, e.g. 1 for a leg that slims to 1 in. at the floor.");
    }
    if (part.shape === "disc" && Math.abs(part.length - part.width) > 0.05) {
      fail("disc", "a disc needs equal length and width", "Both are the diameter.", "Set length and width to the diameter.");
    }
    if (part.length < 1.5 && s.cls === "board") {
      ctx.add({
        id: `tiny-${p.id}`,
        group: "buildability",
        level: "warn",
        title: `${part.name}: very short piece`,
        detail: `A ${frac(part.length)} in. offcut is unsafe to cut on a miter saw and splits when screwed.`,
        parts: [p.id],
        fix: "Make it at least 2 in. long, or cut it from the end of a longer board last.",
      });
    }
  }
  ctx.metrics.rips = rips;
  ctx.metrics.glueUps = glueUps;
  if (!problems) {
    const notes: string[] = [];
    if (glueUps) notes.push(`${plural(glueUps, "wide panel")} glued up from narrower boards`);
    if (rips) notes.push(`${plural(rips, "part")} ripped to width`);
    ctx.add({
      id: "stock-ok",
      group: "buildability",
      level: "pass",
      title: "Every part comes from stock you can buy",
      detail: `All thicknesses, widths and lengths match lumber and sheet sizes carried by home centres${notes.length ? ` (${notes.join("; ")})` : ""}.`,
    });
  }
}

function checkSteps(ctx: Ctx) {
  const d = ctx.design;
  const fail = (id: string, title: string, detail: string, fix: string, parts?: string[], joints?: string[]) =>
    ctx.add({ id, group: "buildability", level: "fail", title, detail, fix, parts, joints });
  if (!d.steps.length) {
    fail("steps-none", "No assembly steps", "The design has no steps.", "Add assembly steps that cover every part and joint.");
    return;
  }
  const partStep = new Map<string, number>();
  const jointStep = new Map<string, number>();
  const dupP: string[] = [];
  const dupJ: string[] = [];
  const unknown: string[] = [];
  const jointIds = new Set(d.joints.map((j) => j.id));
  d.steps.forEach((s, i) => {
    for (const id of s.parts) {
      if (!ctx.byId.has(id)) unknown.push(id);
      else if (partStep.has(id)) dupP.push(id);
      else partStep.set(id, i);
    }
    for (const id of s.joints) {
      if (!jointIds.has(id)) unknown.push(id);
      else if (jointStep.has(id)) dupJ.push(id);
      else jointStep.set(id, i);
    }
  });
  const missingP = d.parts.filter((p) => !partStep.has(p.id)).map((p) => p.id);
  const missingJ = d.joints.filter((j) => !jointStep.has(j.id)).map((j) => j.id);
  let bad = false;
  if (unknown.length) {
    bad = true;
    fail("steps-unknown", "Steps mention ids that do not exist", unknown.slice(0, 10).join(", "), "Use exact part and joint ids.");
  }
  if (missingP.length) {
    bad = true;
    fail("steps-missing-parts", `${plural(missingP.length, "part")} never assembled`, `Not in any step: ${missingP.slice(0, 12).join(", ")}.`, "Add each to the step where it first joins the assembly.", missingP);
  }
  if (missingJ.length) {
    bad = true;
    fail("steps-missing-joints", `${plural(missingJ.length, "joint")} never made`, `Not in any step: ${missingJ.slice(0, 12).join(", ")}.`, "Add each to the step where it is fastened.", undefined, missingJ);
  }
  if (dupP.length || dupJ.length) {
    bad = true;
    fail("steps-dup", "Parts or joints listed in more than one step", [...dupP, ...dupJ].slice(0, 12).join(", "), "List each part and each joint in exactly one step.");
  }
  const early: string[] = [];
  for (const j of d.joints) {
    const js = jointStep.get(j.id);
    const pa = partStep.get(j.a);
    const pb = partStep.get(j.b);
    if (js === undefined || pa === undefined || pb === undefined) continue;
    if (js < Math.max(pa, pb)) early.push(j.id);
  }
  if (early.length) {
    bad = true;
    fail(
      "steps-order",
      `${plural(early.length, "joint")} made before both parts are on the bench`,
      `${early.slice(0, 10).join(", ")}: a joint must be in the same step as, or a later step than, both of its parts.`,
      "Move the joint to the step that introduces the later of its two parts.",
      undefined,
      early,
    );
  }
  if (!bad) {
    ctx.add({
      id: "steps-ok",
      group: "buildability",
      level: "pass",
      title: "The build order works",
      detail: `${plural(d.steps.length, "assembly step")} cover every part and every joint, and no joint is made before both of its parts are in place.`,
    });
  }
}

const HEIGHTS: Record<string, { lo: number; hi: number; what: string; alt?: [number, number] }> = {
  dining_table: { lo: 28, hi: 31, what: "Dining tables" },
  desk: { lo: 27.5, hi: 31, what: "Desks", alt: [36, 46] },
  console_table: { lo: 28, hi: 37, what: "Console tables" },
  coffee_table: { lo: 13, hi: 20, what: "Coffee tables" },
  side_table: { lo: 17, hi: 28, what: "Side tables" },
  nightstand: { lo: 19, hi: 30, what: "Nightstands" },
  bench: { lo: 16, hi: 20, what: "Bench seats" },
  chair: { lo: 16, hi: 19, what: "Chair seats" },
  stool: { lo: 16, hi: 32, what: "Stools" },
};

function checkComfort(ctx: Ctx) {
  const cat = ctx.design.category;
  const tops = ctx.parts.filter((p) => (p.part.role === "top" || p.part.role === "seat") && p.ti === 2);
  const range = HEIGHTS[cat];
  if (range && tops.length) {
    const seatish = cat === "bench" || cat === "chair" || cat === "stool";
    const pick = seatish ? tops.filter((p) => p.part.role === "seat") : tops;
    const h = Math.max(...(pick.length ? pick : tops).map((p) => p.max[2]));
    const ok = (h >= range.lo && h <= range.hi) || (range.alt && h >= range.alt[0] && h <= range.alt[1]);
    ctx.metrics.useHeight = h;
    ctx.add({
      id: "height",
      group: "comfort",
      level: ok ? "pass" : "warn",
      title: ok ? `Comfortable height: ${frac(h)} in.` : `Unusual height: ${frac(h)} in.`,
      detail: `${range.what} are usually ${range.lo}–${range.hi} in. high${range.alt ? ` (or ${range.alt[0]}–${range.alt[1]} in. for standing)` : ""}.`,
      value: `${frac(h)} in.`,
      fix: ok ? undefined : `Adjust the leg length to bring the ${seatish ? "seat" : "top"} to ${range.lo}–${range.hi} in.`,
    });
  }
  if ((cat === "dining_table" || cat === "desk") && tops.length) {
    const top = tops.reduce((a, b) => (b.max[2] > a.max[2] ? b : a));
    const aprons = ctx.parts.filter(
      (p) => (p.part.role === "apron" || p.part.role === "rail") && Math.abs(p.max[2] - top.min[2]) < 1.6 && p.max[top.li] - p.min[top.li] > 12,
    );
    if (aprons.length && top.max[2] <= 32) {
      const knee = Math.min(...aprons.map((p) => p.min[2]));
      ctx.add({
        id: "knee",
        group: "comfort",
        level: knee >= 23.5 ? "pass" : "warn",
        title: knee >= 23.5 ? "Room for knees under the apron" : "Tight on knee room",
        detail: `There is ${frac(knee)} in. from the floor to the underside of the apron. Seated adults need about 24 in.`,
        value: `${frac(knee)} in.`,
        fix: knee >= 23.5 ? undefined : "Use a narrower apron or raise the top slightly.",
      });
    }
  }
  if (cat === "bed") {
    const m = ctx.design.mattress ? MATTRESS[ctx.design.mattress] : null;
    const slats = ctx.parts.filter((p) => p.part.role === "slat");
    if (!m) {
      ctx.add({
        id: "mattress",
        group: "comfort",
        level: "fail",
        title: "No mattress size given",
        detail: "A bed plan needs a mattress size so the frame and slats can be checked against it.",
        fix: "Set mattress to twin, full, queen or king.",
      });
    } else if (slats.length) {
      const w = Math.max(...slats.map((s) => s.max[0])) - Math.min(...slats.map((s) => s.min[0]));
      const l = Math.max(...slats.map((s) => s.max[1])) - Math.min(...slats.map((s) => s.min[1]));
      const fits = w >= m.w - 2.5 && w <= m.w + 3 && l >= m.l - 6 && l <= m.l + 3;
      const sorted = [...slats].sort((a, b) => a.min[1] - b.min[1]);
      let gap = 0;
      for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, sorted[i].min[1] - sorted[i - 1].max[1]);
      const sideways = [...slats].sort((a, b) => a.min[0] - b.min[0]);
      let gapX = 0;
      for (let i = 1; i < sideways.length; i++) gapX = Math.max(gapX, sideways[i].min[0] - sideways[i - 1].max[0]);
      const maxGap = Math.max(gap, gapX);
      ctx.add({
        id: "mattress",
        group: "comfort",
        level: fits ? "pass" : "warn",
        title: fits ? `Fits a ${ctx.design.mattress} mattress` : `Slat platform does not match a ${ctx.design.mattress} mattress`,
        detail: `A ${ctx.design.mattress} mattress is ${m.w} × ${m.l} in. The slat platform is ${frac(w)} × ${frac(l)} in.`,
        fix: fits ? undefined : `Size the platform to about ${m.w} × ${m.l} in.`,
      });
      if (maxGap > 3.05) {
        ctx.add({
          id: "slat-gap",
          group: "comfort",
          level: "warn",
          title: "Slats are spaced too far apart",
          detail: `The widest gap is ${frac(maxGap)} in. Foam mattresses sag into gaps wider than 3 in., and most warranties require it.`,
          fix: "Add slats until every gap is 3 in. or less.",
        });
      }
    }
  }
}

const safely = (ctx: Ctx, name: string, fn: (c: Ctx) => void) => {
  try {
    fn(ctx);
  } catch (err) {
    ctx.add({
      id: `engine-${name}`,
      group: "geometry",
      level: "warn",
      title: `The ${name} check could not be completed`,
      detail: `The geometry confused the ${name} analysis (${err instanceof Error ? err.message : "unknown error"}). Simplify unusual parts.`,
    });
  }
};

const ORDER: Record<Level, number> = { fail: 0, warn: 1, info: 2, pass: 3 };

export function analyze(design: Design): Analysis {
  return analyzeDesign(design).analysis;
}

/** As `analyze`, but also returns the resolved geometry for the plan builder. */
export function analyzeDesign(design: Design): { analysis: Analysis; ctx: Ctx | null } {
  const pre = validate(design);
  if (pre.length) return { analysis: finish(pre, null), ctx: null };

  const ctx = buildContext(design);
  safely(ctx, "geometry", checkGeometry);
  safely(ctx, "joinery", checkJoinery);
  safely(ctx, "stock", checkBuildability);
  safely(ctx, "build order", checkSteps);
  const sound = !ctx.checks.some((c) => c.level === "fail" && (c.id === "floating" || c.id === "disconnected" || c.id.startsWith("collide")));
  if (sound) {
    safely(ctx, "surface", analyzeSurfaces);
    safely(ctx, "rail", analyzeBeams);
    safely(ctx, "joint load", analyzeJointShear);
    safely(ctx, "leg", analyzeLegs);
    if (design.category !== "wall_shelf") safely(ctx, "racking", analyzeRacking);
    safely(ctx, "tipping", analyzeTipping);
    safely(ctx, "wood movement", analyzeMovement);
    safely(ctx, "comfort", checkComfort);
    if (design.category === "wall_shelf") {
      ctx.add({
        id: "wall-mount",
        group: "stability",
        level: "info",
        title: "Fasten into wall studs",
        detail: "The mounting hardware in this plan assumes screws driven into studs (16 in. apart in most walls). Drywall alone will not hold a loaded shelf; use rated anchors if a stud is not available.",
      });
    }
  } else {
    ctx.add({
      id: "physics-skipped",
      group: "strength",
      level: "info",
      title: "Strength checks wait on the geometry",
      detail: "Loads cannot be traced until every part is positioned without overlaps and connected down to the floor.",
    });
  }
  return { analysis: finish(ctx.checks, ctx), ctx };
}

function finish(checks: Check[], ctx: Ctx | null): Analysis {
  const sorted = checks
    .map((c, i) => ({ c, i }))
    .sort((a, b) => ORDER[a.c.level] - ORDER[b.c.level] || a.i - b.i)
    .map((x) => x.c);
  const counts: Record<Level, number> = { pass: 0, info: 0, warn: 0, fail: 0 };
  for (const c of sorted) counts[c.level]++;
  const feasible = ctx ? ctx.design.feasible : false;
  const accepted = counts.fail === 0 && !!ctx && feasible;
  const score = Math.max(0, Math.min(100, 100 - counts.fail * 25 - counts.warn * 6));
  const verdict = !accepted
    ? "Needs changes before it can be built"
    : counts.warn === 0
      ? "Structurally sound"
      : counts.warn <= 2
        ? "Sound, with notes"
        : "Buildable, with several things to watch";
  const m = ctx?.metrics ?? {};
  const num = (k: string) => (typeof m[k] === "number" && Number.isFinite(m[k]) ? m[k] : null);
  return {
    accepted,
    score,
    verdict,
    checks: sorted,
    counts,
    metrics: {
      weight: ctx ? Math.round(ctx.weight * 10) / 10 : 0,
      width: ctx ? ctx.bbox.max[0] - ctx.bbox.min[0] : 0,
      depth: ctx ? ctx.bbox.max[1] - ctx.bbox.min[1] : 0,
      height: ctx ? ctx.bbox.max[2] - ctx.bbox.min[2] : 0,
      ratedLoad: Math.round(num("liveLoad") ?? 0),
      maxSag: num("maxSag") ?? 0,
      tipAngle: num("tipAngle"),
      cgHeight: num("cgHeight"),
      legSafety: num("legSafety"),
      rackX: num("rack0"),
      rackY: num("rack1"),
      lockedMovement: num("lockedMovement") ?? 0,
      needsAnchor: (m.needsAnchor ?? 0) > 0,
      joints: ctx ? ctx.joints.length : 0,
      fasteners: ctx ? ctx.joints.reduce((s, j) => s + j.hardware.reduce((a, h) => a + h.count, 0), 0) : 0,
    },
  };
}

/** Compact report handed back to the AI designer after each attempt. */
export function feedbackFor(a: Analysis): string {
  const lines: string[] = [];
  const fails = a.checks.filter((c) => c.level === "fail");
  const warns = a.checks.filter((c) => c.level === "warn");
  if (a.accepted) {
    lines.push(`ACCEPTED. Score ${a.score}/100. ${a.verdict}.`);
  } else {
    lines.push(`REJECTED: ${plural(fails.length, "failure")} must be fixed. Resubmit the complete corrected design.`);
  }
  const line = (c: Check) => {
    const refs = [...(c.parts ?? []).slice(0, 6), ...(c.joints ?? []).slice(0, 6)];
    return `- [${c.level.toUpperCase()}] ${c.title}. ${c.detail}${refs.length ? ` (ids: ${refs.join(", ")})` : ""}${c.fix ? ` FIX: ${c.fix}` : ""}`;
  };
  for (const c of fails.slice(0, 24)) lines.push(line(c));
  if (fails.length > 24) lines.push(`- …and ${fails.length - 24} more failures of the same kinds.`);
  if (warns.length) {
    lines.push(a.accepted ? "Warnings (fix them if a small change does it):" : "Warnings (fix these too where a small change does it):");
    for (const c of warns.slice(0, 12)) lines.push(line(c));
  }
  lines.push(
    `Measured: ${frac(a.metrics.width)} W × ${frac(a.metrics.depth)} D × ${frac(a.metrics.height)} H in., ${a.metrics.weight} lb, ${a.metrics.joints} joints.`,
  );
  return lines.join("\n");
}
