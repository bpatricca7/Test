import type { SVGProps } from "react";

/** Small line diagrams for each kind of structural check, drawn like margin sketches. */

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  viewBox: "0 0 32 32",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

/** A shelf bowing under load. */
export const SagGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 7v19M27 7v19" />
    <path d="M5 12h22" strokeDasharray="1.5 2.5" opacity="0.55" />
    <path d="M5 12c7 7 15 7 22 0" />
    <path d="M16 4v8m-2.5-2.5L16 12l2.5-2.5" />
  </svg>
);

/** A frame pushed out of square. */
export const RackGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 8h16v18H6z" strokeDasharray="1.5 2.5" opacity="0.55" />
    <path d="M11 8h16l-5 18H6z" />
    <path d="M2 8h6m-2.5-2.5L8 8l-2.500 2.500" />
  </svg>
);

/** A tall case going over its front edge. */
export const TipGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 27h26" />
    <path d="M13.500 26.700 9.200 7.400l9.800-2.200 4.300 19.300z" />
    <path d="M24.500 9.500c2.200 2.600 3 5.800 2.300 9m-2.700-1.300 2.700 1.300 1.600-2.500" />
  </svg>
);

/** A screw through one board into another. */
export const JointGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 9h24v6H4z" />
    <path d="M18 15h7v13h-7z" />
    <path d="M21.500 4v18M19 4h5" />
    <path d="m20 17 3 1.500m-3 1.500 3 1.500" opacity="0.7" />
  </svg>
);

/** A solid panel swelling across its grain. */
export const MoveGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 10h20v12H6z" />
    <path d="M9 14h9m3 0h2M9 18h4m3 0h7" opacity="0.6" />
    <path d="M16 10V3m-2.500 2.500L16 3l2.500 2.500M16 22v7m-2.500-2.500L16 29l2.500-2.500" />
  </svg>
);

/** Parts that fit without sharing space. */
export const FitGlyph = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 6h11v9H4zM17 6h11v9H17zM4 17h24v9H4z" />
    <path d="m11.500 21.500 3 3 6-6" />
  </svg>
);
