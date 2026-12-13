import { z } from "zod";

/**
 * The Design schema is the contract between the AI designer and the engine.
 *
 * It is sent to the model as a strict function-tool schema, so every field is
 * required (optional values are nullable) and the `.describe()` strings are the
 * model's documentation. The deterministic engine (lib/physics, lib/plan/build)
 * turns a Design into the finished booklet: cut list, shopping list, hardware,
 * step diagrams and the structural report.
 *
 * World coordinates, in inches:
 *   x = left → right (width)   y = front → back (depth)   z = floor → up (height)
 * The floor is z = 0. The front of the piece faces −y.
 */

export const AXES = ["x", "y", "z"] as const;
export type Axis = (typeof AXES)[number];

export const CATEGORIES = [
  "dining_table",
  "desk",
  "console_table",
  "coffee_table",
  "side_table",
  "nightstand",
  "bench",
  "stool",
  "chair",
  "bookshelf",
  "media_console",
  "cabinet",
  "dresser",
  "bed",
  "wall_shelf",
  "planter",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const SPECIES = [
  "pine",
  "whitewood",
  "poplar",
  "red_oak",
  "maple",
  "cedar",
  "birch_ply",
  "oak_ply",
  "sanded_ply",
  "mdf",
  "hardboard",
  "premade",
] as const;
export type Species = (typeof SPECIES)[number];

export const STOCKS = [
  "1x2",
  "1x3",
  "1x4",
  "1x6",
  "1x8",
  "1x10",
  "1x12",
  "2x2",
  "2x3",
  "2x4",
  "2x6",
  "2x8",
  "2x10",
  "2x12",
  "4x4",
  "panel_3_4",
  "sheet_3_4",
  "sheet_1_2",
  "sheet_1_4",
  "sheet_1_8",
  "dowel_3_4",
  "dowel_1",
  "dowel_1_1_4",
  "premade",
] as const;
export type Stock = (typeof STOCKS)[number];

export const ROLES = [
  "top",
  "seat",
  "shelf",
  "bottom",
  "leg",
  "apron",
  "stretcher",
  "rail",
  "beam",
  "slat",
  "side",
  "divider",
  "back",
  "cleat",
  "brace",
  "face_frame",
  "trim",
  "drawer_front",
  "drawer_side",
  "drawer_back",
  "drawer_bottom",
  "door",
  "headboard",
  "other",
] as const;
export type Role = (typeof ROLES)[number];

export const SHAPES = ["board", "disc", "cylinder", "tapered"] as const;
export type Shape = (typeof SHAPES)[number];

export const JOINT_METHODS = [
  "pocket_screw",
  "wood_screw",
  "dowel",
  "mortise_tenon",
  "dado",
  "rabbet",
  "half_lap",
  "edge_glue",
  "face_glue",
  "brad_nail",
  "figure8",
  "z_clip",
  "slotted_screw",
  "corner_bracket",
  "lag_bolt",
  "bed_rail_bracket",
  "mounting_plate",
  "shelf_pin",
  "rests_on",
  "hinge",
  "drawer_slide",
] as const;
export type JointMethod = (typeof JOINT_METHODS)[number];

export const TOOLS = [
  "tape_measure",
  "speed_square",
  "circular_saw",
  "miter_saw",
  "table_saw",
  "jigsaw",
  "drill_driver",
  "pocket_hole_jig",
  "doweling_jig",
  "clamps",
  "orbital_sander",
  "router",
  "brad_nailer",
  "chisels",
  "hand_saw",
  "level",
] as const;
export type Tool = (typeof TOOLS)[number];

export const SKILLS = ["beginner", "intermediate", "advanced"] as const;
export type Skill = (typeof SKILLS)[number];

export const PartSchema = z.object({
  id: z
    .string()
    .describe("Unique kebab-case id, e.g. 'leg-front-left'. Referenced by joints and steps."),
  name: z.string().describe("Human name shown in the booklet, e.g. 'Front apron'."),
  role: z.enum(ROLES).describe("Structural role. Drives which load cases the physics engine applies."),
  species: z
    .enum(SPECIES)
    .describe(
      "Material. Solid lumber: pine, whitewood (SPF/fir framing lumber), poplar, red_oak, maple, cedar. Sheet goods: birch_ply, oak_ply, sanded_ply, mdf, hardboard. Use 'premade' only for purchased components.",
    ),
  stock: z
    .enum(STOCKS)
    .describe(
      "What this part is cut from. Dimensional boards (1x4 is actually 0.75 x 3.5), panel_3_4 (edge-glued project panel, 0.75 thick, up to 24 wide x 72 long), sheet_* (4x8 sheet of that thickness), dowel_* (round rod), or 'premade' (bought, not cut).",
    ),
  length: z.number().describe("Actual length in inches, measured along the grain."),
  width: z
    .number()
    .describe(
      "Actual width in inches. May exceed the board width: the engine then treats the part as an edge-glued panel of several boards.",
    ),
  thickness: z.number().describe("Actual thickness in inches (0.75 for 1x stock, 1.5 for 2x stock, 3.5 for 4x4)."),
  lengthAxis: z.enum(AXES).describe("World axis the part's length (grain) runs along."),
  widthAxis: z.enum(AXES).describe("World axis the part's width runs along. Thickness takes the remaining axis."),
  x: z.number().describe("Minimum-x corner of the part in world inches."),
  y: z.number().describe("Minimum-y corner of the part in world inches."),
  z: z.number().describe("Minimum-z corner of the part in world inches (0 = floor)."),
  shape: z
    .enum(SHAPES)
    .describe(
      "'board' (rectangular, default), 'disc' (round top: length = width = diameter), 'cylinder' (round rod along length: width = thickness = diameter), 'tapered' (square leg tapering toward its low end).",
    ),
  taperTo: z
    .number()
    .nullable()
    .describe("For 'tapered' parts: the square size in inches at the narrow (floor) end. Otherwise null."),
  rotate: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number(),
    })
    .nullable()
    .describe(
      "Optional rotation in degrees about the part's center (applied x, then y, then z) for splayed legs or diagonal braces. Null for the normal axis-aligned case. Use sparingly.",
    ),
  premade: z
    .object({
      product: z.string().describe("What to buy, e.g. '28 in. steel hairpin leg'."),
      searchQuery: z.string().describe("Search phrase for a home-improvement store."),
      estPrice: z.number().describe("Estimated price each in USD."),
    })
    .nullable()
    .describe("Only for stock 'premade'. Otherwise null."),
  note: z
    .string()
    .nullable()
    .describe("Optional machining note, e.g. 'round over top edges 1/8 in.' or '10 degree miter both ends'."),
});
export type Part = z.infer<typeof PartSchema>;

