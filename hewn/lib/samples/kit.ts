import { STOCK_INFO } from "../plan/catalog";
import {
  AXIS_INDEX,
  type Axis,
  type Design,
  type Joint,
  type JointMethod,
  type Part,
  type Role,
  type Shape,
  type Species,
  type Step,
  type Stock,
} from "../plan/schema";

/**
 * A small builder for writing furniture designs by hand. It is used for the
 * gallery plans and as the reference the engine is tested against. The AI
 * designer produces the same Design shape directly.
 */

interface BoardOpts {
  len: number;
  along: Axis;
  wide: Axis;
  at: [number, number, number];
  /** Defaults to the stock's actual width. */
  width?: number;
  shape?: Shape;
  taperTo?: number;
  rotate?: { x: number; y: number; z: number };
  note?: string;
}

type Meta = Omit<Design, "parts" | "joints" | "steps" | "overall" | "feasible" | "infeasibleReason">;

export class Kit {
  parts: Part[] = [];
  joints: Joint[] = [];
  private stepDefs: { title: string; parts: string[]; instructions: string[]; tip: string | null; caution: string | null }[] = [];

  part(id: string, name: string, role: Role, species: Species, stock: Stock, o: BoardOpts): string {
    const s = STOCK_INFO[stock];
    this.parts.push({
      id,
      name,
      role,
      species,
      stock,
      length: o.len,
      width: o.width ?? s.w,
      thickness: s.t,
      lengthAxis: o.along,
      widthAxis: o.wide,
      x: o.at[0],
      y: o.at[1],
      z: o.at[2],
      shape: o.shape ?? "board",
      taperTo: o.taperTo ?? null,
      rotate: o.rotate ?? null,
      premade: null,
      note: o.note ?? null,
    });
    return id;
  }

  /** `a` is the part the fastener passes through; `b` receives it. */
  join(a: string, b: string, method: JointMethod, glue = false, note: string | null = null): string {
    const id = `j-${a}-${b}`;
    this.joints.push({ id, a, b, method, glue, note });
    return id;
  }

  step(title: string, parts: string[], instructions: string[], extra: { tip?: string; caution?: string } = {}) {
    this.stepDefs.push({ title, parts, instructions, tip: extra.tip ?? null, caution: extra.caution ?? null });
  }

  build(meta: Meta): Design {
    // Each joint is made in the first step where both of its parts are present.
    const introduced = new Map<string, number>();
    this.stepDefs.forEach((s, i) => s.parts.forEach((p) => introduced.set(p, i)));
    const steps: Step[] = this.stepDefs.map((s) => ({ ...s, joints: [] as string[] }));
    for (const j of this.joints) {
      const at = Math.max(introduced.get(j.a) ?? 0, introduced.get(j.b) ?? 0);
      steps[at]?.joints.push(j.id);
    }
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const p of this.parts) {
      const size = [0, 0, 0];
      size[AXIS_INDEX[p.lengthAxis]] = p.length;
      size[AXIS_INDEX[p.widthAxis]] = p.width;
      const t = [0, 1, 2].find((k) => k !== AXIS_INDEX[p.lengthAxis] && k !== AXIS_INDEX[p.widthAxis])!;
      size[t] = p.thickness;
      const at = [p.x, p.y, p.z];
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], at[k]);
        max[k] = Math.max(max[k], at[k] + size[k]);
      }
    }
    return {
      feasible: true,
      infeasibleReason: null,
      ...meta,
      overall: { width: max[0] - min[0], depth: max[1] - min[1], height: max[2] - min[2] },
      parts: this.parts,
      joints: this.joints,
      steps,
    };
  }
}
