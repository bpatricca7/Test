import type { SVGProps } from "react";

/** A small set of line icons drawn on a 24 grid with a 1.75 stroke, to match the drawings. */
const base = (props: SVGProps<SVGSVGElement>) => ({
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...props,
});

type P = SVGProps<SVGSVGElement>;

export const ArrowRight = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 12h16M14 6l6 6-6 6" />
  </svg>
);
export const ArrowUpRight = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);
export const Check = (p: P) => (
  <svg {...base(p)}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const Cross = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const Alert = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17.2v.3" />
  </svg>
);
export const Info = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.5v.3" />
  </svg>
);
export const Camera = (p: P) => (
  <svg {...base(p)}>
    <path d="M3.5 8.5h3l1.7-2.5h7.6l1.7 2.5h3v10.5h-17V8.5Z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </svg>
);
export const Upload = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />
  </svg>
);
export const Ruler = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 16.5 16.5 3 21 7.5 7.5 21 3 16.5ZM7.5 12l1.8 1.8M10.5 9l1.8 1.8M13.5 6l1.8 1.8" />
  </svg>
);
export const Hammer = (p: P) => (
  <svg {...base(p)}>
    <path d="m13.5 9.5-9 9 2 2 9-9M12 5l5-2 4 4-2 5-3-1-3-3-1-3Z" />
  </svg>
);
export const Cart = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 4h2.5l2.2 11h10.6L20.5 7H6.5" />
    <circle cx="9" cy="19" r="1.4" />
    <circle cx="17" cy="19" r="1.4" />
  </svg>
);
export const Printer = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 8V3.5h10V8M7 17H4V8h16v9h-3M7 13.5h10v7H7v-7Z" />
  </svg>
);
export const Share = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 15V3.5M8 7l4-4 4 4M5 12v8.5h14V12" />
  </svg>
);
export const Clock = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5.2l3.2 2" />
  </svg>
);
export const Layers = (p: P) => (
  <svg {...base(p)}>
    <path d="m12 3 9 5-9 5-9-5 9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5" />
  </svg>
);
export const Scale = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3v18M5 21h14M4 7h16M4 7l-2.5 6a3 3 0 0 0 5 0L4 7ZM20 7l-2.5 6a3 3 0 0 0 5 0L20 7Z" />
  </svg>
);
export const Spark = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
  </svg>
);
export const Menu = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
export const Coin = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
  </svg>
);
export const Trash = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h16M9.5 7V4h5v3M6.5 7l1 13.5h9l1-13.5M10 11v6M14 11v6" />
  </svg>
);
export const Rotate = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5" />
  </svg>
);
export const Copy = (p: P) => (
  <svg {...base(p)}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
    <path d="M15.5 8.5v-4h-11v11h4" />
  </svg>
);
export const Pencil = (p: P) => (
  <svg {...base(p)}>
    <path d="m4 20 1-4.5L15.5 5 19 8.5 8.5 19 4 20ZM13.5 7 17 10.5" />
  </svg>
);
export const Sliders = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </svg>
);