export const JointSchema = z.object({
  id: z.string().describe("Unique kebab-case id, e.g. 'j-apron-front-leg-fl'."),
  a: z
    .string()
    .describe(
      "Part id of the piece being attached: the fastener or tenon passes through / belongs to this part (the rail, shelf or apron).",
    ),
  b: z.string().describe("Part id of the receiving piece (the leg, side or top)."),
  method: z
    .enum(JOINT_METHODS)
    .describe(
      "How the two parts are joined. The two parts must physically touch. The engine picks exact screw lengths, counts and pilot sizes from the geometry.",
    ),
  glue: z.boolean().describe("Whether wood glue is applied in this joint."),
  note: z.string().nullable(),
});
export type Joint = z.infer<typeof JointSchema>;

export const StepSchema = z.object({
  title: z.string().describe("Short imperative title, e.g. 'Build the two side frames'."),
  parts: z.array(z.string()).describe("Ids of parts that first enter the assembly in this step."),
  joints: z.array(z.string()).describe("Ids of joints made in this step."),
  instructions: z
    .array(z.string())
    .describe("2–6 concrete, ordered instructions. Refer to parts by name. Include measurements and orientation."),
  tip: z.string().nullable().describe("One practical pro tip, or null."),
  caution: z.string().nullable().describe("One safety or accuracy caution, or null."),
});
export type Step = z.infer<typeof StepSchema>;

export const DesignSchema = z.object({
  feasible: z
    .boolean()
    .describe(
      "False only if the photo does not show furniture that can be reasonably rebuilt from lumber and sheet goods. When false, fill the remaining fields minimally.",
    ),
  infeasibleReason: z.string().nullable(),
  title: z.string().describe("Descriptive plan title, e.g. 'Slatted Oak Console Table'. Never use a brand or product name."),
  tagline: z.string().describe("One sentence on what makes the piece distinctive."),
  category: z.enum(CATEGORIES),
  style: z.string().describe("Design style in 2–4 words, e.g. 'warm mid-century modern'."),
  skill: z.enum(SKILLS),
  description: z.string().describe("2–3 sentences describing the build and how it captures the look of the photo."),
  overall: z.object({
    width: z.number(),
    depth: z.number(),
    height: z.number(),
  }),
  mattress: z
    .enum(["twin", "full", "queen", "king"])
    .nullable()
    .describe("Beds only: mattress size. Otherwise null."),
  lookalike: z.object({
    signature: z
      .array(
        z.object({
          feature: z.string().describe("A visual signature of the original, e.g. 'slim tapered legs set at the corners'."),
          howWeMatchIt: z.string().describe("How this plan reproduces it with store-bought lumber."),
        }),
      )
      .describe("3–6 features that make the build read as the original."),
    differences: z.array(z.string()).describe("Honest differences from the original (materials, joinery, details)."),
  }),
  parts: z.array(PartSchema),
  joints: z.array(JointSchema),
  extras: z
    .array(
      z.object({
        name: z.string(),
        qty: z.number(),
        purpose: z.string(),
        searchQuery: z.string(),
        estPrice: z.number().describe("Estimated price each in USD."),
      }),
    )
    .describe("Hardware the engine cannot infer from joints: pulls, felt pads, levelers, edge banding, anti-tip kit."),
  tools: z.array(z.enum(TOOLS)),
  steps: z
    .array(StepSchema)
    .describe(
      "Assembly steps only, in build order. Do not include cutting, drilling or finishing steps: the engine generates those. Every part must appear in exactly one step and every joint in exactly one step.",
    ),
  finish: z.object({
    summary: z.string().describe("The finish look to match, e.g. 'warm honey-toned oil with a matte sheen'."),
    colorHex: z.string().describe("Approximate finished wood colour as #RRGGBB."),
    products: z.array(
      z.object({
        name: z.string().describe("Generic product type and colour, e.g. 'Oil-based stain, Early American'."),
        purpose: z.string(),
        searchQuery: z.string(),
        estPrice: z.number(),
      }),
    ),
    steps: z.array(z.string()).describe("Ordered finishing steps: sanding grits, conditioner, stain, topcoat, cure times."),
  }),
  estimatedHours: z.number().describe("Realistic hands-on build time in hours, excluding finish drying."),
  cautions: z.array(z.string()).describe("Project-specific safety notes."),
});
export type Design = z.infer<typeof DesignSchema>;

export const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
export const INDEX_AXIS: Axis[] = ["x", "y", "z"];

export function thicknessAxis(p: Pick<Part, "lengthAxis" | "widthAxis">): Axis {
  return AXES.find((a) => a !== p.lengthAxis && a !== p.widthAxis) ?? "z";
}
