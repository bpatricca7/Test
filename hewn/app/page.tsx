import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BoardDiagram, StoreButtons, groupLayouts, stepScene } from "@/components/Booklet";
import { FitGlyph, JointGlyph, MoveGlyph, RackGlyph, SagGlyph, TipGlyph } from "@/components/CheckGlyphs";
import { JsonLd } from "@/components/JsonLd";
import { Playground } from "@/components/Playground";
import { SampleCard } from "@/components/SampleCard";
import { SceneSvg } from "@/components/SceneSvg";
import { ScoreDial } from "@/components/ScoreDial";
import { Viewer } from "@/components/Viewer";
import { ArrowRight, ArrowUpRight, Camera, Check, Cross, Pencil, Sliders } from "@/components/icons";
import { AI_MODEL_LABEL, BRAND, EFFORT_LABEL, FREE_CREDITS, PACKS, SHARE_IMAGE, TIER_LIST, dollars } from "@/lib/config";
import { FAQ } from "@/lib/content/faq";
import { analyze } from "@/lib/physics/analyze";
import { frac, plural, usd } from "@/lib/plan/format";
import { renderScene } from "@/lib/render/iso";
import { SAMPLES } from "@/lib/samples";
import { FIRST_DRAFT } from "@/lib/samples/drafts";
import { samplePlan, samplePlans } from "@/lib/samples/plans";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: BRAND.name, title: "Hewn — See it. Build it.", description: BRAND.description, url: "/", images: [SHARE_IMAGE] },
};

const HERO = "slatted-oak-console-table";

const WAYS = [
  { icon: Camera, title: "From a photo", text: "A store listing, a showroom floor, a screenshot from your phone.", href: "/studio" },
  { icon: Pencil, title: "From words", text: "No photo? Describe it: \u201ca 60 in. farmhouse bench, painted white.\u201d", href: "/studio?from=words" },
  { icon: Sliders, title: "Change a plan", text: "Want it longer, in oak, with a shelf? Say so. It is redesigned and load-tested again.", href: "/studio?from=change" },
];

const CHECKED = [
  "Shelf sag",
  "Long-term creep",
  "Leg buckling",
  "Joint capacity",
  "Wobble",
  "Tip-over",
  "Seasonal wood movement",
  "Parts that collide",
  "Screw length",
  "Stock sizes",
  "Build order",
  "Seat and table height",
];

const CHECKS: { glyph: (p: { className?: string }) => ReactNode; title: string; text: string }[] = [
  { glyph: SagGlyph, title: "Sag and strength", text: "Every shelf, top, seat and slat is loaded the way it will be used, with years of creep included, and held to a deflection limit." },
  { glyph: RackGlyph, title: "Wobble", text: "A sideways shove is traced through every joint. If the frame could fold, it gets a back, a brace or a stronger joint." },
  { glyph: TipGlyph, title: "Tip-over", text: "Weight, centre of gravity and footprint give the angle it tips at. Tall storage gets an anti-tip strap on the hardware list." },
  { glyph: JointGlyph, title: "Joints that hold", text: "Screw length is worked out from the real thickness at each joint, so nothing pokes through and nothing grabs too little wood." },
  { glyph: MoveGlyph, title: "Wood movement", text: "Solid tops swell in summer and shrink in winter. Wide panels are held with fasteners that slide, so they do not crack." },
  { glyph: FitGlyph, title: "It can be built", text: "No two parts share the same space, every part comes from stock the stores carry, and no step asks for a joint you cannot reach." },
];

function SectionHead({ n, kicker, title, lede, dark = false }: { n: number; kicker: string; title: string; lede?: string; dark?: boolean }) {
  return (
    <div>
      <div className="flex items-center gap-4">
        <span className={`note ${dark ? "text-blaze" : "text-blaze-deep"}`}>
          Sheet {String(n).padStart(2, "0")} · {kicker}
        </span>
        <span className={`h-px flex-1 ${dark ? "bg-night-line" : "bg-line-2"}`} />
      </div>
      <h2 className="display mt-6 max-w-4xl text-[clamp(2.25rem,5.2vw,4rem)]">{title}</h2>
      {lede ? <p className={`mt-5 max-w-2xl text-lg leading-relaxed ${dark ? "text-sand" : "text-ink-2"}`}>{lede}</p> : null}
    </div>
  );
}

