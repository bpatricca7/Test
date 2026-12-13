"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { resolvePart } from "@/lib/physics/geometry";
import type { Part } from "@/lib/plan/schema";
import { camera, renderScene, type RenderStyle } from "@/lib/render/iso";
import { SceneSvg } from "./SceneSvg";
import { Rotate } from "./icons";

/**
 * Interactive drawing: drag to turn the piece, slide to pull it apart.
 * It is the same projection the booklet prints, redrawn as SVG each frame, so
 * there is no 3D library to download and it stays sharp at any size.
 */

interface Props {
  parts: Part[];
  finish?: string;
  labels?: Record<string, string>;
  focus?: string[];
  tone?: "light" | "dark";
  /** Starting look. On dark surfaces "blueprint" replaces "line". */
  style?: RenderStyle;
  yaw?: number;
  pitch?: number;
  /** Slowly turn when idle. */
  spin?: boolean;
  /** Breathe between assembled and exploded when idle (hero). */
  breathe?: boolean;
  controls?: boolean;
  /** Show the "drag to turn" hint even without the control bar. */
  hint?: boolean;
  dims?: boolean;
  className?: string;
  title?: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function Viewer({
  parts,
  finish,
  labels,
  focus,
  tone = "light",
  style: initialStyle = "wood",
  yaw: yaw0 = 32,
  pitch: pitch0 = 22,
  spin = false,
  breathe = false,
  controls = true,
  hint = false,
  dims = false,
  className = "",
  title,
}: Props) {
  const [view, setView] = useState({ yaw: yaw0, pitch: pitch0, explode: 0 });
  const [style, setStyle] = useState<RenderStyle>(initialStyle);
  const [touched, setTouched] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const idle = useRef(true);

  const resolved = useMemo(() => parts.map(resolvePart), [parts]);
  const bounds = useMemo(() => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const p of resolved) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p.min[k]);
        max[k] = Math.max(max[k], p.max[k]);
      }
    }
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    return { centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] as [number, number, number], size, radius: Math.hypot(size[0], size[1], size[2]) / 2 };
  }, [resolved]);

  // Idle motion: a slow turn, and for the hero a breath between assembled and exploded.
  useEffect(() => {
    if (!spin && !breathe) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let visible = true;
    let last = performance.now();
    let t = 0;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0.05 });
    if (host.current) io.observe(host.current);
    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (visible && idle.current && !document.hidden) {
        t += dt;
        setView((v) => {
          const yaw = spin ? v.yaw + dt * 0.006 : v.yaw;
          let explode = v.explode;
          if (breathe) {
            // 9 s cycle: rest, pull apart, hold, come back together.
            const phase = (t % 9000) / 9000;
            const k = phase < 0.3 ? 0 : phase < 0.5 ? (phase - 0.3) / 0.2 : phase < 0.78 ? 1 : (1 - phase) / 0.22;
            explode = k * k * (3 - 2 * k) * 0.85;
          }
          return { ...v, yaw, explode };
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [spin, breathe]);

  const scene = useMemo(
    () =>
      renderScene(resolved, {
        yaw: view.yaw,
        pitch: view.pitch,
        explode: view.explode,
        style,
        finish,
        focus,
        labels,
        labelMode: labels && view.explode > 0.55 ? "groups" : "none",
        dims: dims && view.explode === 0,
      }),
    [resolved, view, style, finish, focus, labels, dims],
  );

  // Fixed framing, so the piece turns in place instead of the view chasing its outline.
  const frame = useMemo(() => {
    const { r, u } = camera(view.yaw, view.pitch);
    const c = bounds.centre;
    const lift = bounds.size[2] * 0.1 * view.explode;
    const cx = c[0] * r[0] + c[1] * r[1] + c[2] * r[2];
    const cy = -(c[0] * u[0] + c[1] * u[1] + (c[2] + lift) * u[2]);
    // Dimension callouts sit outside the piece, so leave them room.
    const half = bounds.radius * ((dims ? 1.34 : 1.12) + 0.95 * view.explode);
    return { viewBox: `${cx - half} ${cy - half} ${2 * half} ${2 * half}`, unit: (bounds.radius * 2.3) / 100 };
  }, [bounds, view, dims]);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
    idle.current = false;
    setTouched(true);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setView((v) => ({ ...v, yaw: d.yaw - (e.clientX - d.x) * 0.45, pitch: clamp(d.pitch + (e.clientY - d.y) * 0.3, 4, 78) }));
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 15 : 6;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step / 2], ArrowDown: [0, -step / 2] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    idle.current = false;
    setTouched(true);
    setView((v) => ({ ...v, yaw: v.yaw + m[0], pitch: clamp(v.pitch + m[1], 4, 78) }));
  };
  const reset = () => {
    idle.current = true;
    setView({ yaw: yaw0, pitch: pitch0, explode: 0 });
  };

  const dark = tone === "dark";
  const lineStyle: RenderStyle = dark ? "blueprint" : "line";
  return (
    <div className={`relative flex flex-col ${className}`}>
      <div
        ref={host}
        role="application"
        tabIndex={0}
        aria-label={`${title ?? "Furniture"}: interactive drawing. Drag or use the arrow keys to turn it.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        className="relative min-h-0 w-full flex-1 cursor-grab touch-pan-y select-none active:cursor-grabbing"
      >
        <SceneSvg scene={scene} tone={tone} viewBox={frame.viewBox} unit={frame.unit} className="absolute inset-0 h-full w-full" title={title} />
      </div>

      {controls ? (
        <div
          className={`no-print mx-3 mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-md border px-3 py-2 sm:gap-x-4 ${
            dark ? "on-night border-night-line bg-night-2 text-paper" : "border-line-2 bg-card"
          }`}
        >
          <div className={`flex rounded-full border p-0.5 ${dark ? "border-night-line" : "border-line-2"}`} role="group" aria-label="Drawing style">
            {(
              [
                ["wood", "Wood"],
                [lineStyle, "Line"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={style === id}
                onClick={() => setStyle(id)}
                className={`note h-7 rounded-full px-3 transition-colors ${
                  style === id ? (dark ? "bg-paper text-ink" : "bg-ink text-paper") : dark ? "text-sand hover:text-paper" : "text-mute hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex min-w-24 flex-1 items-center gap-3">
            <span className={`note ${dark ? "text-sand" : "text-mute"}`}>Explode</span>
            <input
              type="range"
              className="rule"
              min={0}
              max={100}
              value={Math.round(view.explode * 100)}
              onChange={(e) => {
                idle.current = false;
                setTouched(true);
                setView((v) => ({ ...v, explode: Number(e.target.value) / 100 }));
              }}
            />
          </label>
          <button
            type="button"
            onClick={reset}
            className={`grid h-8 w-8 place-items-center rounded-full border transition-colors ${dark ? "border-night-line hover:border-sand" : "border-line-2 hover:border-ink"}`}
            aria-label="Reset view"
          >
            <Rotate className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {!touched && (controls || hint) ? (
        <span className={`note no-print pointer-events-none absolute right-3 top-3 ${dark ? "text-sand" : "text-mute"}`}>Drag to turn</span>
      ) : null}
    </div>
  );
}
