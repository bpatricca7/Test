import type { Metadata } from "next";
import Link from "next/link";
import { SampleCard } from "@/components/SampleCard";
import { ArrowRight } from "@/components/icons";
import { samplePlans } from "@/lib/samples/plans";

export const metadata: Metadata = {
  title: "Free furniture plans: the Hewn plan library",
  description:
    "Free, structurally checked woodworking plans with cut lists, shopping lists and step-by-step drawings: console table, bookcase, bench, platform bed, nightstand and coffee table.",
  alternates: { canonical: "/plans" },
};

export default function PlansPage() {
  const plans = samplePlans();
  return (
    <>
      <section className="border-b border-line-2 bg-paper-2/60">
        <div className="grid-paper">
          <div className="wrap py-16 md:py-20">
            <p className="note text-blaze-deep">Plan library · free to build</p>
            <h1 className="display mt-4 max-w-3xl text-[clamp(2.5rem,6vw,4.5rem)]">Six pieces, drawn, load-tested and ready to cut.</h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2">
              Each of these went through the same engine as a plan made from your own photo: a full 3D model, structural checks, an optimised cut list and
              a shopping list that links every board to Home Depot and Lowe&rsquo;s. Open one to see exactly what you get.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap py-14">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map(({ slug, plan }, i) => (
            <SampleCard key={slug} slug={slug} plan={plan} priority={i < 3} />
          ))}
        </div>

        <div className="on-night mt-14 flex flex-col items-start justify-between gap-6 rounded-lg bg-night p-8 text-paper md:flex-row md:items-center md:p-10">
          <div>
            <h2 className="display-sm text-3xl">Have a piece in mind that isn&rsquo;t here?</h2>
            <p className="mt-2 max-w-xl text-sand">Upload a photo of it. Hewn designs a look-alike, checks the structure and writes the booklet.</p>
          </div>
          <Link href="/studio" className="btn btn-primary btn-lg shrink-0">
            Start from a photo <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
