import type { Scene } from "@/lib/render/iso";

/**
 * Draws a rendered scene as inline SVG. Works in server and client components,
 * so gallery drawings ship as static markup and the same code animates in the
 * interactive viewer.
 */

const f = (n: number) => Math.round(n * 100) / 100;

export function SceneSvg({
  scene,
  tone = "light",
  viewBox,
  unit,
  className,
  title,
}: {
  scene: Scene;
  /** "dark" flips annotation colours for use on night surfaces. */
  tone?: "light" | "dark";
  /** Override the scene's own framing (the viewer keeps it fixed while the piece turns). */
  viewBox?: string;
  unit?: number;
  className?: string;
  title?: string;
}) {
  const u = unit ?? scene.unit;
  const ink = tone === "dark" ? "#EFE8D8" : "#17140F";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox ?? scene.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      role="img"
      aria-label={title ?? "Furniture drawing"}
    >
      {title ? <title>{title}</title> : null}
      {scene.ground ? <path d={scene.ground} fill={tone === "dark" ? "#000" : "#17140F"} opacity={tone === "dark" ? 0.35 : 0.07} /> : null}
      {scene.items.map((it, i) =>
        it.t === "p" ? (
          <path key={i} d={it.d} fill={it.fill} stroke={it.stroke} strokeWidth={f(it.sw * u * 0.42)} strokeLinejoin="round" />
        ) : (
          <path
            key={i}
            d={it.d}
            fill="none"
            stroke={it.stroke}
            strokeWidth={f(it.sw * u * 0.42)}
            opacity={it.op}
            strokeLinecap="round"
            strokeDasharray={
              it.dash
                ? it.dash
                    .split(" ")
                    .map((x) => f(Number(x) * u * 0.42))
                    .join(" ")
                : undefined
            }
          />
        ),
      )}
      {scene.dims.map((d, i) => (
        <g key={`d${i}`}>
          <path d={`M${f(d.x1)} ${f(d.y1)}L${f(d.x2)} ${f(d.y2)}`} stroke={ink} strokeWidth={f(u * 0.3)} opacity={0.55} />
          <text
            x={f(d.tx)}
            y={f(d.ty)}
            fontSize={f(u * 3.4)}
            textAnchor={d.anchor}
            dominantBaseline="middle"
            fill={ink}
            style={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}
          >
            {d.text}
          </text>
        </g>
      ))}
      {scene.labels.map((l, i) => (
        <g key={`l${i}`}>
          <circle cx={f(l.x)} cy={f(l.y)} r={f(u * 2.6)} fill={l.focus ? "#F0531C" : tone === "dark" ? "#EFE8D8" : "#17140F"} />
          <text
            x={f(l.x)}
            y={f(l.y)}
            fontSize={f(u * 2.9)}
            textAnchor="middle"
            dominantBaseline="central"
            fill={l.focus ? "#17140F" : tone === "dark" ? "#17140F" : "#fff"}
            style={{ fontFamily: "var(--font-sans)", fontWeight: 700 }}
          >
            {l.text}
          </text>
        </g>
      ))}
    </svg>
  );
}
