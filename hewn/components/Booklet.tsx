import type { ReactNode } from "react";
import type { Check, CheckGroup, Level } from "@/lib/physics/context";
import type { Plan, PlanStep } from "@/lib/plan/build";
import { SPECIES_INFO, STOCK_INFO } from "@/lib/plan/catalog";
import { sheetLabel, type BoardLayout, type CutGroup, type SheetLayout } from "@/lib/plan/cutlist";
import { feetInches, frac, plural, titleCase, usd } from "@/lib/plan/format";
import type { ShopItem, ShopSection } from "@/lib/plan/shopping";
import { renderScene } from "@/lib/render/iso";
import { SceneSvg } from "./SceneSvg";
import { ScoreDial } from "./ScoreDial";
import { Viewer } from "./Viewer";
import { Alert, ArrowUpRight, Check as CheckIcon, Clock, Info, Layers, Ruler, Scale } from "./icons";

/**
 * The build booklet: everything a plan contains, laid out as numbered sheets
 * the way a set of shop drawings is. Renders on the server for gallery plans
 * and in the browser for freshly generated ones, and prints cleanly.
 */

const SECTIONS = [
  ["overview", "Overview"],
  ["look", "The look"],
  ["engineering", "Engineering"],
  ["shopping", "Shopping list"],
  ["cuts", "Cut list"],
  ["steps", "Build steps"],
] as const;

const dim = (v: number) => `${frac(v)}″`;

