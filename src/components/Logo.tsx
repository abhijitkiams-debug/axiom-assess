export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill={light ? "#fff" : "#0C1124"} />
        <path d="M9 23 16 8l7 15" fill="none" stroke={light ? "#0C1124" : "#fff"} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16" cy="19" r="2.4" fill="#7F80FA" />
      </svg>
      <span className={`font-display text-lg font-semibold tracking-tight ${light ? "text-white" : "text-ink-900"}`}>Axiom<span className="text-brand-500">.</span></span>
    </span>
  );
}
