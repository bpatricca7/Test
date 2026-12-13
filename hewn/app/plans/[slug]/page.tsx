import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Booklet } from "@/components/Booklet";
import { ChangeBox } from "@/components/ChangeBox";
import { Sliders } from "@/components/icons";
import { JsonLd } from "@/components/JsonLd";
import { CopyLinkButton, PrintButton, StartOwnButton } from "@/components/PlanActions";
import { BRAND } from "@/lib/config";
import { frac } from "@/lib/plan/format";
import { samplePlan, sampleSlugs } from "@/lib/samples/plans";

// Every library plan is prerendered in full, and an unknown slug has to answer with a real 404
// status, so the slug is read before anything streams instead of inside a Suspense boundary.
export const instant = false;

export function generateStaticParams() {
  return sampleSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/plans/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const plan = samplePlan(slug);
  if (!plan) return {};
  const d = plan.design;
  const size = `${frac(d.overall.width)} × ${frac(d.overall.depth)} × ${frac(d.overall.height)} in.`;
  return {
    title: `${d.title}: free plan with cut list`,
    description: `${d.tagline} ${size}, about ${d.estimatedHours} hours. Free step-by-step plan with cut list, shopping list and structural report.`,
    alternates: { canonical: `/plans/${slug}` },
    openGraph: {
      type: "article",
      siteName: BRAND.name,
      title: `${d.title} · free woodworking plan`,
      description: d.tagline,
      url: `/plans/${slug}`,
      images: [{ url: `/og/${slug}.png`, width: 1200, height: 630, alt: `${d.title}: a drawing of the finished piece with its size, material cost and build time.` }],
    },
    twitter: { card: "summary_large_image", title: `${d.title} · free woodworking plan`, description: d.tagline, images: [`/og/${slug}.png`] },
  };
}

export default async function SamplePlanPage({ params }: PageProps<"/plans/[slug]">) {
  const { slug } = await params;
  const plan = samplePlan(slug);
  if (!plan) notFound();
  const d = plan.design;

  // HowTo structured data: the same steps, tools and materials the page shows.
  const howTo = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `How to build a ${d.title.toLowerCase()}`,
    description: d.description,
    totalTime: `PT${Math.round(d.estimatedHours)}H`,
    estimatedCost: { "@type": "MonetaryAmount", currency: "USD", value: Math.round(plan.shopping.total) },
    tool: plan.tools.map((t) => ({ "@type": "HowToTool", name: t.label })),
    supply: plan.shopping.items.map((i) => ({ "@type": "HowToSupply", name: i.name, requiredQuantity: i.qty })),
    step: plan.steps.map((s) => ({
      "@type": "HowToStep",
      position: s.n,
      name: s.title,
      text: s.instructions.join(" "),
      url: `${BRAND.url}/plans/${slug}#steps`,
    })),
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Plan library", item: `${BRAND.url}/plans` },
      { "@type": "ListItem", position: 2, name: d.title, item: `${BRAND.url}/plans/${slug}` },
    ],
  };

  return (
    <>
      <JsonLd data={howTo} />
      <JsonLd data={crumbs} />
      <Booklet
        plan={plan}
        actions={
          <>
            <PrintButton />
            <a href="#change" className="btn btn-ghost">
              <Sliders className="h-4 w-4" /> Change this plan
            </a>
            <CopyLinkButton />
            <StartOwnButton />
          </>
        }
      />
      <div className="-mt-8">
        <ChangeBox target={{ kind: "library", slug }} />
      </div>
    </>
  );
}
