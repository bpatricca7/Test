import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanRunner } from "@/components/PlanRunner";

/** A visitor's own plan. Private by default, so it stays out of search results. */
export const metadata: Metadata = {
  title: "Your plan",
  robots: { index: false, follow: false },
};

export default function PlanPage({ params }: PageProps<"/plan/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="wrap py-16" aria-busy="true">
          <div className="h-4 w-40 animate-pulse rounded bg-line" />
          <div className="mt-6 h-14 w-full max-w-xl animate-pulse rounded bg-line" />
        </div>
      }
    >
      {params.then(({ id }) => (
        <PlanRunner key={id} id={id} />
      ))}
    </Suspense>
  );
}
