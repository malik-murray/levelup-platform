'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import { outfit } from '@/lib/outfit';
import AppSidebar from '@/app/dashboard/components/AppSidebar';
import { neon } from '@/app/dashboard/neonTheme';
import DashboardLink from '@/components/shell/DashboardLink';
import Link from 'next/link';

const LOGO_SRC = '/brand/levelup-logo.png?v=2';

function IconMenu() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function IconBack() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
    </svg>
  );
}

const headerBtnClass =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#ff9d00]/60 bg-black/50 text-[#ffe066] shadow-[0_0_18px_rgba(255,157,0,0.25)] transition hover:border-[#ff9d00] hover:bg-black/70';

export function HabitFlowLoading() {
  return (
    <div
      className={`${outfit.className} flex min-h-dvh items-center justify-center bg-[#010205] text-white antialiased`}
    >
      <div className="text-center" role="status">
        <div aria-hidden="true" className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[#ff9d00] border-t-transparent" />
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    </div>
  );
}

export function HabitDraftMissing() {
  return (
    <HabitFlowShell title="Habit setup">
      <section className="mx-auto max-w-md rounded-2xl border border-slate-700 bg-slate-950/90 p-6 text-center text-slate-100">
        <h2 className="text-lg font-semibold">No habit draft yet</h2>
        <p className="mt-2 text-sm text-slate-300">Start a habit or open an existing one before choosing its settings.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/habit/new" className={neon.buttonPrimary + ' min-h-11'}>Create habit</Link>
          <Link href="/habit" className="inline-flex min-h-11 items-center rounded-xl border border-slate-600 px-4 text-sm font-semibold hover:bg-slate-800">View habits</Link>
        </div>
      </section>
    </HabitFlowShell>
  );
}

export function HabitFlowShell({
  title,
  headerRight,
  onBack,
  children,
  mainClassName = '',
}: {
  title?: string;
  headerRight?: ReactNode;
  onBack?: () => void;
  children: ReactNode;
  mainClassName?: string;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={`${outfit.className} ${neon.pageBg} flex min-h-dvh min-w-0 overflow-x-clip`}>
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="relative flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-800/95 via-slate-900 to-slate-950/95 dark:hidden"
          aria-hidden
        />
        <div className="pointer-events-none absolute inset-0 hidden dark:block" aria-hidden>
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to bottom, #050816 0%, #010205 42%, #010205 100%), radial-gradient(ellipse 120% 80% at 50% -8%, rgba(255,120,40,0.2) 0%, transparent 55%)',
            }}
          />
          <div
            className="absolute inset-0 opacity-70"
            style={{
              backgroundImage: `
                radial-gradient(1px 1px at 20% 30%, rgba(255,255,255,0.35), transparent),
                radial-gradient(1px 1px at 60% 70%, rgba(255,255,255,0.2), transparent),
                radial-gradient(1px 1px at 80% 20%, rgba(255,255,255,0.28), transparent)
              `,
              backgroundSize: '100% 100%',
            }}
          />
          <div
            className="absolute bottom-0 left-0 right-0 h-40 opacity-30"
            style={{
              background:
                'linear-gradient(to top, rgba(255,100,30,0.15) 0%, transparent 70%), repeating-linear-gradient(90deg, transparent, transparent 12px, rgba(255,157,0,0.06) 12px, rgba(255,157,0,0.06) 14px)',
              maskImage: 'linear-gradient(to top, black, transparent)',
            }}
          />
        </div>

        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <header className="min-w-0 px-4 pb-2 pt-5 sm:px-6">
            <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2 lg:max-w-6xl">
              <div className="flex shrink-0 justify-start gap-2">
                <button
                  type="button"
                  onClick={() => setSidebarOpen((o) => !o)}
                  className={headerBtnClass + " lg:hidden"}
                  aria-label="Open menu"
                  aria-expanded={sidebarOpen}
                >
                  <IconMenu />
                </button>
                {onBack ? (
                  <button type="button" onClick={onBack} className={headerBtnClass} aria-label="Back">
                    <IconBack />
                  </button>
                ) : null}
              </div>
              <div className={`relative h-10 w-24 shrink-0 ${title ? "hidden sm:block" : ""}`}>
                <Image
                  src={LOGO_SRC}
                  alt="LevelUp"
                  fill
                  unoptimized
                  className="object-contain object-center"
                  sizes="96px"
                  priority
                />
              </div>
              {title && <h1 className="min-w-20 flex-1 text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h1>}
              {!title && <div className="min-w-0 flex-1" />}
              {headerRight && <div className="flex shrink-0 items-center justify-end">{headerRight}</div>}
              <DashboardLink />
            </div>
          </header>

          <main className={`min-w-0 flex-1 px-4 py-6 pb-28 sm:px-6 ${mainClassName}`}>
            <div className="mx-auto w-full max-w-2xl lg:max-w-6xl">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}
