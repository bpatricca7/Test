"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { LIMITS, TIERS, TIER_LIST, type TierId } from "@/lib/config";
import { useMe } from "./MeProvider";
import { Alert, ArrowRight, Coin, Info, Sliders } from "./icons";

/**
 * "Change this plan": one sentence in, a reworked and re-tested plan out.
 * Works on a plan in the visitor's workshop and on a plan from the library.
 * The plan it is asked of is never altered; the change arrives as a new plan.
 */

export type ChangeTarget = { kind: "plan"; id: string } | { kind: "library"; slug: string };

const IDEAS = ["Make it 12 in. longer", "Use oak instead", "Add a lower shelf", "Paint it white"];

export function ChangeBox({ target, tier: startTier = "standard" }: { target: ChangeTarget; tier?: TierId }) {
  const router = useRouter();
  const { me, open, refresh } = useMe();
  const [change, setChange] = useState("");
  const [tier, setTier] = useState<TierId>(startTier);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; code?: string } | null>(null);
  const box = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();

  // Arriving on "#change" from the studio or the plan's own button: the box is
  // rendered after the page loads, so the browser's own jump has nothing to land on.
  useEffect(() => {
    if (window.location.hash !== "#change") return;
    box.current?.scrollIntoView({ block: "start", behavior: "instant" });
    field.current?.focus({ preventScroll: true });
  }, []);

  const chosen = TIERS[tier];
  const cost = chosen.changeCredits;
  const credits = me?.credits ?? null;
  const isNew = me != null && credits == null;
  const starting = isNew ? me.freeCredits : credits;
  const short = starting != null && starting < cost;
  const ready = change.trim().length >= LIMITS.minChange;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const account = await open();
      if (!account || account.credits == null) {
        setError({ text: "Your workshop could not be opened. Check that cookies are allowed for this site, then try again." });
        return;
      }
      if (account.credits < cost) {
        setError({ text: `A ${chosen.name} change takes ${cost} credits and you have ${account.credits}.`, code: "credits" });
        return;
      }
      const url = target.kind === "plan" ? `/api/plans/${target.id}/change` : `/api/library/${target.slug}/change`;
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ change: change.trim(), tier }) });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string; code?: string };
      void refresh();
      if (!res.ok || !data.id) {
        setError({ text: data.error ?? "Something went wrong starting the change. Nothing was charged; please try again.", code: data.code });
        return;
      }
      router.push(`/plan/${data.id}`);
    } catch {
      setError({ text: "The request did not go through. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section ref={box} id="change" className="no-print scroll-mt-20 border-y border-line-2 bg-paper-2/60">
      <div className="grid-paper">
        <div className="wrap grid gap-8 py-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:py-16">
          <div>
            <p className="note flex items-center gap-2.5 text-blaze-deep">
              <Sliders className="h-4 w-4" /> Change this plan
            </p>
            <h2 className="display-sm mt-4 text-3xl sm:text-4xl">Want it a little different?</h2>
            <p className="mt-4 max-w-md leading-relaxed text-ink-2">
              Say what to change. The designer reworks this exact design, the engine load-tests it again, and you get a new booklet with its own cut list and
              shopping list. {target.kind === "plan" ? "This plan stays in your workshop as it is." : "The library plan stays free to use as it is."}
            </p>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-mute">
              Exact requests work best: give a measurement, or name the part you mean. A changed plan can be changed again.
            </p>
            <p className="note mt-7 text-mute">Try</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {IDEAS.map((idea) => (
                <li key={idea}>
                  <button
                    type="button"
                    className="rounded-full border border-line-2 bg-card px-3.5 py-1.5 text-sm transition-colors hover:border-ink"
                    onClick={() => {
                      setChange(idea);
                      field.current?.focus();
                    }}
                  >
                    {idea}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-line-2 bg-card p-5 sm:p-6">
            <label htmlFor={fieldId} className="note text-mute">
              What should change?
            </label>
            <textarea
              id={fieldId}
              ref={field}
              className="field mt-3 min-h-24 resize-y"
              maxLength={LIMITS.maxChange}
              value={change}
              onChange={(e) => setChange(e.target.value)}
              placeholder="Make it 12 in. longer and swap the pine for oak."
            />

            <div role="radiogroup" aria-label="How hard should the designer think?" className="mt-4 grid gap-2 sm:grid-cols-3">
              {TIER_LIST.map((t) => {
                const on = tier === t.id;
                return (
                  <label
                    key={t.id}
                    className={`flex cursor-pointer items-baseline justify-between gap-2 rounded-md border-2 px-3.5 py-2.5 transition-colors ${on ? "border-ink bg-paper" : "border-line hover:border-line-2"}`}
                  >
                    <input type="radio" name={`${fieldId}-tier`} value={t.id} checked={on} onChange={() => setTier(t.id)} className="sr-only" />
                    <span className="font-semibold">{t.name}</span>
                    <span className="num text-xs text-mute">{t.changeCredits} credits</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="flex items-center gap-2.5 text-sm">
                <Coin className="h-5 w-5 text-blaze-deep" />
                {me == null ? (
                  <span className="text-mute">Checking your workshop…</span>
                ) : isNew ? (
                  me.freeCredits > 0 ? (
                    <span>
                      Your first <span className="num font-semibold">{me.freeCredits}</span> credits are free
                    </span>
                  ) : (
                    <span>You have no credits yet</span>
                  )
                ) : (
                  <span>
                    You have <span className="num font-semibold">{credits}</span> credits
                  </span>
                )}
              </p>
              <Link href="/pricing" className="link text-sm font-semibold">
                Get credits
              </Link>
            </div>

            {short ? (
              <p className="mt-4 flex gap-2.5 rounded border border-warn/30 bg-warn-soft/60 p-3 text-sm leading-relaxed">
                <Alert className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                <span>
                  A {chosen.name} change takes {cost} credits.{" "}
                  <Link href="/pricing" className="link font-semibold">
                    Add credits
                  </Link>{" "}
                  or pick a lighter tier.
                </span>
              </p>
            ) : null}

            {short ? (
              <Link href="/pricing" className="btn btn-primary btn-lg mt-5 w-full">
                Get credits to continue <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button type="button" className="btn btn-primary btn-lg mt-5 w-full" disabled={!ready || busy} onClick={submit}>
                {busy ? "Starting…" : ready ? `Change it · ${cost} credits` : "Say what to change"}
                {!busy && ready ? <ArrowRight className="h-4 w-4" /> : null}
              </button>
            )}

            <div aria-live="polite">
              {error ? (
                <p className="mt-4 flex gap-2.5 rounded border border-fail/30 bg-fail-soft/60 p-3 text-sm leading-relaxed">
                  <Alert className="mt-0.5 h-4 w-4 shrink-0 text-fail" />
                  <span>
                    {error.text}{" "}
                    {error.code === "credits" ? (
                      <Link href="/pricing" className="link font-semibold">
                        Get credits
                      </Link>
                    ) : null}
                  </span>
                </p>
              ) : null}
            </div>

            <p className="mt-4 text-xs leading-relaxed text-mute">
              If the changed design cannot pass the structural checks, or the change cannot be built in wood, your credits come straight back.
            </p>

            {me?.demo ? (
              <p className="mt-4 flex gap-2.5 rounded border border-info/25 bg-info-soft/60 p-3 text-sm leading-relaxed text-ink-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                <span>
                  <span className="font-semibold">Demo mode.</span> No model key is set on this site, so a change is not applied: the run replays this same plan.
                </span>
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
