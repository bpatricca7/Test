"use client";

import { useMemo, useState } from "react";
import { analyze } from "@/lib/physics/analyze";
import type { Check, Level } from "@/lib/physics/context";
import { MATERIALS, PLAYGROUND_DEFAULT, playgroundDesign, type PlaygroundParams, type ShelfMaterial } from "@/lib/samples/playground";
import { ScoreDial } from "./ScoreDial";
import { Viewer } from "./Viewer";
import { Alert, Check as CheckIcon, Rotate } from "./icons";

/**
 * The structural engine, running in the visitor's browser on a bookcase they
 * can change. Nothing here is scripted: every number comes from the same
 * `analyze` call a generated plan has to pass.
 */

const RANK: Record<Level, number> = { fail: 0, warn: 1, info: 2, pass: 3 };

/** "Shelf 1: will sag" and "Shelf 2: will sag" read as one finding. */
function grouped(checks: Check[]): { check: Check; count: number }[] {
  const out = new Map<string, { check: Check; count: number }>();
  for (const c of checks) {
    const key = `${c.level}|${c.title.includes(": ") ? c.title.slice(c.title.indexOf(": ") + 2) : c.title}`;
    const hit = out.get(key);
    if (hit) hit.count++;
    else out.set(key, { check: c, count: 1 });
  }
  return [...out.values()];
}

const BOOKS = [1.4, 2.2, 1.1, 1.8, 2.6, 1.3, 2.0, 1.6, 2.4, 1.2, 1.9, 2.3, 1.5, 2.1, 1.7, 2.5, 1.3, 2.0, 1.4, 2.2, 1.8, 1.2, 2.4, 1.6];
const BOOK_H = [8.6, 7.4, 9.2, 6.8, 8.0, 9.6, 7.0, 8.8, 7.6, 9.0, 6.6, 8.2, 9.4, 7.2, 8.4, 7.8, 9.0, 6.9, 8.7, 7.5, 9.3, 8.1, 7.1, 8.9];

/** One loaded shelf seen from the front, with its sag drawn larger than life. */
function SagProfile({ span, sag, level }: { span: number; sag: number; level: Level }) {
  const X = 25;
  const d = Math.min(9.5, sag * X);
  const y0 = 11.5;
  const shape = (t: number) => (16 / 5) * (t - 2 * t ** 3 + t ** 4);
  const at = (x: number) => y0 + d * shape(x / span);
  const pts = Array.from({ length: 41 }, (_, i) => (i / 40) * span);
  const top = pts.map((x) => `${x.toFixed(2)},${at(x).toFixed(2)}`).join(" ");
  const bottom = [...pts].reverse().map((x) => `${x.toFixed(2)},${(at(x) + 0.75).toFixed(2)}`).join(" ");
  const colour = level === "fail" ? "#FF7A52" : level === "warn" ? "#E0A63B" : "#E9E1CF";

  const books: { x: number; w: number; h: number }[] = [];
  let x = 0.6;
  for (let i = 0; x + BOOKS[i % BOOKS.length] < span - 0.6; i++) {
    const w = BOOKS[i % BOOKS.length];
    books.push({ x, w, h: BOOK_H[i % BOOK_H.length] });
    x += w + 0.12;
  }
  // The frame is as wide as the widest bookcase, so the shelf visibly grows with the slider.
  const FRAME = 52;
  return (
    <svg viewBox={`0 0 ${FRAME} 23`} className="w-full" role="img" aria-label={`Loaded shelf sagging ${sag.toFixed(2)} inches, drawn ${X} times larger`}>
      <g transform={`translate(${(FRAME - span) / 2} 0)`}>
        {books.map((b, i) => {
          const y = at(b.x + b.w / 2);
          return <rect key={i} x={b.x} y={y - b.h} width={b.w} height={b.h} fill="#29241D" stroke="#6B6354" strokeWidth="0.12" />;
        })}
        <line x1="0" y1={y0} x2={span} y2={y0} stroke="#6B6354" strokeWidth="0.12" strokeDasharray="0.6 0.6" />
        <polygon points={`${top} ${bottom}`} fill={colour} fillOpacity="0.22" stroke={colour} strokeWidth="0.22" strokeLinejoin="round" />
        <rect x="-1.5" y="0.5" width="1.5" height="22" fill="#29241D" stroke="#E9E1CF" strokeWidth="0.18" />
        <rect x={span} y="0.5" width="1.5" height="22" fill="#29241D" stroke="#E9E1CF" strokeWidth="0.18" />
      </g>
    </svg>
  );
}

