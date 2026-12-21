export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#3b9eff" /></linearGradient>
        </defs>
        <circle cx="16" cy="16" r="14.5" fill="none" stroke="url(#lg)" strokeWidth="1.4" opacity=".55" />
        <path d="M16 4.5 L19 15 L27.5 18.5 L19 18.5 L17.2 24.5 L20 27 L16 26 L12 27 L14.8 24.5 L13 18.5 L4.5 18.5 L13 15 Z" fill="url(#lg)" />
      </svg>
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-bold tracking-[0.28em] text-ink">AERONEX</div>
          <div className="mt-1 text-[8.5px] font-semibold uppercase tracking-[0.22em] text-ink-3">Flight Ops · EFB</div>
        </div>
      )}
    </div>
  );
}
