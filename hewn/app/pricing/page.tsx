import type { Metadata } from "next";
import Link from "next/link";
import { BuyPacks } from "@/components/BuyPacks";
import { JsonLd } from "@/components/JsonLd";
import { ArrowRight, Check } from "@/components/icons";
import { AI_MODEL_LABEL, BRAND, EFFORT_LABEL, FREE_CREDITS, PACKS, TIER_LIST, dollars } from "@/lib/config";

export const metadata: Metadata = {
  title: "Pricing: pay per plan with credits",
  description: `Furniture build plans from a photo or a description, paid for with credits. Packs from ${dollars(PACKS[0].price)}. No subscription, credits never expire, and failed designs are refunded automatically.`,
  alternates: { canonical: "/pricing" },
};

const INCLUDED = [
  "A look-alike design sized and jointed for off-the-shelf lumber",
  "Structural report: sag, wobble, tip-over, joints, wood movement",
  "Shopping list with every line linked to Home Depot and Lowe's",
  "Cut list with board-by-board cutting diagrams",
  "Step-by-step build with a drawing for every step",
  "Finishing schedule to match the colour and sheen",
  "Interactive 3D view you can turn and pull apart",
  "Print or save as PDF, and a share link if you want one",
];

const QUESTIONS = [
  {
    q: "Why credits instead of a subscription?",
    a: "Most people build a few pieces a year. Credits let you pay for the plans you actually make, and they never expire.",
  },
  {
    q: "Which tier should I pick?",
    a: "Standard handles tables, benches, shelves and simple cases well. Pick Pro for cabinets, beds and anything with drawers or doors. Max is for complicated or statement pieces where you want the designer to keep working until every detail holds up.",
  },
  {
    q: "What does changing a plan cost?",
    a: `About half of a new plan: ${TIER_LIST.map((t) => `${t.changeCredits} credits at ${t.name}`).join(", ")}. The designer reworks the plan you already have and the engine tests it again. The plan you started from is kept.`,
  },
  {
    q: "What happens if a design fails?",
    a: "If the designer cannot get a design past the structural engine in the rounds its tier allows, or the photo or description is not furniture, the credits go straight back to your workshop. The same goes for a change that cannot be built. You do not have to ask.",
  },
  {
    q: "Do I need an account to buy?",
    a: "No. Credits are added to the workshop in this browser. Save its recovery key from the workshop page and you can open the same balance and plans on any device.",
  },
];

