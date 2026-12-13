"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from "react";
import { EFFORT_LABEL, LIMITS, TIERS, TIER_LIST, type TierId } from "@/lib/config";
import { titleCase } from "@/lib/plan/format";
import type { PlanCard } from "@/lib/types";
import { useMe } from "./MeProvider";
import { PlanList } from "./PlanList";
import { Alert, ArrowRight, Camera, Coin, Cross, Info, Pencil, Sliders, Upload } from "./icons";

/**
 * The studio: three ways to get a plan.
 *
 *   From a photo   one picture, a tier, optional notes
 *   From words     a description instead of a picture
 *   Change a plan  pick a finished plan and say what to change
 *
 * Photos are scaled down in the browser first, so a 12 MB phone picture
 * uploads in a second and never trips the size limit.
 */

const MAX_EDGE = 1600;

type Mode = "photo" | "words" | "change";

const MODES: { id: Mode; label: string; hint: string; icon: typeof Camera }[] = [
  { id: "photo", label: "From a photo", hint: "A listing, a showroom, a screenshot", icon: Camera },
  { id: "words", label: "From words", hint: "No photo? Describe the piece", icon: Pencil },
  { id: "change", label: "Change a plan", hint: "Longer, in oak, with a shelf", icon: Sliders },
];

const BRIEFS = [
  "A 48 in. entry bench with a slatted shoe shelf underneath, painted white.",
  "A low mid-century bookcase, about 60 in. wide with three shelves and tapered legs, in a walnut stain.",
  "A queen platform bed with a tall plank headboard in natural pine. I own a circular saw and a drill.",
];

/** Links elsewhere on the site can open a particular way in: /studio?from=words. */
const noStore = () => () => {};
const wayInUrl = () => new URLSearchParams(window.location.search).get("from");

interface Photo {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

async function prepare(file: Blob): Promise<Photo> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("no canvas");
  // Transparent PNGs get a white backdrop rather than turning black as JPEG.
  g.fillStyle = "#fff";
  g.fillRect(0, 0, width, height);
  g.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
  if (!blob) throw new Error("encode failed");
  return { blob, url: URL.createObjectURL(blob), width, height };
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <h2 className="note flex items-center gap-3 text-mute">
    <span className="num grid h-6 w-6 place-items-center rounded-full bg-ink text-[0.6875rem] text-paper">{n}</span>
    {children}
  </h2>
);

