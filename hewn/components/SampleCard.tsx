import Link from "next/link";
import type { Plan } from "@/lib/plan/build";
import { frac, titleCase, usd } from "@/lib/plan/format";
import { renderScene } from "@/lib/render/iso";
import { SceneSvg } from "./SceneSvg";
import { ArrowUpRight } from "./icons";

/** A library plan as a card: finished-wood drawing, size, cost, time. */
export function SampleCard({ slug, plan, priority = false }: { slug: string; plan: Plan; priority?: boolean }) {
  const d = plan.design;
  const scene = renderScene(d.parts, { style: "wood", finish: d.finish.colorHex, aspect: 4 / 3, pad: 0.1 });
  return (
    <Link
      href={`/plans/${slug}`}
      className="sheet group flex flex-col overflow-hidden transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_22px_44px_-22px_rgb(23_20_15/0.45)]"
      prefetch={priority ? undefined : false}
    >
      <div className="grid-paper relative border-b border-line bg-paper-2/40">
        <SceneSvg scene={scene} className="aspect-[4/3] w-full transition-transform duration-500 ease-out group-hover:scale-[1.04]" title={d.title} />
        <span className="chip absolute left-3 top-3">{titleCase(d.category)}</span>
        <span className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-ink text-paper opacity-0 transition-opacity group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="display-sm text-xl leading-tight">{d.title}</h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-mute">{d.tagline}</p>
        <dl className="num mt-auto grid grid-cols-3 gap-2 border-t border-line pt-4 text-xs">
          <div>
            <dt className="note text-mute">Size</dt>
            <dd className="mt-1">
              {frac(d.overall.width)} × {frac(d.overall.height)}″
            </dd>
          </div>
          <div>
            <dt className="note text-mute">Materials</dt>
            <dd className="mt-1">≈ {usd(plan.shopping.total)}</dd>
          </div>
          <div>
            <dt className="note text-mute">Time</dt>
            <dd className="mt-1">{d.estimatedHours} hr</dd>
          </div>
        </dl>
      </div>
    </Link>
  );
}
