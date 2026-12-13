"use client";

import { useState } from "react";
import { PACKS, TIERS, dollars } from "@/lib/config";
import { useMe } from "./MeProvider";
import { Alert, ArrowRight, Check } from "./icons";

/** Credit packs with buy buttons. Checkout happens on Stripe's page; credits land when the payment clears. */
export function BuyPacks() {
  const { me, refresh } = useMe();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "good" | "bad"; text: string } | null>(null);

  const buy = async (pack: string) => {
    setBusy(pack);
    setNote(null);
    try {
      const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pack }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; granted?: number; error?: string };
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      if (data.granted) {
        await refresh();
        setNote({ kind: "good", text: `Demo mode: ${data.granted} play credits added to your workshop. No card was charged.` });
      } else {
        setNote({ kind: "bad", text: data.error ?? "The payment page could not be opened. Please try again." });
      }
    } catch {
      setNote({ kind: "bad", text: "The payment page could not be opened. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  };

  const demoPlay = me?.demo && !me.payments;

  return (
    <div>
      <div className="grid gap-6 md:grid-cols-3">
        {PACKS.map((p) => (
          <div key={p.id} className={`sheet relative flex flex-col p-6 ${p.featured ? "border-2 border-ink" : ""}`}>
            {p.featured ? <span className="chip absolute -top-3 left-6 border-transparent bg-blaze font-semibold text-ink">Our pick</span> : null}
            <h3 className="display-sm text-2xl">{p.name}</h3>
            <p className="mt-5 flex items-baseline gap-2">
              <span className="num text-5xl font-medium tracking-tight">{dollars(p.price)}</span>
              <span className="text-mute">one time</span>
            </p>
            <p className="mt-3 text-lg">
              <span className="num font-semibold">{p.credits}</span> credits
              <span className="num ml-2 text-sm text-mute">{dollars(Math.round(p.price / p.credits))} each</span>
            </p>
            <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm text-ink-2">
              <li className="flex gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" />
                {p.note}
              </li>
              <li className="flex gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" />
                About {dollars(Math.round((p.price / p.credits) * TIERS.standard.credits))} per Standard plan
              </li>
              <li className="flex gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" />
                Credits never expire
              </li>
            </ul>
            <button type="button" className={`btn mt-7 w-full ${p.featured ? "btn-primary" : "btn-ink"}`} disabled={busy != null} onClick={() => buy(p.id)}>
              {busy === p.id ? "Opening…" : demoPlay ? `Add ${p.credits} demo credits` : `Buy ${p.credits} credits`}
              {busy === p.id ? null : <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        ))}
      </div>

      <div aria-live="polite">
        {note ? (
          <p
            className={`mt-6 flex gap-2.5 rounded-lg border p-4 text-sm leading-relaxed ${
              note.kind === "good" ? "border-pass/30 bg-pass-soft/60" : "border-fail/30 bg-fail-soft/60"
            }`}
          >
            {note.kind === "good" ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-pass" /> : <Alert className="mt-0.5 h-4 w-4 shrink-0 text-fail" />}
            {note.text}
          </p>
        ) : null}
      </div>

      <p className="mt-6 text-sm text-mute">
        {demoPlay
          ? "This site is running in demo mode without card payments, so packs add free play credits."
          : "Secure checkout by Stripe. Hewn never sees your card number. Prices in US dollars; tax may be added at checkout."}
      </p>
    </div>
  );
}
