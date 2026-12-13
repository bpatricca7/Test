/** The mark is an H cut as joinery: two posts and a through-tenoned rail. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="3" y="3" width="8" height="26" rx="1" fill="#F0531C" stroke="currentColor" strokeWidth="1.75" />
      <rect x="21" y="3" width="8" height="26" rx="1" fill="#F0531C" stroke="currentColor" strokeWidth="1.75" />
      <rect x="1" y="12.5" width="30" height="7" rx="1" fill="#FBF8F2" stroke="currentColor" strokeWidth="1.75" />
      <path d="M11 12.5v7M21 12.5v7" stroke="currentColor" strokeWidth="1.25" opacity="0.5" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Mark className="h-7 w-7" />
      <span className="display-sm text-[1.6rem] leading-none tracking-[-0.03em]">Hewn</span>
    </span>
  );
}
