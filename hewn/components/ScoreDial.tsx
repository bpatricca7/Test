/** The engine's 0–100 score as a ring. Sits on dark panels. */
export function ScoreDial({ score, tone = "blaze", className = "h-20 w-20" }: { score: number; tone?: "blaze" | "pass" | "warn" | "fail"; className?: string }) {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const stroke = { blaze: "#F0531C", pass: "#5DBE86", warn: "#E0A63B", fail: "#F0694F" }[tone];
  return (
    <div className={`relative grid shrink-0 place-items-center ${className}`}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#3A332A" strokeWidth="5" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(Math.max(0, Math.min(100, score)) / 100) * circ} ${circ}`}
          style={{ transition: "stroke-dasharray 0.5s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.3s ease" }}
        />
      </svg>
      <span className="num text-2xl font-semibold" aria-label={`Score ${score} out of 100`}>
        {score}
      </span>
    </div>
  );
}
