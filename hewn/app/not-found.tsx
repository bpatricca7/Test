import Link from "next/link";
import { ArrowRight } from "@/components/icons";

export default function NotFound() {
  return (
    <section className="grid-paper">
      <div className="wrap max-w-3xl py-24 md:py-32">
        <p className="note text-blaze-deep">404 · Measured twice, still not here</p>
        <h1 className="display mt-5 text-[clamp(2.75rem,7vw,5rem)]">That page is off-cut.</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">The link may be old, or the plan it pointed to is private. Here is where the good stuff is.</p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/studio" className="btn btn-primary">
            Start from a photo <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/plans" className="btn btn-ghost">
            Browse free plans
          </Link>
        </div>
      </div>
    </section>
  );
}
