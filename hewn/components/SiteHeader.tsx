"use client";

import Link from "next/link";
import { useState } from "react";
import { Logo } from "./Logo";
import { useMe } from "./MeProvider";
import { ArrowRight, Coin, Cross, Menu } from "./icons";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/plans", label: "Plan library" },
  { href: "/pricing", label: "Pricing" },
];

export function SiteHeader() {
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const credits = me?.credits;
  return (
    <header className="on-night no-print sticky top-0 z-40 border-b border-night-line bg-night/92 text-paper backdrop-blur-md">
      <div className="wrap flex h-16 items-center justify-between gap-6">
        <Link href="/" aria-label="Hewn home" className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-sm font-medium text-sand transition-colors hover:text-paper">
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          {credits != null ? (
            <Link
              href="/account"
              className="hidden h-9 items-center gap-2 rounded-full border border-night-line bg-night-2 px-3.5 text-sm text-paper transition-colors hover:border-sand sm:inline-flex"
              aria-label={`${credits} credits. Open your workshop`}
            >
              <Coin className="h-4 w-4 text-blaze" />
              <span className="num font-medium">{credits}</span>
              <span className="text-sand">credits</span>
            </Link>
          ) : null}
          <Link href="/studio" className="btn btn-primary btn-sm hidden sm:inline-flex">
            Start a plan <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-md border border-night-line md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <Cross className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-night-line bg-night md:hidden">
          <div className="wrap flex flex-col py-3">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} onClick={close} className="border-b border-night-line py-3.5 text-base font-medium">
                {n.label}
              </Link>
            ))}
            <Link href="/account" onClick={close} className="flex items-center justify-between border-b border-night-line py-3.5 text-base font-medium">
              Your workshop
              {credits != null ? <span className="num text-sm text-sand">{credits} credits</span> : null}
            </Link>
            <Link href="/studio" onClick={close} className="btn btn-primary mt-4">
              Start a plan <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
