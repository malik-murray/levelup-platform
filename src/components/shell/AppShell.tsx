'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import AppSidebar from '@/app/dashboard/components/AppSidebar';
import { neon } from '@/app/dashboard/neonTheme';
import DashboardLink from './DashboardLink';

const LOGO_SRC = '/brand/levelup-logo.png?v=2';

function IconMenu() {
    return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
    );
}

type AppShellProps = {
    /** Section label shown in the header, e.g. "Finance", "Fitness" — no separate sub-brand names */
    title: string;
    children: ReactNode;
    /** Optional short description under the title (desktop only) */
    subtitle?: string;
    /** App's own secondary nav (tabs/segmented filters), rendered below the header row */
    subnav?: ReactNode;
    /** Fixed bottom navigation bar (mobile tab bar). When set, main content gets bottom padding to avoid overlap. */
    bottomNav?: ReactNode;
};

/**
 * Universal app chrome: sidebar drawer (all apps, reachable in one click from anywhere)
 * + a consistent header. Every route group should wrap its content in this instead of
 * hand-rolling its own header/branding.
 */
export default function AppShell({ title, children, subtitle, subnav, bottomNav }: AppShellProps) {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className={`${neon.pageBg} flex min-h-dvh min-w-0 overflow-x-clip`}>
            <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            <div className="relative flex min-w-0 flex-1 flex-col overflow-x-clip">
                <div
                    className="pointer-events-none absolute inset-0 dark:hidden"
                    style={{ background: 'linear-gradient(to bottom, rgba(30,41,59,0.95), rgba(15,23,42,1))' }}
                    aria-hidden
                />
                <div className="pointer-events-none absolute inset-0 hidden dark:block" aria-hidden>
                    <div
                        className="absolute inset-0"
                        style={{
                            background:
                                'linear-gradient(to bottom, #050816 0%, #010205 42%, #010205 100%), radial-gradient(ellipse 120% 80% at 50% -8%, rgba(255,120,40,0.14) 0%, transparent 55%)',
                        }}
                    />
                </div>

                <div className="relative z-10 flex min-w-0 flex-1 flex-col">
                    <header className="min-w-0 border-b border-slate-700/60 px-4 py-3 sm:px-6 sm:py-4">
                        <div className="mx-auto flex w-full max-w-6xl items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setSidebarOpen(true)}
                                aria-label="Open menu"
                                aria-expanded={sidebarOpen}
                                className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-500/60 bg-slate-950/70 text-slate-200 hover:border-amber-400/70 lg:hidden"
                            >
                                <IconMenu />
                            </button>

                            <div className="relative hidden h-9 w-9 shrink-0 sm:block">
                                <Image
                                    src={LOGO_SRC}
                                    alt="LevelUp"
                                    fill
                                    unoptimized
                                    className="object-contain"
                                    sizes="36px"
                                />
                            </div>

                            <div className="min-w-0 flex-1">
                                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{title}</h1>
                                {subtitle ? (
                                    <p className="hidden truncate text-xs text-slate-400 sm:block">{subtitle}</p>
                                ) : null}
                            </div>
                            <DashboardLink />
                        </div>

                        {subnav ? (
                            <div className="mx-auto mt-2 w-full max-w-6xl min-w-0 overflow-x-auto scrollbar-hide">{subnav}</div>
                        ) : null}
                    </header>

                    <main
                        className={`relative mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 ${
                            bottomNav ? 'pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]' : ''
                        }`}
                    >
                        {children}
                    </main>
                </div>
            </div>

            {bottomNav ? (
                <div className="fixed inset-x-0 bottom-0 z-40">{bottomNav}</div>
            ) : null}
        </div>
    );
}
