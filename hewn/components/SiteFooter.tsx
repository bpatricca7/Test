import Link from "next/link";
import { Logo } from "./Logo";

const COLS = [
  {
    title: "Build",
    links: [
      { href: "/studio", label: "Start a plan" },
      { href: "/plans", label: "Plan library" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "/#how", label: "How it works" },
      { href: "/#engineer", label: "The structural checks" },
      { href: "/#faq", label: "Questions" },
    ],
  },
  {
    title: "Workshop",
    links: [
      { href: "/account", label: "Credits and plans" },
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="on-night no-print mt-auto border-t border-night-line bg-night text-paper">
      <div className="wrap grid gap-12 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-sand">
            See it. Build it. Photo in, structurally checked woodworking plan out, with every board on the shopping list.
          </p>
        </div>
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="note text-sand">{c.title}</h2>
            <ul className="mt-4 space-y-3">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-paper/90 transition-colors hover:text-blaze">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-night-line">
        <div className="wrap space-y-3 py-8 text-xs leading-relaxed text-sand/80">
          <p>
            Hewn is an independent tool. It is not affiliated with, endorsed by, or sponsored by The Home Depot, Lowe&rsquo;s, or any furniture brand or
            retailer. Store links open a search on that store&rsquo;s own site; prices shown in plans are estimates and availability varies by location.
          </p>
          <p>
            Plans are original look-alike designs for personal use. Structural checks are engineering estimates based on typical lumber properties, not a
            certification. Woodworking involves sharp tools and heavy materials: follow tool manuals, wear eye and ear protection, and anchor tall
            furniture to the wall.
          </p>
          <p className="pt-2 text-sand/60">© 2026 Hewn</p>
        </div>
      </div>
    </footer>
  );
}
