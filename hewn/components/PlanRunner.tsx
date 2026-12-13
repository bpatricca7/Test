"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EFFORT_LABEL, TIERS } from "@/lib/config";
import type { Plan } from "@/lib/plan/build";
import { compareFacts, factsOf, type PlanFacts } from "@/lib/plan/facts";
import type { PlanSource, PlanView, RoundReport, Stage } from "@/lib/types";
import { Booklet } from "./Booklet";
import { ChangeBox } from "./ChangeBox";
import { useMe } from "./MeProvider";
import { PrintButton, ShareToggle, StartOwnButton } from "./PlanActions";
import { Alert, ArrowRight, Check, Cross, Info, Sliders } from "./icons";

/**
 * One plan, from "reading your photo" (or your words, or your change) to the finished booklet.
 * While a plan is running this page polls it, and each poll by the owner also
 * nudges the job forward on the server.
 */

const POLL_MS = 2000;

const RAIL: Record<PlanSource, string[]> = {
  photo: ["Read the photo", "Draft the design", "Load-test it", "Write the booklet"],
  words: ["Read the brief", "Draft the design", "Load-test it", "Write the booklet"],
  change: ["Read the change", "Rework the design", "Load-test it", "Write the booklet"],
};

function railIndex(stage: Stage): number {
  if (stage === "queued" || stage === "reading") return 0;
  if (stage === "testing") return 2;
  if (stage === "done") return 4;
  return 1;
}

function headline(stage: Stage, round: number, source: PlanSource): string {
  switch (stage) {
    case "queued":
      return "Setting up the drafting table";
    case "reading":
      return source === "words" ? "Reading your description" : "Reading your photo";
    case "designing":
      if (round > 1) return `Redesigning, round ${round}`;
      return source === "change" ? "Working your change into the design" : "Drafting every board and joint";
    case "testing":
      return "Load-testing the design";
    case "revising":
      return "Fixing what the engine found";
    case "polishing":
      return "Tightening up the details";
    default:
      return "Finishing up";
  }
}

/** Where a plan that was changed from another one points back to. */
const parentHref = (parentId: string) => (parentId.startsWith("lib:") ? `/plans/${parentId.slice(4)}` : `/plan/${parentId}`);

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Round({ r, dark = true }: { r: RoundReport; dark?: boolean }) {
  const border = r.accepted ? (dark ? "border-[#2F5D43] bg-[#16261C]" : "border-pass/30 bg-pass-soft/50") : dark ? "border-night-line bg-night-2" : "border-line-2 bg-card";
  const soft = dark ? "text-sand" : "text-mute";
  return (
    <li className={`rounded-lg border p-4 ${border}`}>
      <p className={`note flex items-center justify-between ${soft}`}>
        <span>Draft {r.round}</span>
        {r.accepted ? (
          <span className={`flex items-center gap-1.5 ${dark ? "text-[#5DBE86]" : "text-pass"}`}>
            <Check className="h-3.5 w-3.5" /> Passed · {r.score}/100
          </span>
        ) : (
          <span className={`flex items-center gap-1.5 ${dark ? "text-[#FF7A52]" : "text-fail"}`}>
            <Cross className="h-3.5 w-3.5" /> Sent back
          </span>
        )}
      </p>
      {r.fails.length ? (
        <ul className="mt-3 space-y-2.5">
          {r.fails.slice(0, 3).map((f, i) => (
            <li key={i}>
              <p className="text-sm font-semibold leading-snug">{f.title}</p>
              <p className={`mt-0.5 line-clamp-2 text-xs leading-relaxed ${soft}`}>{f.detail}</p>
            </li>
          ))}
          {r.fails.length > 3 ? <li className={`note ${soft}`}>+ {r.fails.length - 3} more</li> : null}
        </ul>
      ) : (
        <p className={`mt-2 text-sm ${soft}`}>
          {r.passes} checks passed{r.warns.length ? `, ${r.warns.length} noted for the builder` : ""}.
        </p>
      )}
    </li>
  );
}