export default function PricingPage() {
  const low = Math.min(...PACKS.map((p) => p.price / p.credits));
  const high = Math.max(...PACKS.map((p) => p.price / p.credits));
  const offers = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${BRAND.name} plan credits`,
    description: "Credits used to generate furniture build plans from a photo or a description.",
    offers: PACKS.map((p) => ({
      "@type": "Offer",
      name: `${p.name}: ${p.credits} credits`,
      price: (p.price / 100).toFixed(2),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: `${BRAND.url}/pricing`,
    })),
  };

  return (
    <>
      <JsonLd data={offers} />

      <section className="border-b border-line-2 bg-paper-2/60">
        <div className="grid-paper">
          <div className="wrap py-16 md:py-20">
            <p className="note text-blaze-deep">Pricing</p>
            <h1 className="display mt-4 max-w-3xl text-[clamp(2.5rem,6vw,4.5rem)]">Pay for plans, not for months.</h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2">
              Buy a pack of credits, spend them when you have something to build. A Standard plan works out at about {dollars(Math.round(low * TIER_LIST[0].credits))}
              –{dollars(Math.round(high * TIER_LIST[0].credits))}, roughly the price of the screws.
              {FREE_CREDITS > 0 ? ` Your first ${FREE_CREDITS} credits are on the house.` : ""}
            </p>
          </div>
        </div>
      </section>

      <section className="wrap py-14 md:py-20">
        <div className="flex items-center gap-4">
          <h2 className="note text-blaze-deep">Credit packs</h2>
          <span className="h-px flex-1 bg-line-2" />
        </div>
        <div className="mt-10">
          <BuyPacks />
        </div>
      </section>

      <section className="border-y border-line-2 bg-paper-2/70 py-14 md:py-20">
        <div className="wrap">
          <div className="flex items-center gap-4">
            <h2 className="note text-blaze-deep">What a plan costs</h2>
            <span className="h-px flex-1 bg-line-2" />
          </div>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2">
            The designer runs on OpenAI&rsquo;s {AI_MODEL_LABEL} reasoning model. A higher tier lets it think for longer and go back to the structural engine
            more times, which is what a complicated piece needs. It also costs more to run, so it takes more credits.
          </p>

          <div className="card mt-10 overflow-x-auto">
            <table className="w-full min-w-[50rem] text-left">
              <thead>
                <tr className="note border-b border-line bg-paper-2/50 text-mute">
                  <th className="px-6 py-4 font-medium">Tier</th>
                  <th className="px-4 py-4 font-medium">New plan</th>
                  <th className="px-4 py-4 font-medium">About</th>
                  <th className="px-4 py-4 font-medium">Change a plan</th>
                  <th className="px-4 py-4 font-medium">Reasoning</th>
                  <th className="px-4 py-4 font-medium">Design rounds</th>
                  <th className="px-4 py-4 font-medium">Typical wait</th>
                  <th className="px-6 py-4 font-medium">Best for</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {TIER_LIST.map((t) => (
                  <tr key={t.id}>
                    <th scope="row" className="display-sm px-6 py-5 text-xl font-medium">
                      {t.name}
                    </th>
                    <td className="num px-4 py-5 text-lg font-semibold">{t.credits}</td>
                    <td className="num whitespace-nowrap px-4 py-5 text-sm text-ink-2">
                      {dollars(Math.round(low * t.credits))}–{dollars(Math.round(high * t.credits))}
                    </td>
                    <td className="num px-4 py-5 text-lg font-semibold">{t.changeCredits}</td>
                    <td className="px-4 py-5 text-sm">{EFFORT_LABEL[t.effort]}</td>
                    <td className="px-4 py-5 text-sm">Up to {t.rounds}</td>
                    <td className="num whitespace-nowrap px-4 py-5 text-sm">{t.eta}</td>
                    <td className="px-6 py-5 text-sm text-ink-2">{t.bestFor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="wrap grid gap-12 py-14 md:py-20 lg:grid-cols-2">
        <div>
          <h2 className="display-sm text-3xl sm:text-4xl">Every plan includes</h2>
          <ul className="mt-8 space-y-3.5">
            {INCLUDED.map((x) => (
              <li key={x} className="flex gap-3 leading-relaxed">
                <Check className="mt-1 h-4 w-4 shrink-0 text-blaze-deep" />
                {x}
              </li>
            ))}
          </ul>
          <Link href="/plans" className="link mt-8 inline-block font-semibold">
            See a finished plan in the library
          </Link>
        </div>
        <div>
          <h2 className="display-sm text-3xl sm:text-4xl">Good to know</h2>
          <dl className="mt-8 space-y-7">
            {QUESTIONS.map((x) => (
              <div key={x.q}>
                <dt className="text-lg font-semibold">{x.q}</dt>
                <dd className="mt-2 leading-relaxed text-ink-2">{x.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="wrap pb-20">
        <div className="on-night flex flex-col items-start justify-between gap-6 rounded-lg bg-night p-8 text-paper md:flex-row md:items-center md:p-10">
          <div>
            <h2 className="display-sm text-3xl">{FREE_CREDITS > 0 ? "Try one before you buy anything." : "Ready when you are."}</h2>
            <p className="mt-2 max-w-xl text-sand">
              {FREE_CREDITS > 0
                ? `A new workshop starts with ${FREE_CREDITS} credits, enough for a Standard plan. No account, no card.`
                : "Upload a photo or describe the piece, then pick a tier. No account needed."}
            </p>
          </div>
          <Link href="/studio" className="btn btn-primary btn-lg shrink-0">
            Start from a photo <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
