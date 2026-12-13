import type { ReactNode } from "react";
import { BRAND } from "@/lib/config";

/** Shared frame for the terms and privacy pages. */
export function Legal({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <>
      <section className="border-b border-line-2 bg-paper-2/60">
        <div className="grid-paper">
          <div className="wrap max-w-4xl py-14 md:py-16">
            <p className="note text-blaze-deep">The fine print, in plain words</p>
            <h1 className="display mt-4 text-[clamp(2.5rem,6vw,4rem)]">{title}</h1>
            <p className="note mt-5 text-mute">Last updated {updated}</p>
          </div>
        </div>
      </section>
      <article className="prose-hewn wrap max-w-3xl py-12 md:py-16">
        {children}
        {BRAND.contact ? (
          <>
            <h2>Contact</h2>
            <p>
              Questions about this page: <a href={`mailto:${BRAND.contact}`}>{BRAND.contact}</a>.
            </p>
          </>
        ) : null}
      </article>
    </>
  );
}
