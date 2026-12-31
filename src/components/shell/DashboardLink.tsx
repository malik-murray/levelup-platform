import Link from 'next/link';

/** Inline replacement for the fallback floating home control when a page has a header. */
export default function DashboardLink() {
  return (
    <Link href="/dashboard" data-shell-dashboard-link aria-label="Dashboard"
      className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-500/60 bg-slate-950/70 text-slate-200 transition-colors hover:border-amber-400/70 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400">
      <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 12l9-8 9 8M5 10v10h14V10M9 20v-6h6v6" />
      </svg>
    </Link>
  );
}