export function Booklet({
  plan,
  photoUrl,
  actions,
  banner,
  lead,
}: {
  plan: Plan;
  photoUrl?: string | null;
  actions?: ReactNode;
  banner?: ReactNode;
  /** Shown between the cover and the sheets, for something about this particular copy of the plan. */
  lead?: ReactNode;
}) {
  const d = plan.design;
  return (
    <article className="pb-24">
      <Cover plan={plan} photoUrl={photoUrl} actions={actions} banner={banner} />
      {lead}

      <div className="wrap mt-10 grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="no-print hidden lg:block">
          <nav aria-label="Booklet sections" className="sticky top-24">
            <p className="note text-mute">In this booklet</p>
            <ol className="mt-4 space-y-1 border-l border-line-2">
              {SECTIONS.map(([id, label], i) => (
                <li key={id}>
                  <a href={`#${id}`} className="group -ml-px flex items-baseline gap-3 border-l border-transparent py-1.5 pl-4 text-sm text-ink-2 transition-colors hover:border-blaze hover:text-ink">
                    <span className="num text-[0.6875rem] text-mute group-hover:text-blaze-deep">{String(i + 1).padStart(2, "0")}</span>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="min-w-0 space-y-16">
          <Sheet id="overview" n={1} title="Overview" lede={d.description}>
            <Overview plan={plan} />
          </Sheet>
          <Sheet id="look" n={2} title="How this matches the look" lede="What makes the original recognisable, and how each detail is reproduced with lumber you can buy off the shelf.">
            <Look plan={plan} />
          </Sheet>
          <Sheet
            id="engineering"
            n={3}
            title="Engineering report"
            lede="Before this plan was written, the design was assembled in 3D and loaded the way furniture gets used. These are the results."
          >
            <Report plan={plan} />
          </Sheet>
          <Sheet id="shopping" n={4} title="Shopping list" lede="Everything to buy, sized to the cut list with a little spare. Each line opens a search at the store.">
            <Shopping plan={plan} />
          </Sheet>
          <Sheet id="cuts" n={5} title="Cut list" lede="Every piece, lettered. The letters match the drawings in the build steps.">
            <Cuts plan={plan} />
          </Sheet>
          <Sheet id="steps" n={6} title="Build steps" lede={`${plural(plan.steps.length, "step")} from first cut to final coat.`}>
            <Steps plan={plan} />
          </Sheet>
        </div>
      </div>
    </article>
  );
}

/* ───────────────────────────────── cover ───────────────────────────────── */

function Cover({ plan, photoUrl, actions, banner }: { plan: Plan; photoUrl?: string | null; actions?: ReactNode; banner?: ReactNode }) {
  const d = plan.design;
  const a = plan.analysis;
  const facts = [
    { icon: Ruler, label: "Size", value: `${dim(d.overall.width)} W × ${dim(d.overall.depth)} D × ${dim(d.overall.height)} H` },
    { icon: Clock, label: "Build time", value: `About ${d.estimatedHours} hours` },
    { icon: Layers, label: "Skill", value: titleCase(d.skill) },
    { icon: Scale, label: "Materials", value: `${usd(plan.shopping.low)}–${usd(plan.shopping.high)} est.` },
  ];
  return (
    <header className="border-b border-line-2 bg-paper-2/60">
      <div className="grid-paper">
        <div className="wrap grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12 lg:py-14">
          <div className="flex flex-col">
            {banner}
            <p className="note text-blaze-deep">
              {titleCase(d.category)} · {d.style}
            </p>
            <h1 className="display mt-4 text-[clamp(2.25rem,5vw,4rem)]">{d.title}</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">{d.tagline}</p>

            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line-2 pt-6">
              {facts.map((f) => (
                <div key={f.label} className="flex items-start gap-3">
                  <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-mute" />
                  <div>
                    <dt className="note text-mute">{f.label}</dt>
                    <dd className="mt-1 text-[0.9375rem] font-medium">{f.value}</dd>
                  </div>
                </div>
              ))}
            </dl>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <span className={`chip ${a.counts.warn ? "chip-warn" : "chip-pass"} h-8 px-3`}>
                <CheckIcon className="h-3.5 w-3.5" />
                Structure checked · {a.score}/100
              </span>
              <span className="chip h-8 px-3">
                {plural(plan.facts.parts, "part")} · {plural(plan.facts.joints, "joint")}
              </span>
            </div>

            {actions ? <div className="no-print mt-8 flex flex-wrap gap-3">{actions}</div> : null}
          </div>

          <div className="relative">
            <div className="sheet relative aspect-square overflow-hidden sm:aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[26rem]">
              <Viewer parts={d.parts} finish={d.finish.colorHex} labels={plan.cut.labelOf} dims title={d.title} className="h-full w-full" />
            </div>
            {photoUrl ? (
              <figure className="sheet absolute -left-2 -top-5 z-10 w-24 -rotate-3 p-1.5 sm:w-32 lg:-left-7">
                {/* The owner's own upload, served from our API; next/image has nothing to optimise here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl} alt="The photo this plan was designed from" className="aspect-square w-full rounded-sm object-cover" />
                <figcaption className="note px-1 pb-0.5 pt-1.5 text-mute">Your photo</figcaption>
              </figure>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}

function Sheet({ id, n, title, lede, children }: { id: string; n: number; title: string; lede?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="flex items-center gap-4">
        <span className="note text-blaze-deep">Sheet {String(n).padStart(2, "0")}</span>
        <span className="h-px flex-1 bg-line-2" />
      </div>
      <h2 className="display-sm mt-4 text-3xl sm:text-4xl">{title}</h2>
      {lede ? <p className="mt-3 max-w-2xl leading-relaxed text-ink-2">{lede}</p> : null}
      <div className="mt-8">{children}</div>
    </section>
  );
}

/* ──────────────────────────────── overview ─────────────────────────────── */

function Overview({ plan }: { plan: Plan }) {
  const d = plan.design;
  const exploded = renderScene(d.parts, { style: "line", explode: 0.6, labels: plan.cut.labelOf, labelMode: "groups", aspect: 4 / 3 });
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <figure className="sheet print-keep p-4">
        <SceneSvg scene={exploded} className="aspect-[4/3] w-full" title={`${d.title}, exploded view`} />
        <figcaption className="note mt-2 border-t border-line pt-3 text-mute">Exploded view · letters match the cut list</figcaption>
      </figure>
      <div className="space-y-6">
        <div className="card print-keep p-5">
          <h3 className="note text-mute">Tools you&rsquo;ll need</h3>
          <ul className="mt-4 space-y-3">
            {plan.tools.map((t) => (
              <li key={t.id} className="flex gap-3 text-sm">
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-blaze-deep" />
                <span>
                  <span className="font-semibold">{t.label}</span> <span className="text-mute">{t.why}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {d.cautions.length ? (
          <div className="print-keep rounded-lg border border-warn/30 bg-warn-soft/60 p-5">
            <h3 className="note flex items-center gap-2 text-warn">
              <Alert className="h-4 w-4" /> Before you start
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink-2">
              {d.cautions.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ────────────────────────────────── look ───────────────────────────────── */

function Look({ plan }: { plan: Plan }) {
  const { signature, differences } = plan.design.lookalike;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <ol className="card divide-y divide-line">
        {signature.map((s, i) => (
          <li key={i} className="print-keep grid gap-1 p-5 sm:grid-cols-[2.5rem_1fr_1fr] sm:gap-4">
            <span className="num text-sm text-blaze-deep">{String(i + 1).padStart(2, "0")}</span>
            <p className="font-semibold leading-snug">{s.feature}</p>
            <p className="text-sm leading-relaxed text-ink-2">{s.howWeMatchIt}</p>
          </li>
        ))}
      </ol>
      <div className="space-y-6">
        {differences.length ? (
          <div className="card print-keep p-5">
            <h3 className="note text-mute">Honest differences</h3>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-2">
              {differences.map((x, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-2 h-1 w-3 shrink-0 bg-line-2" />
                  {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="card print-keep flex items-center gap-4 p-5">
          <span className="h-14 w-14 shrink-0 rounded-md border border-ink/20" style={{ background: plan.design.finish.colorHex }} />
          <div>
            <h3 className="note text-mute">Finish to match</h3>
            <p className="mt-1.5 text-sm font-medium leading-snug">{plan.design.finish.summary}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── engineering ───────────────────────────── */

const GROUPS: Record<CheckGroup, string> = {
  strength: "Strength and sag",
  stability: "Wobble and tipping",
  joinery: "Joints and fasteners",
  movement: "Seasonal wood movement",
  geometry: "Fit",
  buildability: "Buildability",
  comfort: "Use and comfort",
};
const GROUP_ORDER: CheckGroup[] = ["strength", "stability", "joinery", "movement", "geometry", "buildability", "comfort"];

export function LevelIcon({ level, className = "h-4 w-4" }: { level: Level; className?: string }) {
  if (level === "pass") return <CheckIcon className={`${className} text-pass`} />;
  if (level === "info") return <Info className={`${className} text-info`} />;
  return <Alert className={`${className} ${level === "warn" ? "text-warn" : "text-fail"}`} />;
}

function Report({ plan }: { plan: Plan }) {
  const a = plan.analysis;
  const m = a.metrics;
  const rack = Math.max(m.rackX ?? 0, m.rackY ?? 0);
  const tiles = [
    { label: "Checked for", value: `${Math.round(m.ratedLoad)} lb`, sub: "working load" },
    { label: "Worst long-term sag", value: m.maxSag > 0.001 ? `${m.maxSag.toFixed(2)}″` : "none", sub: "under full load" },
    rack > 0 ? { label: "Racking reserve", value: `${(1 / rack).toFixed(1)}×`, sub: "against a sideways push" } : null,
    m.tipAngle != null ? { label: "Tips over at", value: `${Math.round(m.tipAngle)}°`, sub: m.needsAnchor ? "wall anchor included" : "of tilt" } : null,
    { label: "Finished weight", value: `${Math.round(m.weight)} lb`, sub: `${m.fasteners} fasteners` },
  ].filter((x): x is { label: string; value: string; sub: string } => !!x);

  const byGroup = GROUP_ORDER.map((g) => ({ g, checks: a.checks.filter((c) => c.group === g) })).filter((x) => x.checks.length);
  const notes = a.checks.filter((c) => c.level === "warn" || c.level === "info");

  return (
    <div className="space-y-6">
      <div className="on-night print-keep overflow-hidden rounded-lg bg-night text-paper">
        <div className="grid-night">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-6 sm:p-7">
            <ScoreDial score={a.score} />
            <div className="min-w-0 flex-1">
              <p className="note text-sand">Verdict</p>
              <p className="display-sm mt-1.5 text-2xl sm:text-3xl">{a.verdict}</p>
            </div>
            <p className="note text-sand">
              {a.counts.pass} checks passed{a.counts.warn ? ` · ${plural(a.counts.warn, "note")}` : ""}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-px border-t border-night-line bg-night-line sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((t) => (
              <div key={t.label} className="bg-night p-5">
                <dt className="note text-sand">{t.label}</dt>
                <dd className="num mt-2 whitespace-nowrap text-2xl font-medium">{t.value}</dd>
                <dd className="mt-0.5 text-xs text-sand">{t.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {notes.length ? (
        <div className="space-y-3">
          {notes.map((c) => (
            <CheckRow key={c.id} c={c} open />
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {byGroup.map(({ g, checks }) => (
          <div key={g} className="card print-keep p-5">
            <h3 className="note text-mute">{GROUPS[g]}</h3>
            <ul className="mt-3 divide-y divide-line">
              {checks
                .filter((c) => c.level === "pass")
                .map((c) => (
                  <li key={c.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-start gap-2.5">
                      <LevelIcon level={c.level} className="mt-0.5 h-4 w-4 shrink-0" />
                      <p className="flex-1 text-sm font-semibold leading-snug">{c.title}</p>
                      {c.value ? <span className="num shrink-0 text-xs text-mute">{c.value}</span> : null}
                    </div>
                    <p className="mt-1.5 pl-[1.625rem] text-[0.8125rem] leading-relaxed text-mute">{c.detail}</p>
                  </li>
                ))}
              {checks.every((c) => c.level !== "pass") ? <li className="py-2 text-sm text-mute">See the notes above.</li> : null}
            </ul>
          </div>
        ))}
      </div>

      <p className="text-xs leading-relaxed text-mute">
        Numbers come from standard beam, column and fastener formulas with published design values for each species, long-term creep included. They are
        engineering estimates for sound, dry lumber, not a certification. Check your boards for large knots and splits where the report shows a part
        working hard.
      </p>
    </div>
  );
}

function CheckRow({ c, open }: { c: Check; open?: boolean }) {
  const tone = c.level === "warn" ? "border-warn/30 bg-warn-soft/50" : c.level === "fail" ? "border-fail/30 bg-fail-soft/50" : "border-info/25 bg-info-soft/50";
  return (
    <div className={`print-keep rounded-lg border p-4 ${tone}`}>
      <div className="flex items-start gap-3">
        <LevelIcon level={c.level} className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{c.title}</p>
          {open ? <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{c.detail}</p> : null}
          {open && c.fix && c.level !== "info" ? (
            <p className="mt-2 text-sm leading-relaxed text-ink-2">
              <span className="font-semibold">If it bothers you:</span> {c.fix}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────── shopping ─────────────────────────────── */

const SHOP_TITLES: Record<ShopSection, string> = {
  lumber: "Lumber",
  sheet: "Sheet goods",
  hardware: "Hardware and glue",
  parts: "Extras",
  finish: "Finishing",
};
const SHOP_ORDER: ShopSection[] = ["lumber", "sheet", "hardware", "parts", "finish"];

export function StoreButtons({ item }: { item: ShopItem }) {
  return (
    <div className="no-print flex shrink-0 gap-1.5">
      {item.links.map((l) => (
        <a
          key={l.store}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex h-8 items-center gap-1 rounded border border-line-2 bg-paper px-2.5 text-xs font-semibold transition-colors hover:border-ink hover:bg-card"
          aria-label={`Find ${item.name} at ${l.label} (opens in a new tab)`}
        >
          {l.label}
          <ArrowUpRight className="h-3 w-3 text-blaze-deep" />
        </a>
      ))}
    </div>
  );
}

function Shopping({ plan }: { plan: Plan }) {
  const s = plan.shopping;
  return (
    <div className="space-y-6">
      {SHOP_ORDER.filter((sec) => s.items.some((i) => i.section === sec)).map((sec) => (
        <div key={sec} className="card overflow-hidden">
          <div className="flex items-baseline justify-between border-b border-line bg-paper-2/50 px-5 py-3">
            <h3 className="note text-ink-2">{SHOP_TITLES[sec]}</h3>
            <span className="num text-xs text-mute">≈ {usd(s.subtotals[sec])}</span>
          </div>
          <ul className="divide-y divide-line">
            {s.items
              .filter((i) => i.section === sec)
              .map((i, k) => (
                <li key={k} className="print-keep flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                  <span className="num grid h-8 min-w-8 place-items-center rounded bg-ink px-1.5 text-sm font-semibold text-paper">{i.qty}</span>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold leading-snug">{i.name}</p>
                    <p className="mt-0.5 text-[0.8125rem] leading-snug text-mute">{i.detail}</p>
                  </div>
                  <span className="num w-16 text-right text-sm text-ink-2">≈ {usd(i.total)}</span>
                  <StoreButtons item={i} />
                </li>
              ))}
          </ul>
        </div>
      ))}
      <div className="print-keep flex flex-wrap items-end justify-between gap-4 rounded-lg border-2 border-ink bg-card p-5">
        <div>
          <p className="note text-mute">Estimated materials</p>
          <p className="num mt-1 text-3xl font-semibold">
            {usd(s.low)}–{usd(s.high)}
          </p>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-mute">
          Prices are estimates and vary by store and region. Store buttons open a search on that retailer&rsquo;s site so you can check today&rsquo;s price
          and stock near you. Hewn is not affiliated with either store.
        </p>
      </div>
    </div>
  );
}

/* ──────────────────────────────── cut list ─────────────────────────────── */

export const Letter = ({ children, focus }: { children: ReactNode; focus?: boolean }) => (
  <span className={`grid h-7 min-w-7 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold ${focus ? "bg-blaze text-ink" : "bg-ink text-paper"}`}>{children}</span>
);

const stockName = (g: Pick<CutGroup, "stock" | "species">) => `${STOCK_INFO[g.stock].label} ${SPECIES_INFO[g.species].label.toLowerCase()}`;

function cutSize(g: CutGroup): string {
  if (g.shape === "disc") return `${dim(g.length)} dia. × ${dim(g.thickness)}`;
  if (g.shape === "cylinder") return `${dim(g.length)} long × ${dim(g.thickness)} dia.`;
  return `${dim(g.length)} × ${dim(g.width)} × ${dim(g.thickness)}`;
}

function Cuts({ plan }: { plan: Plan }) {
  const { groups, boards, sheets } = plan.cut;
  const premade = groups.filter((g) => STOCK_INFO[g.stock].cls === "premade");
  const cut = groups.filter((g) => STOCK_INFO[g.stock].cls !== "premade");
  return (
    <div className="space-y-8">
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="note border-b border-line bg-paper-2/50 text-mute">
              <th className="px-5 py-3 font-medium">Part</th>
              <th className="px-3 py-3 font-medium">Qty</th>
              <th className="px-3 py-3 font-medium">Cut to (L × W × T)</th>
              <th className="px-5 py-3 font-medium">From</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {cut.map((g) => (
              <tr key={g.label} className="print-keep align-top">
                <td className="px-5 py-3.5">
                  <div className="flex items-start gap-3">
                    <Letter>{g.label}</Letter>
                    <div>
                      <p className="font-semibold leading-7">{g.name}</p>
                      {g.notes.map((n, i) => (
                        <p key={i} className="mt-0.5 text-[0.8125rem] leading-snug text-mute">
                          {n}
                        </p>
                      ))}
                    </div>
                  </div>
                </td>
                <td className="num px-3 py-3.5 leading-7">{g.qty}</td>
                <td className="num whitespace-nowrap px-3 py-3.5 leading-7">{cutSize(g)}</td>
                <td className="px-5 py-3.5 leading-7 text-ink-2">
                  {stockName(g)}
                  {g.boardsPerPart > 1 ? <span className="chip ml-2 align-middle">glue-up of {g.boardsPerPart}</span> : null}
                  {g.rip ? <span className="chip ml-2 align-middle">rip to width</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {premade.length ? (
        <p className="text-sm text-mute">
          Bought ready-made, no cutting: {premade.map((g) => `${g.qty} × ${g.name} (${g.label})`).join(", ")}.
        </p>
      ) : null}

      {boards.length ? (
        <div>
          <h3 className="note text-mute">Cutting diagrams · boards</h3>
          <div className="mt-4 space-y-4">
            {groupLayouts(boards).map(({ layout, count }, i) => (
              <BoardDiagram key={i} board={layout} count={count} />
            ))}
          </div>
        </div>
      ) : null}

      {sheets.length ? (
        <div>
          <h3 className="note text-mute">Cutting diagrams · sheets</h3>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {sheets.map((s, i) => (
              <SheetDiagram key={i} sheet={s} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Identical boards are drawn once with a count. */
export function groupLayouts(boards: BoardLayout[]): { layout: BoardLayout; count: number }[] {
  const out: { key: string; layout: BoardLayout; count: number }[] = [];
  for (const b of boards) {
    const key = `${b.stock}|${b.species}|${b.length}|${b.cuts.map((c) => `${c.label}${c.length}`).join(",")}`;
    const hit = out.find((o) => o.key === key);
    if (hit) hit.count++;
    else out.push({ key, layout: b, count: 1 });
  }
  return out;
}

export function BoardDiagram({ board, count }: { board: BoardLayout; count: number }) {
  const W = 1000;
  const H = 54;
  const k = W / board.length;
  // Where each cut starts, allowing a saw kerf between pieces.
  const starts = board.cuts.map((_, i) => board.cuts.slice(0, i).reduce((sum, c) => sum + (c.length + 0.125) * k, 0));
  return (
    <figure className="print-keep">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <span className="font-semibold">
            {stockName(board)}, {feetInches(board.length)}
          </span>
          {count > 1 ? <span className="num ml-2 text-blaze-deep">× {count}</span> : null}
        </span>
        <span className="num text-xs text-mute">{board.waste > 0.5 ? `${dim(board.waste)} left over` : "no waste"}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Cutting diagram: ${board.cuts.map((c) => `${c.label} at ${frac(c.length)} in.`).join(", ")}`}>
        <defs>
          <pattern id="waste" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0v8" stroke="#C6BBA5" strokeWidth="2" />
          </pattern>
        </defs>
        <rect x="0.75" y="0.75" width={W - 1.5} height={H - 1.5} rx="3" fill="url(#waste)" stroke="#17140F" strokeWidth="1.5" />
        {board.cuts.map((c, i) => {
          const w = c.length * k;
          const x0 = starts[i];
          return (
            <g key={i}>
              <rect x={x0 + 0.75} y="0.75" width={w} height={H - 1.5} fill="#F3E3C4" stroke="#17140F" strokeWidth="1.5" />
              {w > 46 ? (
                <>
                  <circle cx={x0 + 22} cy={H / 2} r="12" fill="#17140F" />
                  <text x={x0 + 22} y={H / 2} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" fill="#fff" style={{ fontFamily: "var(--font-sans)" }}>
                    {c.label}
                  </text>
                </>
              ) : null}
              {w > 120 ? (
                <text x={x0 + w - 10} y={H / 2} textAnchor="end" dominantBaseline="central" fontSize="14" fill="#17140F" style={{ fontFamily: "var(--font-mono)" }}>
                  {frac(c.length)}″
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function SheetDiagram({ sheet }: { sheet: SheetLayout }) {
  const W = sheet.length;
  const H = sheet.width;
  return (
    <figure className="card print-keep p-4">
      <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="w-full" role="img" aria-label={`Sheet layout with parts ${sheet.rects.map((r) => r.label).join(", ")}`}>
        <defs>
          <pattern id="waste-sheet" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0v3" stroke="#C6BBA5" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="url(#waste-sheet)" stroke="#17140F" strokeWidth="0.5" />
        {sheet.rects.map((r, i) => (
          <g key={i}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#F3E3C4" stroke="#17140F" strokeWidth="0.4" />
            <circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={Math.min(3.4, r.h / 2.4, r.w / 2.4)} fill="#17140F" />
            <text
              x={r.x + r.w / 2}
              y={r.y + r.h / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={Math.min(3.6, r.h / 2.2, r.w / 2.2)}
              fontWeight="700"
              fill="#fff"
              style={{ fontFamily: "var(--font-sans)" }}
            >
              {r.label}
            </text>
            {r.w > 16 && r.h > 9 ? (
              <text x={r.x + 1.5} y={r.y + 3.6} fontSize="2.6" fill="#3A352C" style={{ fontFamily: "var(--font-mono)" }}>
                {frac(r.w)} × {frac(r.h)}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
      <figcaption className="mt-3 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{sheetLabel(sheet)}</span>
        <span className="num text-xs text-mute">{Math.round(sheet.yield * 100)}% used</span>
      </figcaption>
    </figure>
  );
}

/* ───────────────────────────────── steps ───────────────────────────────── */

const KIND: Record<PlanStep["kind"], string> = {
  cut: "Cut",
  glueup: "Glue-up",
  prep: "Joinery",
  assemble: "Assemble",
  secure: "Secure",
  finish: "Finish",
};

export function stepScene(plan: Plan, s: PlanStep) {
  const d = plan.design;
  const labels = plan.cut.labelOf;
  if (s.kind === "assemble" && s.shown.length) {
    const size = Math.hypot(d.overall.width, d.overall.depth, d.overall.height);
    const first = s.shown.length === s.focus.length;
    return {
      scene: renderScene(d.parts, {
        style: "line",
        only: s.shown,
        focus: first ? [] : s.focus,
        lift: first ? 0 : Math.max(3, size * 0.11),
        labels,
        labelMode: first ? "groups" : "focus",
        aspect: 4 / 3,
      }),
      caption: first ? "Parts in this step" : "New parts in orange, lifted to show where they go",
    };
  }
  if (s.kind === "glueup" && s.focus.length) {
    return { scene: renderScene(d.parts, { style: "wood", only: s.focus, labels, labelMode: "groups", aspect: 4 / 3, pitch: 34 }), caption: "Panels to glue up" };
  }
  if (s.kind === "finish") {
    return { scene: renderScene(d.parts, { style: "wood", finish: d.finish.colorHex, aspect: 4 / 3 }), caption: "Finished piece" };
  }
  if (s.kind === "secure") {
    return { scene: renderScene(d.parts, { style: "line", aspect: 4 / 3, yaw: -38 }), caption: "Secure it in place" };
  }
  return null;
}

function Steps({ plan }: { plan: Plan }) {
  return (
    <ol className="space-y-6">
      {plan.steps.map((s) => {
        const view = stepScene(plan, s);
        return (
          <li key={s.n} className="sheet print-keep overflow-hidden">
            <div className="flex items-center gap-4 border-b border-line bg-paper-2/50 px-5 py-3">
              <span className="num grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blaze text-base font-bold text-ink">{s.n}</span>
              <h3 className="display-sm flex-1 text-xl sm:text-2xl">{s.title}</h3>
              <span className="chip hidden sm:inline-flex">{KIND[s.kind]}</span>
            </div>
            <div className={`grid gap-6 p-5 ${view ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}>
              {view ? (
                <figure>
                  <div className="grid-paper rounded border border-line bg-card">
                    <SceneSvg scene={view.scene} className="aspect-[4/3] w-full" title={`Step ${s.n}: ${s.title}`} />
                  </div>
                  <figcaption className="note mt-2 text-mute">{view.caption}</figcaption>
                </figure>
              ) : null}
              <div>
                <ol className="space-y-3">
                  {s.instructions.map((line, i) => (
                    <li key={i} className="flex gap-3 leading-relaxed">
                      <span className="num mt-0.5 w-5 shrink-0 text-right text-sm text-blaze-deep">{i + 1}</span>
                      <span className="text-[0.9375rem] text-ink-2">{line}</span>
                    </li>
                  ))}
                </ol>

                {s.fasteners.length ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {s.fasteners.map((f, i) => (
                      <span key={i} className="chip normal-case tracking-normal">
                        <span className="num font-semibold">{f.count} ×</span> {f.label}
                      </span>
                    ))}
                  </div>
                ) : null}

                {s.notes.map((n, i) => (
                  <p key={i} className="mt-4 flex gap-2.5 text-sm leading-relaxed text-ink-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                    {n}
                  </p>
                ))}
                {s.tip ? (
                  <p className="mt-4 rounded border-l-[3px] border-blaze bg-blaze-soft/50 px-4 py-3 text-sm leading-relaxed">
                    <span className="note mr-2 text-blaze-deep">Tip</span>
                    {s.tip}
                  </p>
                ) : null}
                {s.caution ? (
                  <p className="mt-3 rounded border-l-[3px] border-warn bg-warn-soft/60 px-4 py-3 text-sm leading-relaxed">
                    <span className="note mr-2 text-warn">Careful</span>
                    {s.caution}
                  </p>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
