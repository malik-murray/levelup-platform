'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navBtnClass =
    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#ff9d00]/60 bg-black/50 text-[#ffe066] shadow-[0_0_18px_rgba(255,157,0,0.25)] transition hover:border-[#ff9d00] hover:bg-black/70';

export function GlobalHomeButton() {
    const pathname = usePathname();
    if (pathname === '/dashboard' || pathname === '/levelupos/ask') return null;

    return (
        <div data-global-home-button className="fixed right-4 top-8 z-50 flex items-center gap-2">
            <Link href="/dashboard" className={navBtnClass} aria-label="Dashboard">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M3 12l9-8 9 8M5 10v10h14V10M9 20v-6h6v6"
                    />
                </svg>
            </Link>
        </div>
    );
}