/** The visitor's finished plans, each a link straight to its change box. */
function PickPlan({ onStart }: { onStart: (mode: Mode) => void }) {
  const [plans, setPlans] = useState<PlanCard[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { plans?: PlanCard[] }) => live && setPlans((d.plans ?? []).filter((p) => p.status === "done")))
      .catch(() => live && setPlans([]));
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className="wrap max-w-4xl py-10 lg:py-14">
      <Step n={1}>Pick the plan to change</Step>
      <p className="mt-4 max-w-2xl leading-relaxed text-ink-2">
        Open a plan and tell the designer what to change: the size, the wood, the colour, an extra shelf. It reworks that design, the engine load-tests it
        again, and the result is a new plan. A change costs about half of a new plan ({TIER_LIST.map((t) => t.changeCredits).join(", ")} credits by tier).
      </p>

      {plans == null ? (
        <div className="mt-8 h-24 animate-pulse rounded-lg bg-line/60" aria-busy="true" aria-label="Loading your plans" />
      ) : plans.length ? (
        <ul className="card mt-8 divide-y divide-line rounded-lg border border-line-2">
          {plans.map((p) => (
            <li key={p.id}>
              <Link href={`/plan/${p.id}#change`} className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-paper-2/60">
                <span className="min-w-0">
                  <span className="display-sm block truncate text-xl">{p.title ?? "Untitled plan"}</span>
                  <span className="note mt-1 block text-mute">
                    {p.category ? `${titleCase(p.category)} · ` : ""}
                    {new Date(p.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    {p.source === "change" ? " · already changed once" : p.source === "words" ? " · from words" : " · from a photo"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
                  Change it <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-lg border border-dashed border-line-2 bg-card p-7">
          <p className="display-sm text-2xl">No finished plans in this workshop yet.</p>
          <p className="mt-2 max-w-xl leading-relaxed text-ink-2">Make one first, or take a free plan from the library and change that.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn btn-ink" onClick={() => onStart("photo")}>
              <Camera className="h-4 w-4" /> Start from a photo
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onStart("words")}>
              <Pencil className="h-4 w-4" /> Start from words
            </button>
          </div>
        </div>
      )}

      <p className="mt-8 leading-relaxed text-ink-2">
        Every plan in the{" "}
        <Link href="/plans" className="link font-semibold">
          free library
        </Link>{" "}
        can be changed the same way: open one and scroll to &ldquo;Change this plan&rdquo;.
      </p>
    </section>
  );
}

export function Studio() {
  const router = useRouter();
  const { me, open, refresh } = useMe();
  const asked = useSyncExternalStore(noStore, wayInUrl, () => null);
  const [picked, setPicked] = useState<Mode | null>(null);
  const mode: Mode = picked ?? (asked === "words" || asked === "change" ? asked : "photo");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [brief, setBrief] = useState("");
  const [tier, setTier] = useState<TierId>("standard");
  const [notes, setNotes] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; code?: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);

  const pick = (next: Mode) => {
    setPicked(next);
    setError(null);
  };

  const take = useCallback(async (file: Blob | null | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError({ text: "That file is not a photo. Use a JPEG, PNG or WebP." });
      return;
    }
    try {
      const next = await prepare(file);
      if (shown.current) URL.revokeObjectURL(shown.current);
      shown.current = next.url;
      setPhoto(next);
      setPicked("photo");
    } catch {
      setError({ text: "That photo could not be opened. Try saving it as a JPEG or PNG first." });
    }
  }, []);

  // Paste a screenshot straight in.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (item) {
        e.preventDefault();
        void take(item.getAsFile());
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [take]);

  useEffect(
    () => () => {
      if (shown.current) URL.revokeObjectURL(shown.current);
    },
    [],
  );

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files?.[0]);
  };

  const clear = () => {
    if (shown.current) URL.revokeObjectURL(shown.current);
    shown.current = null;
    setPhoto(null);
  };

  const words = mode === "words";
  const chosen = TIERS[tier];
  const credits = me?.credits ?? null;
  const isNew = me != null && credits == null;
  const starting = isNew ? me.freeCredits : credits;
  const short = starting != null && starting < chosen.credits;
  const described = brief.trim().length >= LIMITS.minBrief;
  const ready = words ? described : !!photo;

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
      if (account.credits < chosen.credits) {
        setError({ text: `A ${chosen.name} plan takes ${chosen.credits} credits and you have ${account.credits}.`, code: "credits" });
        return;
      }
      const form = new FormData();
      form.set("tier", tier);
      if (words) {
        form.set("mode", "words");
        form.set("brief", brief.trim());
      } else if (photo) {
        form.set("image", photo.blob, "photo.jpg");
        form.set("notes", notes.trim());
      }
      const res = await fetch("/api/generate", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string; code?: string };
      if (!res.ok || !data.id) {
        setError({ text: data.error ?? "Something went wrong starting the plan. Nothing was charged; please try again.", code: data.code });
        void refresh();
        return;
      }
      void refresh();
      router.push(`/plan/${data.id}`);
    } catch {
      setError({ text: words ? "The request did not go through. Check your connection and try again." : "The upload did not go through. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="border-b border-line-2 bg-paper-2/60">
        <div className="grid-paper">
          <div className="wrap pb-8 pt-12 md:pt-16">
            <p className="note text-blaze-deep">Studio</p>
            <h1 className="display mt-4 text-[clamp(2.5rem,6vw,4.25rem)]">What are we building?</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">
              Start from a photo, describe the piece in words, or change a plan you already have. Hewn does the rest.
            </p>

            <div role="tablist" aria-label="How to start" className="mt-9 grid gap-2.5 sm:grid-cols-3">
              {MODES.map((m) => {
                const on = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    id={`way-${m.id}`}
                    aria-selected={on}
                    aria-controls="way-panel"
                    onClick={() => pick(m.id)}
                    className={`flex items-center gap-3.5 rounded-lg border-2 px-4 py-3.5 text-left transition-colors ${
                      on ? "border-ink bg-card shadow-[3px_4px_0_0_var(--color-ink)]" : "border-line-2 bg-card/60 hover:border-mute"
                    }`}
                  >
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${on ? "bg-blaze text-ink" : "bg-paper-2 text-ink-2"}`}>
                      <m.icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{m.label}</span>
                      <span className="block truncate text-sm text-mute">{m.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <div id="way-panel" role="tabpanel" aria-labelledby={`way-${mode}`}>
        {mode === "change" ? (
          <PickPlan onStart={pick} />
        ) : (
          <section className="wrap grid gap-8 py-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12 lg:py-14">
            {words ? (
              /* ── Description ── */
              <div>
                <Step n={1}>The piece, in your words</Step>
                <label className="mt-4 block">
                  <span className="sr-only">Describe the furniture</span>
                  <textarea
                    className="field min-h-56 resize-y text-base leading-relaxed"
                    maxLength={LIMITS.maxBrief}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="A 60 in. farmhouse dining bench with X-braced legs and a chunky top, stained dark walnut. I have a circular saw, a drill and a pocket-hole jig."
                  />
                  <span className="num mt-1.5 block text-right text-xs text-mute">
                    {brief.length}/{LIMITS.maxBrief}
                  </span>
                </label>

                <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm text-mute sm:grid-cols-3">
                  <li>Say what it is</li>
                  <li>Give a size if you have one</li>
                  <li>Name the wood, colour or style</li>
                </ul>

                <p className="note mt-8 text-mute">Or start from one of these</p>
                <ul className="mt-3 space-y-2">
                  {BRIEFS.map((b) => (
                    <li key={b}>
                      <button
                        type="button"
                        className="w-full rounded-md border border-line-2 bg-card px-4 py-3 text-left text-sm leading-relaxed transition-colors hover:border-ink"
                        onClick={() => setBrief(b)}
                      >
                        {b}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              /* ── Photo ── */
              <div>
                <Step n={1}>The photo</Step>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(true);
                  }}
                  onDragLeave={() => setOver(false)}
                  onDrop={onDrop}
                  className={`grid-paper relative mt-4 overflow-hidden rounded-lg border-2 border-dashed transition-colors ${
                    over ? "border-blaze bg-blaze-soft/50" : photo ? "border-line-2 bg-card" : "border-line-2 bg-card hover:border-mute"
                  }`}
                >
                  {photo ? (
                    <div className="relative">
                      {/* A local object URL: there is nothing for next/image to optimise. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.url} alt="The photo you added" className="mx-auto max-h-[30rem] w-full object-contain" />
                      {["left-3 top-3 border-l-2 border-t-2", "right-3 top-3 border-r-2 border-t-2", "bottom-3 left-3 border-b-2 border-l-2", "bottom-3 right-3 border-b-2 border-r-2"].map((c) => (
                        <span key={c} aria-hidden="true" className={`pointer-events-none absolute h-4 w-4 border-blaze ${c}`} />
                      ))}
                      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3">
                        <span className="chip bg-card/95">
                          {photo.width} × {photo.height} px
                        </span>
                        <span className="flex gap-2">
                          <button type="button" className="btn btn-sm btn-ghost bg-card/95" onClick={() => fileInput.current?.click()}>
                            Replace
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost bg-card/95" onClick={clear} aria-label="Remove photo">
                            <Cross className="h-4 w-4" />
                          </button>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-[22rem] flex-col items-center justify-center px-6 py-12 text-center">
                      <span className="grid h-14 w-14 place-items-center rounded-full bg-ink text-paper">
                        <Upload className="h-6 w-6" />
                      </span>
                      <p className="display-sm mt-5 text-2xl">Drop a photo here</p>
                      <p className="mt-2 text-sm text-mute">or paste a screenshot with Ctrl/⌘ + V</p>
                      <div className="mt-6 flex flex-wrap justify-center gap-3">
                        <button type="button" className="btn btn-ink" onClick={() => fileInput.current?.click()}>
                          Choose a photo
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => cameraInput.current?.click()}>
                          <Camera className="h-4 w-4" /> Take one
                        </button>
                      </div>
                    </div>
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    className="sr-only"
                    tabIndex={-1}
                    aria-label="Choose a photo"
                    onChange={(e) => {
                      void take(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={cameraInput}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    tabIndex={-1}
                    aria-label="Take a photo"
                    onChange={(e) => {
                      void take(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>

                <ul className="mt-4 grid gap-x-6 gap-y-1.5 text-sm text-mute sm:grid-cols-3">
                  <li>Whole piece in frame</li>
                  <li>Angled view beats head-on</li>
                  <li>One piece per photo</li>
                </ul>
              </div>
            )}

            {/* ── Settings ── */}
            <div>
              <Step n={2}>How hard should the designer think?</Step>
              <div role="radiogroup" aria-label="Plan tier" className="mt-4 space-y-3">
                {TIER_LIST.map((t) => {
                  const on = tier === t.id;
                  return (
                    <label
                      key={t.id}
                      className={`flex cursor-pointer items-start gap-4 rounded-lg border-2 bg-card p-4 transition-colors ${on ? "border-ink" : "border-line hover:border-line-2"}`}
                    >
                      <input type="radio" name="tier" value={t.id} checked={on} onChange={() => setTier(t.id)} className="sr-only" />
                      <span aria-hidden="true" className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-ink" : "border-line-2"}`}>
                        {on ? <span className="h-2.5 w-2.5 rounded-full bg-blaze" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="display-sm text-xl">{t.name}</span>
                          <span className="num text-sm">
                            <span className="font-semibold">{t.credits}</span> <span className="text-mute">credits</span>
                          </span>
                        </span>
                        <span className="mt-1 block text-sm leading-relaxed text-ink-2">{t.blurb}</span>
                        <span className="note mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-mute">
                          <span>{EFFORT_LABEL[t.effort]} reasoning</span>
                          <span>Up to {t.rounds} rounds</span>
                          <span>{t.eta}</span>
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>

              {words ? null : (
                <>
                  <div className="mt-9">
                    <Step n={3}>
                      Anything it should know? <span className="normal-case tracking-normal">(optional)</span>
                    </Step>
                  </div>
                  <label className="mt-4 block">
                    <span className="sr-only">Notes for the designer</span>
                    <textarea
                      className="field min-h-28 resize-y"
                      maxLength={LIMITS.maxNotes}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Make it 60 in. wide. Pine, painted white. I only have a circular saw and a drill."
                    />
                    <span className="num mt-1.5 block text-right text-xs text-mute">
                      {notes.length}/{LIMITS.maxNotes}
                    </span>
                  </label>
                </>
              )}

              <div className="mt-6 rounded-lg border border-line-2 bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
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
                      {chosen.name} takes {chosen.credits} credits.{" "}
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
                    {busy ? "Starting…" : ready ? `Design my plan · ${chosen.credits} credits` : words ? "Describe the piece to start" : "Add a photo to start"}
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
                  If the design cannot pass the structural checks, or the {words ? "description" : "photo"} is not furniture, your credits come straight back.
                </p>
              </div>

              {me?.demo ? (
                <p className="mt-4 flex gap-2.5 rounded-lg border border-info/25 bg-info-soft/60 p-4 text-sm leading-relaxed text-ink-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                  <span>
                    <span className="font-semibold">Demo mode.</span> No model key is set on this site, so a run replays a plan from the library (first draft,
                    engine feedback, fix) instead of designing from your {words ? "description" : "photo"}.
                  </span>
                </p>
              ) : null}
            </div>
          </section>
        )}
      </div>

      {mode === "change" ? null : (
        <section className="wrap pb-20">
          <PlanList heading="Your plans" />
        </section>
      )}
    </>
  );
}