export function Playground() {
  const [p, setP] = useState<PlaygroundParams>(PLAYGROUND_DEFAULT);
  const design = useMemo(() => playgroundDesign(p), [p]);
  const a = useMemo(() => analyze(design), [design]);

  const sagChecks = a.checks.filter((c) => c.id.startsWith("sag-"));
  const sagLevel = sagChecks.reduce<Level>((worst, c) => (RANK[c.level] < RANK[worst] ? c.level : worst), "pass");
  const problems = grouped(a.checks.filter((c) => c.level === "fail" || c.level === "warn").sort((x, y) => RANK[x.level] - RANK[y.level]));
  const focus = [...new Set(a.checks.filter((c) => c.level === "fail").flatMap((c) => c.parts ?? []))];
  const state: Level = a.counts.fail ? "fail" : a.counts.warn ? "warn" : "pass";
  const rack = a.checks.find((c) => c.id === "rack-0");
  const braced = rack?.title.startsWith("Braced");
  const m = a.metrics;

  const tiles = [
    { label: "Worst shelf sag", value: `${m.maxSag.toFixed(2)}″`, sub: "after years of books", level: sagLevel },
    { label: "Side to side", value: braced ? "Braced" : m.rackX ? `${(1 / m.rackX).toFixed(1)}×` : "–", sub: braced ? "back panel locks it square" : "reserve against a shove", level: rack?.level ?? "pass" },
    { label: "Tips over at", value: m.tipAngle != null ? `${Math.round(m.tipAngle)}°` : "–", sub: m.needsAnchor ? "wall strap added" : "of tilt", level: "pass" as Level },
    { label: "Weighs", value: `${Math.round(m.weight)} lb`, sub: `checked for ${Math.round(m.ratedLoad)} lb`, level: "pass" as Level },
  ];
  const valueTone = (l: Level) => (l === "fail" ? "text-[#FF7A52]" : l === "warn" ? "text-[#E0A63B]" : "text-paper");

  const set = (patch: Partial<PlaygroundParams>) => setP((v) => ({ ...v, ...patch }));
  const changed = p.width !== PLAYGROUND_DEFAULT.width || p.material !== PLAYGROUND_DEFAULT.material || p.back !== PLAYGROUND_DEFAULT.back;

  return (
    <div className="on-night overflow-hidden rounded-xl border border-night-line bg-night-2 text-paper">
      {/* Controls */}
      <div className="grid gap-x-8 gap-y-5 border-b border-night-line p-5 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_auto_auto_auto] lg:items-end">
        <label className="block">
          <span className="flex items-baseline justify-between">
            <span className="note text-sand">Width</span>
            <span className="num text-sm">{p.width} in.</span>
          </span>
          <input
            type="range"
            className="rule mt-3"
            min={24}
            max={48}
            step={2}
            value={p.width}
            onChange={(e) => set({ width: Number(e.target.value) })}
            aria-valuetext={`${p.width} inches`}
          />
        </label>

        <fieldset>
          <legend className="note text-sand">Shelves</legend>
          <div className="mt-2 flex rounded-md border border-night-line p-0.5">
            {(Object.keys(MATERIALS) as ShelfMaterial[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={p.material === id}
                title={MATERIALS[id].label}
                onClick={() => set({ material: id })}
                className={`h-9 flex-1 rounded px-3.5 text-sm font-medium transition-colors ${p.material === id ? "bg-paper text-ink" : "text-sand hover:text-paper"}`}
              >
                {MATERIALS[id].short}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="note text-sand">Back panel</legend>
          <div className="mt-2 flex rounded-md border border-night-line p-0.5">
            {[true, false].map((on) => (
              <button
                key={String(on)}
                type="button"
                aria-pressed={p.back === on}
                onClick={() => set({ back: on })}
                className={`h-9 flex-1 rounded px-3.5 text-sm font-medium transition-colors ${p.back === on ? "bg-paper text-ink" : "text-sand hover:text-paper"}`}
              >
                {on ? "On" : "Off"}
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          onClick={() => setP(PLAYGROUND_DEFAULT)}
          disabled={!changed}
          className="note inline-flex h-10 items-center gap-2 self-end rounded-md border border-night-line px-3 text-sand transition-colors hover:border-sand hover:text-paper disabled:opacity-40"
        >
          <Rotate className="h-3.5 w-3.5" /> Reset
        </button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Drawing */}
        <div className="grid-night relative border-b border-night-line lg:border-b-0 lg:border-r">
          <Viewer
            parts={design.parts}
            focus={focus}
            tone="dark"
            style="blueprint"
            yaw={30}
            pitch={16}
            controls={false}
            hint
            title="Test bookcase"
            className="aspect-[4/3] w-full lg:aspect-auto lg:h-[23rem]"
          />
          <div className="border-t border-night-line px-5 pb-5 pt-4">
            <p className="note mb-2 flex items-baseline justify-between text-sand">
              <span>One shelf, loaded with books</span>
              <span>sag drawn 25× larger</span>
            </p>
            <SagProfile span={p.width - 1.5} sag={m.maxSag} level={sagLevel} />
          </div>
        </div>

        {/* Verdict */}
        <div className="flex flex-col">
          <div className="flex items-center gap-5 border-b border-night-line p-5 sm:p-6" aria-live="polite">
            <ScoreDial score={a.score} tone={state === "pass" ? "pass" : state} />
            <div className="min-w-0">
              <p className="note text-sand">Engine verdict</p>
              <p className="display-sm mt-1.5 text-2xl">{a.verdict}</p>
              <p className="mt-1 text-sm text-sand">
                {a.counts.pass} checks passed
                {a.counts.fail ? ` · ${a.counts.fail} failed` : ""}
                {a.counts.warn ? ` · ${a.counts.warn} to watch` : ""}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-px border-b border-night-line bg-night-line">
            {tiles.map((t) => (
              <div key={t.label} className="bg-night-2 p-4 sm:p-5">
                <dt className="note text-sand">{t.label}</dt>
                <dd className={`num mt-1.5 whitespace-nowrap text-xl font-medium sm:text-2xl ${valueTone(t.level)}`}>{t.value}</dd>
                <dd className="mt-0.5 text-xs text-sand">{t.sub}</dd>
              </div>
            ))}
          </dl>

          <div className="flex-1 space-y-4 p-5 sm:p-6">
            {problems.length === 0 ? (
              <div className="flex gap-3">
                <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#5DBE86]" />
                <div>
                  <p className="font-semibold">Nothing to fix.</p>
                  <p className="mt-1 text-sm leading-relaxed text-sand">
                    Now make it wider, swap the shelves for MDF, or pull the back off, and watch what the engine says.
                  </p>
                </div>
              </div>
            ) : (
              problems.slice(0, 2).map(({ check: c, count }) => (
                <div key={c.id} className="flex gap-3">
                  <Alert className={`mt-0.5 h-5 w-5 shrink-0 ${c.level === "fail" ? "text-[#FF7A52]" : "text-[#E0A63B]"}`} />
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">
                      {c.title}
                      {count > 1 ? <span className="font-normal text-sand"> · and {count - 1} more like it</span> : null}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-sand">{c.detail}</p>
                    {c.fix ? (
                      <p className="mt-2 text-sm leading-relaxed">
                        <span className="note mr-2 text-blaze">Fix</span>
                        {c.fix}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {problems.length > 2 ? <p className="note text-sand">+ {problems.length - 2} more findings</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
