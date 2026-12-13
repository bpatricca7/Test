"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TIERS } from "@/lib/config";
import { titleCase } from "@/lib/plan/format";
import type { PlanCard } from "@/lib/types";
import { ArrowRight, Trash } from "./icons";

/** The visitor's own plans, newest first. Renders nothing until there is one, unless `empty` is given. */

const STARTING = { photo: "Reading the photo", words: "Reading the description", change: "Reworking the design" } as const;

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Status({ p }: { p: PlanCard }) {
  if (p.status === "running") {
    return (
      <span className="chip chip-info">
        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-info" /> In progress
      </span>
    );
  }
  if (p.status === "failed") return <span className="chip chip-fail">{p.refunded ? "Refunded" : "Did not finish"}</span>;
  return <span className="chip chip-pass">Ready</span>;
}

export function PlanList({ heading, empty, allowDelete = false }: { heading: string; empty?: ReactNode; allowDelete?: boolean }) {
  const [plans, setPlans] = useState<PlanCard[] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/plans", { cache: "no-store" });
      const data = (await res.json()) as { plans?: PlanCard[] };
      setPlans(data.plans ?? []);
    } catch {
      setPlans([]);
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { plans?: PlanCard[] }) => live && setPlans(d.plans ?? []))
      .catch(() => live && setPlans([]));
    return () => {
      live = false;
    };
  }, []);

  const remove = async (id: string) => {
    if (!window.confirm("Delete this plan? This cannot be undone.")) return;
    await fetch(`/api/plans/${id}`, { method: "DELETE" }).catch(() => null);
    void load();
  };

  if (plans == null) return null;
  if (plans.length === 0) return empty ? <>{empty}</> : null;

  return (
    <div>
      <div className="flex items-center gap-4">
        <h2 className="note text-mute">{heading}</h2>
        <span className="h-px flex-1 bg-line-2" />
        <span className="num text-xs text-mute">{plans.length}</span>
      </div>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((p) => (
          <li key={p.id} className="card group relative flex flex-col p-5 transition-colors hover:border-line-2">
            <div className="flex items-center justify-between gap-3">
              <Status p={p} />
              <span className="num text-xs text-mute">{when(p.createdAt)}</span>
            </div>
            <Link href={`/plan/${p.id}`} className="mt-4 block after:absolute after:inset-0">
              <span className="display-sm block text-xl leading-tight">
                {p.title ?? (p.status === "running" ? (p.progress.subject ? titleCase(p.progress.subject) : "Designing…") : p.source === "change" ? "Change to a plan" : "Untitled plan")}
              </span>
            </Link>
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-mute">
              {p.status === "failed" ? (p.error ?? "This run did not produce a plan.") : p.category ? titleCase(p.category) : STARTING[p.source]}
            </p>
            <div className="mt-auto flex items-center justify-between pt-5">
              <span className="note text-mute">
                {TIERS[p.tier].name}
                {p.source === "change" ? " change" : p.source === "words" ? " · from words" : ""} · {p.credits} credits
              </span>
              <span className="flex items-center gap-2">
                {allowDelete && p.status !== "running" ? (
                  <button
                    type="button"
                    onClick={() => remove(p.id)}
                    className="relative z-10 grid h-8 w-8 place-items-center rounded-full text-mute transition-colors hover:bg-fail-soft hover:text-fail"
                    aria-label={`Delete ${p.title ?? "this plan"}`}
                  >
                    <Trash className="h-4 w-4" />
                  </button>
                ) : null}
                <ArrowRight className="h-4 w-4 text-mute transition-transform group-hover:translate-x-1 group-hover:text-ink" />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
