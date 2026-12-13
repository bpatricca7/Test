"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { LedgerEntry } from "@/lib/types";
import { useMe } from "./MeProvider";
import { PlanList } from "./PlanList";
import { Alert, ArrowRight, Check, Coin, Copy } from "./icons";

/** The visitor's workshop: balance, recovery key, credit history and plans. */

const REASONS: Record<string, string> = {
  welcome: "Starter credits",
  plan: "Plan started",
  change: "Plan changed",
  refund: "Returned: plan did not finish",
  purchase: "Credit pack",
  demo: "Demo credits",
};

function Restore({ onDone }: { onDone: () => void }) {
  const { refresh } = useMe();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: key.trim() }) });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "That key did not work.");
        return;
      }
      setKey("");
      await refresh();
      onDone();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-6">
      <h2 className="display-sm text-2xl">Open a workshop from another device</h2>
      <p className="mt-2 text-sm leading-relaxed text-mute">Paste its recovery key. This browser will switch to that workshop, with its credits and plans.</p>
      <label className="mt-5 block">
        <span className="note text-mute">Recovery key</span>
        <input
          className="field num mt-2"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste the key here"
        />
      </label>
      <div aria-live="polite">
        {error ? (
          <p className="mt-3 flex gap-2 text-sm text-fail">
            <Alert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </p>
        ) : null}
      </div>
      <button type="submit" className="btn btn-ink mt-5" disabled={!key.trim() || busy}>
        {busy ? "Opening…" : "Open workshop"}
      </button>
    </form>
  );
}

export function Workshop() {
  const { me, refresh } = useMe();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [paid, setPaid] = useState(false);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [version, setVersion] = useState(0);

  // Back from checkout: the payment webhook can land a moment after the redirect.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("purchase")) return;
    window.history.replaceState(null, "", "/account");
    const timers = [0, 2500, 6000, 12000].map((ms) =>
      setTimeout(() => {
        if (ms === 0) setPaid(true);
        void refresh();
        setVersion((v) => v + 1);
      }, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [refresh]);

  useEffect(() => {
    let live = true;
    fetch("/api/ledger", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { entries?: LedgerEntry[] }) => live && setLedger(d.entries ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [me?.credits, version]);

  const has = me?.credits != null;
  const key = me?.recoveryKey ?? "";

  return (
    <>
      <section className="border-b border-line-2 bg-paper-2/60">
        <div className="grid-paper">
          <div className="wrap py-12 md:py-16">
            <p className="note text-blaze-deep">Workshop</p>
            <h1 className="display mt-4 text-[clamp(2.5rem,6vw,4.25rem)]">Your workshop</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">Credits, plans and the key that lets you pick them up on another device.</p>
          </div>
        </div>
      </section>

      <section className="wrap space-y-8 py-10 lg:py-14">
        {paid ? (
          <p className="flex gap-2.5 rounded-lg border border-pass/30 bg-pass-soft/60 p-4 text-sm leading-relaxed">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" />
            Payment received. Thank you. Your credits appear here within a few seconds.
          </p>
        ) : null}

        {me == null ? (
          <div className="h-48 animate-pulse rounded-lg bg-line/70" aria-busy="true" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="on-night flex flex-col justify-between rounded-lg bg-night p-7 text-paper">
              <div>
                <p className="note flex items-center gap-2 text-sand">
                  <Coin className="h-4 w-4 text-blaze" /> Balance
                </p>
                <p className="mt-4 flex items-baseline gap-3">
                  <span className="num text-6xl font-medium tracking-tight">{has ? me.credits : 0}</span>
                  <span className="text-sand">credits</span>
                </p>
                {!has ? (
                  <p className="mt-3 max-w-sm text-sm leading-relaxed text-sand">
                    No workshop in this browser yet.{me.freeCredits > 0 ? ` Start your first plan and ${me.freeCredits} free credits are added.` : ""}
                  </p>
                ) : null}
              </div>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/studio" className="btn btn-primary">
                  Start a plan <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/pricing" className="btn btn-ghost">
                  Get credits
                </Link>
              </div>
            </div>

            {has ? (
              <div className="card p-6">
                <h2 className="display-sm text-2xl">Recovery key</h2>
                <p className="mt-2 text-sm leading-relaxed text-mute">
                  There is no password. This key is the only way to open your workshop on another device or after clearing your browser, so keep a copy
                  somewhere safe and do not share it.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <code className="num min-w-0 flex-1 basis-60 truncate rounded border border-line-2 bg-paper px-3 py-2.5 text-sm">
                    {shown ? key : "•".repeat(Math.min(36, key.length))}
                  </code>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShown((v) => !v)} aria-pressed={shown}>
                    {shown ? "Hide" : "Show"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ink"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(key);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2200);
                      } catch {
                        setShown(true);
                      }
                    }}
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>
            ) : (
              <Restore onDone={() => setVersion((v) => v + 1)} />
            )}
          </div>
        )}

        <PlanList
          key={`plans-${version}-${me?.recoveryKey ?? ""}`}
          heading="Plans"
          allowDelete
          empty={
            has ? (
              <div className="card grid-paper flex flex-col items-start gap-4 p-8">
                <p className="display-sm text-2xl">No plans yet.</p>
                <p className="max-w-md text-mute">Upload a photo of a piece you like and the first one will show up here.</p>
                <Link href="/studio" className="btn btn-ink">
                  Start from a photo <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : null
          }
        />

        {has && ledger.length ? (
          <div>
            <div className="flex items-center gap-4">
              <h2 className="note text-mute">Credit history</h2>
              <span className="h-px flex-1 bg-line-2" />
            </div>
            <ul className="card mt-5 divide-y divide-line">
              {ledger.map((e, i) => (
                <li key={i} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                  <span className="min-w-0">
                    {e.planId && (e.reason === "plan" || e.reason === "change") ? (
                      <Link href={`/plan/${e.planId}`} className="link">
                        {REASONS[e.reason]}
                      </Link>
                    ) : (
                      (REASONS[e.reason] ?? "Adjustment")
                    )}
                    <span className="num ml-3 text-xs text-mute">
                      {new Date(e.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                  </span>
                  <span className={`num shrink-0 font-semibold ${e.delta > 0 ? "text-pass" : "text-ink"}`}>
                    {e.delta > 0 ? "+" : "−"}
                    {Math.abs(e.delta)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {has ? <Restore onDone={() => setVersion((v) => v + 1)} /> : null}
      </section>
    </>
  );
}