function Running({ view }: { view: PlanView }) {
  const p = view.progress;
  const tier = TIERS[view.tier];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const at = railIndex(p.stage);
  const reports = [...p.reports].sort((a, b) => a.round - b.round);
  const log = p.log.slice(-7);
  // What the owner typed: the change for a change, the description for a plan from words.
  const said = view.source === "change" ? view.change : view.source === "words" ? view.brief : "";

  return (
    <section className="on-night min-h-[calc(100dvh-4rem)] bg-night text-paper">
      <div className="grid-night min-h-[inherit]">
        <div className="wrap grid gap-10 py-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14 lg:py-16">
          <div>
            <div className="relative overflow-hidden rounded-md border border-night-line bg-night-2">
              {view.hasImage ? (
                // The owner's upload, served by our own API.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/plans/${view.id}/image`} alt="Your photo" className="max-h-[34rem] min-h-48 w-full object-contain opacity-90" />
              ) : said ? (
                <blockquote className="flex min-h-64 flex-col justify-center px-7 py-12 sm:px-9">
                  <p className="note text-sand/70">{view.source === "change" ? "Your change" : "Your description"}</p>
                  <p className="display-sm mt-4 line-clamp-[10] text-2xl leading-snug">&ldquo;{said}&rdquo;</p>
                </blockquote>
              ) : (
                <div className="aspect-[4/5] w-full" />
              )}
              {["left-2 top-2 border-l border-t", "right-2 top-2 border-r border-t", "bottom-2 left-2 border-b border-l", "bottom-2 right-2 border-b border-r"].map((c) => (
                <span key={c} aria-hidden="true" className={`pointer-events-none absolute h-3 w-3 border-blaze ${c}`} />
              ))}
              {/* A measuring line sweeps the photo while the plan is being worked on. */}
              <span aria-hidden="true" className="scan pointer-events-none absolute inset-x-0 top-0 h-16" />
            </div>
            {view.hasImage && view.source === "change" && said ? (
              <p className="mt-4 border-l-2 border-blaze pl-4 leading-relaxed">
                <span className="note block text-sand/70">Your change</span>
                <span className="mt-1 block">&ldquo;{said}&rdquo;</span>
              </p>
            ) : null}
            <p className="note mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sand/80">
              <span>
                {tier.name} {view.source === "change" ? "change" : "plan"}
              </span>
              <span>{EFFORT_LABEL[tier.effort]} reasoning</span>
              <span>{view.credits} credits</span>
            </p>
            <p className="mt-5 flex gap-2.5 text-sm leading-relaxed text-sand">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              You can close this tab. The plan keeps going and will be waiting in your workshop. Typical wait for this tier: {tier.eta}.
            </p>
          </div>

          <div>
            <p className="note flex items-center gap-2.5 text-blaze" aria-live="polite">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-blaze" />
              Working · {clock(now - new Date(view.createdAt).getTime())}
              {p.round > 0 ? ` · round ${p.round} of ${p.rounds}` : ""}
            </p>
            <h1 className="display mt-5 text-[clamp(2.25rem,5vw,3.75rem)]">{headline(p.stage, p.round, view.source)}</h1>
            {p.subject ? (
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-sand">
                {view.source === "words" ? "It reads this as" : "It sees"} {p.subject}.
              </p>
            ) : null}

            <ol className="mt-9 grid gap-2 sm:grid-cols-4">
              {RAIL[view.source].map((label, i) => {
                const done = i < at;
                const on = i === at;
                return (
                  <li key={label} className="flex items-center gap-3 sm:block">
                    <span className={`block h-1 w-10 shrink-0 rounded-full sm:w-full ${done ? "bg-blaze" : on ? "rail-on bg-night-line" : "bg-night-line"}`} />
                    <span className={`note sm:mt-3 sm:block ${done || on ? "text-paper" : "text-sand/60"}`}>
                      {String(i + 1).padStart(2, "0")} {label}
                    </span>
                  </li>
                );
              })}
            </ol>

            {reports.length ? (
              <ul className="mt-9 grid gap-3 sm:grid-cols-2">
                {reports.map((r) => (
                  <Round key={r.round} r={r} />
                ))}
              </ul>
            ) : null}

            <div className="mt-9 rounded-lg border border-night-line bg-night-2/80 p-4">
              <p className="note text-sand/70">Shop log</p>
              <ul className="num mt-3 space-y-1.5 text-[0.8125rem] leading-relaxed">
                {log.length === 0 ? <li className="text-sand">Waiting for a free bench…</li> : null}
                {log.map((l, i) => (
                  <li key={`${l.at}-${i}`} className="flex gap-3">
                    <span className="shrink-0 text-sand/50">{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                    <span className={l.kind === "bad" ? "text-[#FF9A7A]" : l.kind === "good" ? "text-[#8FD6AA]" : "text-sand"}>{l.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Failed({ view }: { view: PlanView }) {
  const reports = [...view.progress.reports].sort((a, b) => a.round - b.round);
  const change = view.source === "change";
  const back = change && view.parentId ? parentHref(view.parentId) : null;
  return (
    <section className="wrap max-w-3xl py-16 md:py-24">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-fail-soft text-fail">
        <Alert className="h-7 w-7" />
      </span>
      <h1 className="display mt-6 text-[clamp(2.25rem,5vw,3.5rem)]">{change ? "That change did not make it." : "This one did not make it."}</h1>
      {change && view.change ? <p className="mt-5 border-l-2 border-line-2 pl-4 text-ink-2">&ldquo;{view.change}&rdquo;</p> : null}
      <p className="mt-5 text-lg leading-relaxed text-ink-2">{view.error ?? "The run ended without a plan."}</p>
      {view.refunded ? (
        <p className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-pass/30 bg-pass-soft/60 px-4 py-3 text-sm font-medium">
          <Check className="h-4 w-4 text-pass" /> Your {view.credits} credits are back in your workshop.
        </p>
      ) : null}
      <div className="mt-8 flex flex-wrap gap-3">
        {back ? (
          <>
            <Link href={`${back}#change`} className="btn btn-primary">
              Try a different change <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href={back} className="btn btn-ghost">
              Back to the plan
            </Link>
          </>
        ) : (
          <>
            <Link href={view.source === "words" ? "/studio?from=words" : "/studio"} className="btn btn-primary">
              {view.source === "words" ? "Describe it again" : change ? "Start a new plan" : "Try another photo"} <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/plans" className="btn btn-ghost">
              Browse free plans
            </Link>
          </>
        )}
      </div>
      {view.mine && reports.length ? (
        <div className="mt-12">
          <h2 className="note text-mute">What the engine found</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {reports.map((r) => (
              <Round key={r.round} r={r} dark={false} />
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-10 text-sm leading-relaxed text-mute">
        {change
          ? "The plan you started from is untouched. A smaller or more exact change often works: give a measurement, or name the part you mean."
          : view.source === "words"
            ? "More detail often helps: what the piece is, roughly how big, and the look you want. A photo of something similar works too."
            : "A clearer photo often helps: the whole piece in frame, from an angle, in decent light. Notes such as the size you want also give the designer more to work with."}
      </p>
    </section>
  );
}

/** One value in the before/after summary; a colour is shown as a swatch beside its code. */
function Fact({ text, color }: { text: string; color?: boolean }) {
  if (!color) return <>{text}</>;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full border border-line-2" style={{ background: text }} />
      <span className="num text-[0.8125rem]">{text}</span>
    </span>
  );
}

/** What a change did to the plan it was asked of, line by line. */
function BeforeAfter({ before, plan, change, parentId, demo }: { before: PlanFacts; plan: Plan; change: string; parentId: string | null; demo: boolean }) {
  const rows = compareFacts(before, factsOf(plan));
  const moved = rows.filter((r) => r.changed);
  return (
    <section className="no-print wrap mt-10" aria-label="What the change did">
      <div className="rounded-lg border border-line-2 bg-card">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-line p-5 sm:p-6">
          <div className="min-w-0">
            <p className="note text-blaze-deep">Before and after</p>
            <p className="display-sm mt-2 text-2xl leading-snug">&ldquo;{change}&rdquo;</p>
          </div>
          <p className="flex shrink-0 flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
            <a href="#change" className="link">
              Change it again
            </a>
            {parentId ? (
              <Link href={parentHref(parentId)} className="link">
                See the plan it came from
              </Link>
            ) : null}
          </p>
        </div>
        {moved.length ? (
          <>
            {/* Wide screens: a table. */}
            <table className="hidden w-full text-left text-sm sm:table">
              <thead>
                <tr className="note border-b border-line bg-paper-2/50 text-mute">
                  <th className="px-6 py-3 font-medium">&nbsp;</th>
                  <th className="px-4 py-3 font-medium">Before</th>
                  <th className="px-6 py-3 font-medium">After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.label} className={r.changed ? "" : "text-mute"}>
                    <th scope="row" className="whitespace-nowrap px-6 py-3 font-medium">
                      {r.label}
                    </th>
                    <td className="px-4 py-3">
                      <Fact text={r.before} color={r.color} />
                    </td>
                    <td className="px-6 py-3">
                      {r.changed ? (
                        <span className="inline-flex items-center gap-2 font-semibold text-ink">
                          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blaze" />
                          <Fact text={r.after} color={r.color} />
                        </span>
                      ) : (
                        "Same"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Phones: only what moved, one under the other, so the "after" is never off screen. */}
            <ul className="divide-y divide-line sm:hidden">
              {moved.map((r) => (
                <li key={r.label} className="px-5 py-3.5 text-sm">
                  <p className="note text-mute">{r.label}</p>
                  <p className="mt-1.5 text-mute">
                    <span className="sr-only">Before: </span>
                    <Fact text={r.before} color={r.color} />
                  </p>
                  <p className="mt-1 flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blaze" />
                    <span className="sr-only">After: </span>
                    <Fact text={r.after} color={r.color} />
                  </p>
                </li>
              ))}
              {moved.length < rows.length ? (
                <li className="px-5 py-3.5 text-sm text-mute">
                  Same as before:{" "}
                  {rows
                    .filter((r) => !r.changed)
                    .map((r) => r.label.toLowerCase())
                    .join(", ")}
                  .
                </li>
              ) : null}
            </ul>
          </>
        ) : (
          <p className="p-5 text-sm leading-relaxed text-ink-2 sm:p-6">
            {demo
              ? "Nothing changed: this site is in demo mode, which replays the same plan instead of applying a change."
              : "The size, wood, finish colour, part count and cost are the same as before. The change is in the details: see the cut list and build steps."}
          </p>
        )}
      </div>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="wrap py-16" aria-busy="true" aria-label="Loading plan">
      <div className="h-4 w-40 animate-pulse rounded bg-line" />
      <div className="mt-6 h-14 w-full max-w-xl animate-pulse rounded bg-line" />
      <div className="mt-10 h-80 w-full animate-pulse rounded-lg bg-line/70" />
    </div>
  );
}

export function PlanRunner({ id }: { id: string }) {
  const { refresh } = useMe();
  const [view, setView] = useState<PlanView | null>(null);
  const [missing, setMissing] = useState(false);
  const settled = useRef(false);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ac = new AbortController();
    const poll = async () => {
      let next = POLL_MS;
      try {
        const res = await fetch(`/api/plans/${id}`, { cache: "no-store", signal: ac.signal });
        if (!live) return;
        if (res.status === 404) {
          void res.body?.cancel();
          setMissing(true);
          return;
        }
        if (res.ok) {
          const v = (await res.json()) as PlanView;
          if (!live) return;
          setView(v);
          if (v.status !== "running") {
            // Credits may have moved (refund), so bring the header balance up to date once.
            if (!settled.current) {
              settled.current = true;
              void refresh();
            }
            return;
          }
        } else {
          void res.body?.cancel();
          next = 5000;
        }
      } catch {
        next = 5000;
      }
      if (live) timer = setTimeout(poll, document.hidden ? Math.max(next, 6000) : next);
    };
    void poll();
    return () => {
      live = false;
      ac.abort();
      clearTimeout(timer);
    };
  }, [id, refresh]);

  if (missing) {
    return (
      <section className="wrap max-w-3xl py-20 md:py-28">
        <p className="note text-blaze-deep">Plan not found</p>
        <h1 className="display mt-5 text-[clamp(2.25rem,5vw,3.5rem)]">Nothing on the bench here.</h1>
        <p className="mt-5 text-lg leading-relaxed text-ink-2">
          This plan is private, was deleted, or belongs to a workshop that is not open in this browser. If it is yours, open your workshop with its recovery key.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/account" className="btn btn-ink">
            Open my workshop
          </Link>
          <StartOwnButton label="Start a new plan" />
        </div>
      </section>
    );
  }
  if (!view) return <Skeleton />;
  if (view.status === "running") return <Running view={view} />;
  if (view.status === "failed" || !view.plan) return <Failed view={view} />;

  const reports = [...view.progress.reports].sort((a, b) => a.round - b.round);
  const caught = reports.filter((r) => !r.accepted).length;
  const changed = view.source === "change";
  return (
    <>
      <Booklet
        plan={view.plan}
        photoUrl={view.hasImage ? `/api/plans/${view.id}/image` : null}
        banner={
          <>
            {view.demo ? (
              <p className="mb-5 flex max-w-xl gap-2.5 rounded-lg border border-info/25 bg-info-soft/70 p-3 text-sm leading-relaxed text-ink-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                <span>
                  <span className="font-semibold">Demo run.</span>{" "}
                  {changed
                    ? "No model key is set on this site, so the change was not applied: this is the same plan again."
                    : `No model key is set on this site, so this is a library plan, not a design made from your ${view.source === "words" ? "description" : "photo"}.`}
                </span>
              </p>
            ) : null}
            {changed && view.change ? (
              <p className="mb-5 max-w-xl border-l-2 border-blaze pl-4 text-sm leading-relaxed text-ink-2">
                <span className="note block text-mute">
                  {view.parentId ? (
                    <>
                      Changed from{" "}
                      <Link href={parentHref(view.parentId)} className="link">
                        {view.parentId.startsWith("lib:") ? "a library plan" : "an earlier plan"}
                      </Link>
                    </>
                  ) : (
                    "Changed"
                  )}
                </span>
                <span className="mt-1 block">&ldquo;{view.change}&rdquo;</span>
              </p>
            ) : null}
            {view.source === "words" && view.brief ? (
              <p className="mb-5 max-w-xl border-l-2 border-blaze pl-4 text-sm leading-relaxed text-ink-2">
                <span className="note block text-mute">From your words</span>
                <span className="mt-1 line-clamp-3 block">&ldquo;{view.brief}&rdquo;</span>
              </p>
            ) : null}
          </>
        }
        lead={
          changed && view.mine && view.change && view.progress.before ? (
            <BeforeAfter before={view.progress.before} plan={view.plan} change={view.change} parentId={view.parentId} demo={view.demo} />
          ) : null
        }
        actions={
          <>
            <PrintButton />
            {view.mine ? (
              <a href="#change" className="btn btn-ghost">
                <Sliders className="h-4 w-4" /> Change this plan
              </a>
            ) : null}
            {view.mine ? <ShareToggle id={view.id} shared={view.isPublic} onChange={(isPublic) => setView((v) => (v ? { ...v, isPublic } : v))} /> : <StartOwnButton />}
          </>
        }
      />
      {view.mine ? (
        <div className="-mt-8">
          <ChangeBox target={{ kind: "plan", id: view.id }} tier={view.tier} />
        </div>
      ) : null}
      {view.mine && reports.length ? (
        <section className="no-print wrap pb-24 pt-12">
          <details className="group rounded-lg border border-line-2 bg-card">
            <summary className="flex list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="note text-mute">How this design got here</span>
                <span className="mt-1 block font-semibold">
                  {reports.length} {reports.length === 1 ? "draft" : "drafts"}
                  {caught ? `, ${caught} sent back by the engine before this one passed` : ", passed first time"}
                </span>
              </span>
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line-2 text-xl leading-none text-mute transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <ul className="grid gap-3 border-t border-line p-5 sm:grid-cols-2">
              {reports.map((r) => (
                <Round key={r.round} r={r} dark={false} />
              ))}
            </ul>
          </details>
        </section>
      ) : null}
    </>
  );
}