export default function HomePage() {
  const plan = samplePlan(HERO)!;
  const d = plan.design;
  const m = plan.analysis.metrics;
  const all = samplePlans();

  // The real first draft the demo designer submits for this piece, and what the engine says about it.
  const draft = analyze(FIRST_DRAFT[HERO](SAMPLES[HERO]()));
  const caught = draft.checks.find((c) => c.level === "fail");

  const photo = renderScene(samplePlan("mid-century-nightstand")!.design.parts, {
    style: "wood",
    finish: samplePlan("mid-century-nightstand")!.design.finish.colorHex,
    aspect: 1,
    pad: 0.16,
    yaw: 38,
  });
  const stepWithNewParts = plan.steps.find((s) => s.kind === "assemble" && s.shown.length > s.focus.length);
  const stepView = stepWithNewParts ? stepScene(plan, stepWithNewParts) : null;
  const exploded = renderScene(d.parts, { style: "line", explode: 0.6, labels: plan.cut.labelOf, labelMode: "groups", aspect: 4 / 3 });
  const boards = groupLayouts(plan.cut.boards).slice(0, 3);
  const lumber = plan.shopping.items.filter((i) => i.section === "lumber").slice(0, 3);

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const siteLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: BRAND.name,
    url: BRAND.url,
    description: BRAND.description,
    applicationCategory: "DesignApplication",
    operatingSystem: "Any",
    offers: PACKS.map((p) => ({ "@type": "Offer", name: `${p.name}: ${p.credits} credits`, price: (p.price / 100).toFixed(2), priceCurrency: "USD" })),
  };

  return (
    <>
      <JsonLd data={siteLd} />
      <JsonLd data={faqLd} />

      {/* ─────────────────────────────── hero ─────────────────────────────── */}
      <section className="on-night relative overflow-hidden bg-night text-paper">
        <div className="grid-night">
          <div className="wrap grid items-center gap-12 pb-16 pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-10 lg:pb-24 lg:pt-20">
            <div>
              <p className="note flex animate-rise items-center gap-3 text-blaze">
                <span className="h-px w-8 bg-blaze" />
                Photo in. Build plan out.
              </p>
              <h1 className="display mt-6 animate-rise text-[clamp(3.75rem,11vw,7.5rem)] [animation-delay:60ms]">
                See it.
                <br />
                <span className="text-blaze">Build it.</span>
              </h1>
              <p className="mt-7 max-w-xl animate-rise text-lg leading-relaxed text-sand [animation-delay:140ms] sm:text-xl">
                Snap a photo of any furniture you love, or describe it in a sentence. Hewn designs a look-alike you can build from Home Depot and
                Lowe&rsquo;s lumber, load-tests it in 3D, and hands you the step-by-step booklet.
              </p>
              <div className="mt-9 flex animate-rise flex-wrap gap-3 [animation-delay:220ms]">
                <Link href="/studio" className="btn btn-primary btn-lg">
                  <Camera className="h-5 w-5" /> Start from a photo
                </Link>
                <Link href={`/plans/${HERO}`} className="btn btn-ghost btn-lg">
                  See a finished plan <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <ul className="note mt-8 flex animate-rise flex-wrap gap-x-6 gap-y-2 text-sand [animation-delay:300ms]">
                {FREE_CREDITS > 0 ? <li>{FREE_CREDITS} free credits to start</li> : null}
                <li>No account needed</li>
                <li>Refunded if a design cannot pass</li>
              </ul>
            </div>

            {/* A live drawing of a real plan, framed like a sheet from a set of shop drawings. */}
            <div className="relative animate-fade [animation-delay:200ms]">
              <div className="relative rounded-md border border-night-line bg-night-2/70 backdrop-blur-sm">
                {["left-2 top-2 border-l border-t", "right-2 top-2 border-r border-t", "bottom-2 left-2 border-b border-l", "bottom-2 right-2 border-b border-r"].map((c) => (
                  <span key={c} aria-hidden="true" className={`pointer-events-none absolute z-10 h-3 w-3 border-blaze ${c}`} />
                ))}
                <Viewer
                  parts={d.parts}
                  finish={d.finish.colorHex}
                  labels={plan.cut.labelOf}
                  tone="dark"
                  style="blueprint"
                  spin
                  breathe
                  controls={false}
                  hint
                  yaw={34}
                  pitch={20}
                  title={d.title}
                  className="aspect-[5/4] w-full"
                />
                <dl className="grid grid-cols-3 divide-x divide-night-line border-t border-night-line">
                  {[
                    ["Size", `${frac(d.overall.width)} × ${frac(d.overall.depth)} × ${frac(d.overall.height)} in.`],
                    ["Lumber", `≈ ${usd(plan.shopping.subtotals.lumber)}`],
                    ["Checked for", `${Math.round(m.ratedLoad)} lb`],
                  ].map(([k, v]) => (
                    <div key={k} className="px-3 py-3 sm:px-4">
                      <dt className="note text-sand/70">{k}</dt>
                      <dd className="num mt-1 text-xs sm:text-[0.8125rem]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="note mt-3 flex items-start gap-2 leading-relaxed text-sand/80">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 animate-pulse-dot rounded-full bg-blaze" />
                <span>
                  {d.title} · a real Hewn plan · {plural(plan.facts.parts, "part")} · {plural(plan.facts.joints, "joint")} · engine score {plan.analysis.score}/100
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* What gets checked, as a running strip. */}
      <div className="overflow-hidden border-b border-line-2 bg-paper-2">
        <p className="sr-only">Every plan is checked for: {CHECKED.join(", ")}.</p>
        <div className="flex w-max animate-marquee" aria-hidden="true">
          {[0, 1].map((k) => (
            <ul key={k} className="flex shrink-0 items-center">
              {CHECKED.map((c) => (
                <li key={c} className="note flex items-center gap-3 py-3.5 pl-8 text-ink-2">
                  <Check className="h-3.5 w-3.5 text-blaze-deep" />
                  {c}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      {/* ──────────────────────────── how it works ─────────────────────────── */}
      <section id="how" className="scroll-mt-20 py-20 md:py-28">
        <div className="wrap">
          <SectionHead
            n={1}
            kicker="How it works"
            title="From a photo to a cut list in three moves."
            lede="No CAD, no forum threads, no guessing at dimensions from a product page."
          />

          <ol className="mt-14 grid gap-6 lg:grid-cols-3">
            <li className="sheet flex flex-col overflow-hidden">
              <div className="grid-paper relative grid aspect-[4/3] place-items-center border-b border-line bg-paper-2/40">
                <div className="relative w-[46%] -rotate-3 rounded-sm bg-white p-2 pb-7 shadow-[0_14px_30px_-14px_rgb(23_20_15/0.5)]">
                  <div className="relative bg-[#E7DCCB]">
                    <SceneSvg scene={photo} className="aspect-square w-full" title="A nightstand, as if photographed" />
                    {["left-1.5 top-1.5 border-l-2 border-t-2", "right-1.5 top-1.5 border-r-2 border-t-2", "bottom-1.5 left-1.5 border-b-2 border-l-2", "bottom-1.5 right-1.5 border-b-2 border-r-2"].map(
                      (c) => (
                        <span key={c} aria-hidden="true" className={`absolute h-3 w-3 border-blaze ${c}`} />
                      ),
                    )}
                  </div>
                  <span className="note absolute bottom-2 left-2.5 text-mute">showroom.jpg</span>
                </div>
                <span className="absolute right-[18%] top-[16%] grid h-11 w-11 rotate-6 place-items-center rounded-full bg-ink text-paper shadow-lg">
                  <Camera className="h-5 w-5" />
                </span>
              </div>
              <div className="flex-1 p-6">
                <p className="num text-sm text-blaze-deep">01</p>
                <h3 className="display-sm mt-2 text-2xl">Snap it</h3>
                <p className="mt-3 leading-relaxed text-ink-2">
                  Upload a photo or a screenshot: a store listing, a showroom floor, a friend&rsquo;s living room. Add notes like &ldquo;make it 60 inches
                  wide&rdquo; or &ldquo;pine, I only own a circular saw.&rdquo; No photo? Describe the piece instead.
                </p>
              </div>
            </li>

            <li className="sheet flex flex-col overflow-hidden">
              <div className="on-night grid aspect-[4/3] content-center gap-2.5 overflow-hidden border-b border-line bg-night p-4 text-paper sm:p-5">
                <div className="rounded border border-night-line bg-night-2 p-3.5">
                  <p className="note flex items-center justify-between text-sand">
                    <span>Draft 1</span>
                    <span className="flex items-center gap-1.5 text-[#FF7A52]">
                      <Cross className="h-3.5 w-3.5" /> Sent back
                    </span>
                  </p>
                  <p className="mt-2 text-sm font-semibold leading-snug">{caught?.title ?? "A joint would not hold"}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-sand">{caught?.detail}</p>
                </div>
                <div className="rounded border border-[#2F5D43] bg-[#16261C] p-3.5">
                  <p className="note flex items-center justify-between text-sand">
                    <span>Draft 2</span>
                    <span className="flex items-center gap-1.5 text-[#5DBE86]">
                      <Check className="h-3.5 w-3.5" /> Passed
                    </span>
                  </p>
                  <p className="mt-2 text-sm font-semibold leading-snug">
                    {plan.analysis.verdict} · {plan.analysis.score}/100
                  </p>
                  <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-sand">The top now rides on fasteners that let it move.</p>
                </div>
              </div>
              <div className="flex-1 p-6">
                <p className="num text-sm text-blaze-deep">02</p>
                <h3 className="display-sm mt-2 text-2xl">It gets designed, then tested</h3>
                <p className="mt-3 leading-relaxed text-ink-2">
                  The designer drafts every board and joint. The engine assembles the model, loads it, and sends back whatever failed, with numbers. They go
                  round until it passes.
                </p>
              </div>
            </li>

            <li className="sheet flex flex-col overflow-hidden">
              <div className="grid-paper relative aspect-[4/3] border-b border-line bg-paper-2/40">
                {stepView ? <SceneSvg scene={stepView.scene} className="h-full w-full" title="A build step from the booklet" /> : null}
                {stepWithNewParts ? (
                  <span className="chip absolute left-3 top-3">
                    Step {stepWithNewParts.n} of {plan.steps.length}
                  </span>
                ) : null}
              </div>
              <div className="flex-1 p-6">
                <p className="num text-sm text-blaze-deep">03</p>
                <h3 className="display-sm mt-2 text-2xl">Build from the booklet</h3>
                <p className="mt-3 leading-relaxed text-ink-2">
                  A shopping list linked to both stores, a cut list that wastes the least lumber, and a drawing for every step. Print it, or prop your phone on
                  the bench.
                </p>
              </div>
            </li>
          </ol>

          <p className="note mt-12 text-mute">Three ways in</p>
          <ul className="mt-4 grid gap-px overflow-hidden rounded-lg border border-line-2 bg-line-2 sm:grid-cols-3">
            {WAYS.map((w) => (
              <li key={w.title} className="flex">
                <Link href={w.href} className="group flex flex-1 items-start gap-4 bg-card p-5 transition-colors hover:bg-paper">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper-2 text-ink-2 transition-colors group-hover:bg-blaze group-hover:text-ink">
                    <w.icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="flex items-center gap-2 font-semibold">
                      {w.title}
                      <ArrowRight className="h-4 w-4 text-mute transition-transform group-hover:translate-x-1 group-hover:text-ink" />
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-2">{w.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ─────────────────────────── the engineer ──────────────────────────── */}
      <section id="engineer" className="on-night scroll-mt-16 bg-night py-20 text-paper md:py-28">
        <div className="wrap">
          <SectionHead
            n={2}
            kicker="The engineer inside"
            title="It has to stand up before you ever see it."
            lede="An AI will happily draw a shelf that sags and a table that folds. So every Hewn design is assembled in 3D and run through a structural engine first: beam, column and fastener maths with published strength values for each species of wood."
            dark
          />

          <ul className="mt-14 grid gap-px overflow-hidden rounded-xl border border-night-line bg-night-line sm:grid-cols-2 lg:grid-cols-3">
            {CHECKS.map((c) => (
              <li key={c.title} className="bg-night p-6 sm:p-7">
                <c.glyph className="h-9 w-9 text-blaze" />
                <h3 className="mt-5 text-lg font-semibold">{c.title}</h3>
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-sand">{c.text}</p>
              </li>
            ))}
          </ul>

          <div className="mt-16 grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <h3 className="display-sm text-3xl sm:text-4xl">Go on, try to break this bookcase.</h3>
              <p className="mt-3 max-w-2xl leading-relaxed text-sand">
                This is the real engine, running in your browser on a plain five-foot bookcase. Make it wider, swap the shelf material, pull the back off.
                Parts that fail turn orange.
              </p>
            </div>
            <p className="note text-sand/80">Live · nothing here is pre-recorded</p>
          </div>
          <div className="mt-8">
            <Playground />
          </div>
        </div>
      </section>

      {/* ───────────────────────────── the booklet ─────────────────────────── */}
      <section className="py-20 md:py-28">
        <div className="wrap">
          <SectionHead
            n={3}
            kicker="The booklet"
            title="Everything between the photo and the finished piece."
            lede={`These are pieces of a real booklet, for the ${d.title.toLowerCase()} turning in the drawing above.`}
          />

          <div className="mt-14 grid gap-6 lg:grid-cols-6">
            <figure className="sheet flex flex-col p-5 lg:col-span-3 lg:row-span-2">
              <figcaption>
                <p className="note text-mute">Exploded drawings</p>
                <p className="display-sm mt-2 text-2xl">Every part lettered, every step drawn.</p>
              </figcaption>
              <div className="grid-paper mt-5 flex-1 rounded border border-line bg-paper-2/30">
                <SceneSvg scene={exploded} className="h-full min-h-64 w-full" title={`${d.title}, exploded view`} />
              </div>
            </figure>

            <div className="sheet p-5 lg:col-span-3">
              <p className="note text-mute">Shopping list</p>
              <p className="display-sm mt-2 text-2xl">Every board, one tap from the shelf.</p>
              <ul className="mt-5 divide-y divide-line border-y border-line">
                {lumber.map((i) => (
                  <li key={i.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <span className="num grid h-7 min-w-7 place-items-center rounded bg-ink px-1.5 text-xs font-semibold text-paper">{i.qty}</span>
                    <span className="min-w-0 flex-1 basis-40 text-sm font-semibold">{i.name}</span>
                    <StoreButtons item={i} />
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-mute">
                Buttons open a search for that item at the store, so you see today&rsquo;s price and local stock. Hewn is not affiliated with either retailer.
              </p>
            </div>

            <div className="sheet p-5 lg:col-span-3">
              <p className="note text-mute">Cut list</p>
              <p className="display-sm mt-2 text-2xl">Laid out to waste the least wood.</p>
              <div className="mt-5 space-y-4">
                {boards.map(({ layout, count }, i) => (
                  <BoardDiagram key={i} board={layout} count={count} />
                ))}
              </div>
            </div>

            <div className="on-night flex flex-wrap items-center gap-x-8 gap-y-6 rounded-md bg-night p-6 text-paper lg:col-span-4">
              <ScoreDial score={plan.analysis.score} />
              <div className="min-w-0 flex-1 basis-56">
                <p className="note text-sand">Engineering report</p>
                <p className="display-sm mt-2 text-2xl">{plan.analysis.verdict}.</p>
                <p className="mt-2 text-sm leading-relaxed text-sand">
                  Checked for {Math.round(m.ratedLoad)} lb. Worst sag {m.maxSag.toFixed(2)} in. under full load. Tips at {Math.round(m.tipAngle ?? 0)}° of
                  tilt. Weighs {Math.round(m.weight)} lb finished.
                </p>
              </div>
            </div>

            <Link
              href={`/plans/${HERO}`}
              className="group flex flex-col justify-between rounded-md border-2 border-ink bg-blaze p-6 transition-transform duration-300 ease-out hover:-translate-y-1 lg:col-span-2"
            >
              <ArrowUpRight className="h-7 w-7 self-end transition-transform duration-300 ease-out group-hover:translate-x-1 group-hover:-translate-y-1" />
              <p className="display-sm mt-8 text-2xl">Open the full booklet</p>
            </Link>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────── credits ───────────────────────────── */}
      <section className="border-y border-line-2 bg-paper-2/70 py-20 md:py-28">
        <div className="wrap">
          <SectionHead
            n={4}
            kicker="Credits"
            title="Pay per plan. Think harder when the piece deserves it."
            lede={`The designer runs on OpenAI's ${AI_MODEL_LABEL} reasoning model. The tier you pick sets how long it is allowed to think and how many times it can go back to the engine.`}
          />

          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {TIER_LIST.map((t, i) => (
              <div key={t.id} className={`sheet flex flex-col p-6 ${i === 1 ? "border-2 border-ink" : ""}`}>
                <div className="flex items-center justify-between">
                  <h3 className="display-sm text-2xl">{t.name}</h3>
                  {i === 1 ? <span className="chip border-transparent bg-ink text-paper">Recommended</span> : null}
                </div>
                <p className="mt-5 flex items-baseline gap-2">
                  <span className="num text-5xl font-medium tracking-tight">{t.credits}</span>
                  <span className="text-mute">credits per plan</span>
                </p>
                <p className="mt-4 leading-relaxed text-ink-2">{t.blurb}</p>
                <dl className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm">
                  {[
                    ["Reasoning effort", EFFORT_LABEL[t.effort]],
                    ["Design rounds", `Up to ${t.rounds}`],
                    ["Typical wait", t.eta],
                    ["Best for", t.bestFor],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-4">
                      <dt className="text-mute">{k}</dt>
                      <dd className="text-right font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <p className="max-w-2xl text-ink-2">
              Packs start at {dollars(PACKS[0].price)} for {PACKS[0].credits} credits and never expire.
              {FREE_CREDITS > 0 ? ` Your first ${FREE_CREDITS} credits are free.` : ""} If a design cannot pass the engine, the credits come straight back.
            </p>
            <Link href="/pricing" className="btn btn-ink">
              See pricing <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────── library ───────────────────────────── */}
      <section className="py-20 md:py-28">
        <div className="wrap">
          <SectionHead
            n={5}
            kicker="Plan library"
            title="Six plans to build this weekend, free."
            lede="Each went through the same engine as a plan made from your own photo. Open one to see exactly what you get."
          />
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {all.slice(0, 3).map(({ slug, plan: p }) => (
              <SampleCard key={slug} slug={slug} plan={p} />
            ))}
          </div>
          <div className="mt-8">
            <Link href="/plans" className="link font-semibold">
              Browse all {all.length} plans
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────────────────────── faq ─────────────────────────────── */}
      <section id="faq" className="scroll-mt-20 border-t border-line-2 py-20 md:py-28">
        <div className="wrap grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <p className="note text-blaze-deep">Sheet 06 · Questions</p>
            <h2 className="display mt-6 text-[clamp(2.25rem,5vw,3.5rem)]">Fair questions, straight answers.</h2>
          </div>
          <div className="border-t border-line-2">
            {FAQ.map((f) => (
              <details key={f.q} className="group border-b border-line-2">
                <summary className="flex list-none items-start justify-between gap-6 py-5 text-lg font-semibold leading-snug [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line-2 text-xl font-normal leading-none text-mute transition-transform duration-300 group-open:rotate-45 group-open:border-ink group-open:text-ink"
                  >
                    +
                  </span>
                </summary>
                <p className="max-w-2xl pb-6 leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ──────────────────────────────── close ────────────────────────────── */}
      <section className="on-night bg-night text-paper">
        <div className="grid-night">
          <div className="wrap flex flex-col items-start gap-8 py-20 md:flex-row md:items-end md:justify-between md:py-28">
            <div>
              <p className="note text-blaze">That piece you keep going back to look at</p>
              <h2 className="display mt-5 max-w-3xl text-[clamp(2.5rem,6.5vw,5rem)]">Got the photo? You have the plan.</h2>
            </div>
            <Link href="/studio" className="btn btn-primary btn-lg shrink-0">
              <Camera className="h-5 w-5" /> Start from a photo
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
