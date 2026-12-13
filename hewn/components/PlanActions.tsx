"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Copy, Printer, Share } from "./icons";

/** Print (or save as PDF) the booklet on screen. */
export function PrintButton() {
  return (
    <button type="button" className="btn btn-ink" onClick={() => window.print()}>
      <Printer className="h-4 w-4" /> Print or save PDF
    </button>
  );
}

/** Copy a link to the clipboard, with a visible confirmation. */
export function CopyLinkButton({ url, label = "Copy link" }: { url?: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url ?? window.location.href);
          setDone(true);
          setTimeout(() => setDone(false), 2200);
        } catch {
          // Clipboard access can be refused; the address bar still has the link.
        }
      }}
    >
      {done ? <Check className="h-4 w-4 text-pass" /> : <Copy className="h-4 w-4" />}
      <span aria-live="polite">{done ? "Link copied" : label}</span>
    </button>
  );
}

/** Owner control: make the plan viewable by anyone with the link, then copy it. */
export function ShareToggle({ id, shared, onChange }: { id: string; shared: boolean; onChange: (shared: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const set = async (next: boolean) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ isPublic: next }) });
      if (res.ok) {
        onChange(next);
        if (next) {
          await navigator.clipboard.writeText(window.location.href).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 2600);
        }
      }
    } finally {
      setBusy(false);
    }
  };
  if (!shared) {
    return (
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => set(true)}>
        <Share className="h-4 w-4" /> Share plan
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <CopyLinkButton label={copied ? "Link copied" : "Copy share link"} />
      <button type="button" className="text-sm text-mute underline underline-offset-4 hover:text-ink" disabled={busy} onClick={() => set(false)}>
        Stop sharing
      </button>
    </span>
  );
}

export function StartOwnButton({ label = "Make one from your photo" }: { label?: string }) {
  return (
    <Link href="/studio" className="btn btn-primary">
      {label} <ArrowRight className="h-4 w-4" />
    </Link>
  );
}
