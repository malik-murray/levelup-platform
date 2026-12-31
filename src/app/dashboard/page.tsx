'use client';

import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useUpdates } from '../levelupos/ask/updates';
import { outfit } from '@/lib/outfit';
import { supabase } from '@auth/supabaseClient';
import HabitDailyEntrySection from './components/HabitDailyEntrySection';
import DashboardNotesSection from './components/DashboardNotesSection';
import NewsfeedSection from './components/NewsfeedSection';
import FinanceWidget from './components/FinanceWidget';
import FitnessWidget from './components/FitnessWidget';
import AgentPreviewCards from './components/AgentPreviewCards';
import AppSidebar from './components/AppSidebar';
import DashboardScoreBars, { type DashboardScores } from './components/DashboardScoreBars';
import DashboardCalendarOverview from './components/DashboardCalendarOverview';
import CollapsiblePanel from './components/CollapsiblePanel';
import LockedAppPreview from '@/components/access/LockedAppPreview';
import { useAccess } from '@/lib/access/useAccess';


const subscribeView=(callback:()=>void)=>{window.addEventListener('popstate',callback);return ()=>window.removeEventListener('popstate',callback);};
const readView=()=>new URLSearchParams(window.location.search).get('view');
const serverView=()=>null;

type Timeframe = 'daily' | 'weekly' | 'custom';

function displayNameFromUser(user: { user_metadata?: Record<string, unknown> }): string | null {
  const m = user.user_metadata;
  if (!m) return null;
  for (const key of ['full_name', 'name', 'given_name', 'preferred_username'] as const) {
    const v = m[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

/** Circular ring fills clockwise from top as overall score increases; grade + % centered inside. */
function DailyScoreGauge({ percent, grade }: { percent: number | null; grade: string | undefined }) {
  const gaugeGradId = useId().replace(/:/g, '');
  const pct = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  const vb = 100;
  const cx = vb / 2;
  const cy = vb / 2;
  const r = 38;
  const stroke = 7;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - pct / 100);

  // Match main calendar grade pill color scheme (emerald >= 85, gold >= 70, orange >= 50, rose < 50)
  const palette =
    percent === null
      ? {
          stops: ['#ff5a00', '#ff9d00', '#ffea8a'] as const,
          track: 'rgba(255,157,0,0.2)',
          labelClass: 'text-[#ff9d00]/95',
          glow: 'rgba(255,157,0,0.35)',
        }
      : pct >= 85
        ? {
            stops: ['#059669', '#10b981', '#6ee7b7'] as const,
            track: 'rgba(16,185,129,0.2)',
            labelClass: 'text-emerald-300',
            glow: 'rgba(16,185,129,0.4)',
          }
        : pct >= 70
          ? {
              stops: ['#ff5a00', '#ff9d00', '#ffe066'] as const,
              track: 'rgba(255,157,0,0.2)',
              labelClass: 'text-[#ffe066]',
              glow: 'rgba(255,157,0,0.4)',
            }
          : pct >= 50
            ? {
                stops: ['#c2410c', '#f97316', '#fdba74'] as const,
                track: 'rgba(249,115,22,0.2)',
                labelClass: 'text-orange-300',
                glow: 'rgba(249,115,22,0.4)',
              }
            : {
                stops: ['#be123c', '#f43f5e', '#fda4af'] as const,
                track: 'rgba(244,63,94,0.2)',
                labelClass: 'text-rose-300',
                glow: 'rgba(244,63,94,0.4)',
              };

  return (
    <div
      className="relative aspect-square w-16 shrink-0 sm:w-20"
      role="group"
      aria-label={
        percent === null ? 'Daily score' : `Daily score ${percent} percent${grade ? `, grade ${grade}` : ''}`
      }
    >
      <svg className="h-full w-full -rotate-90" viewBox={`0 0 ${vb} ${vb}`} aria-hidden>
        <defs>
          <linearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.stops[0]} />
            <stop offset="55%" stopColor={palette.stops[1]} />
            <stop offset="100%" stopColor={palette.stops[2]} />
          </linearGradient>
        </defs>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={palette.track} strokeWidth={stroke} />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={`url(#${gaugeGradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-2 text-center">
        <p
          className="text-sm font-bold tabular-nums leading-none text-white sm:text-base"
          style={{ textShadow: `0 0 16px ${palette.glow}` }}
        >
          {percent === null ? '—' : `${Math.round(percent)}%`}
        </p>
      </div>
    </div>
  );
}

function IconMenu() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}

export default function DashboardPage() {
  const { loading: accessLoading, canUseDashboardFeature, isFull } = useAccess();
  const [userDisplayName, setUserDisplayName] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [timeframe, setTimeframe] = useState<Timeframe>('daily');
  const [customStartDate] = useState<Date | null>(null);
  const [customEndDate] = useState<Date | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [headerScores, setHeaderScores] = useState<DashboardScores | null>(null);
  const [showCalendarOverview, setShowCalendarOverview] = useState(false);
  const [scoreBreakdownOpen, setScoreBreakdownOpen] = useState(false);
  const [chosenView, setView] = useState<string|null>(null);
  const requestedView=useSyncExternalStore(subscribeView,readView,serverView);
  const view=chosenView??(requestedView==='Agents'&&isFull?'Agents':requestedView==='Tools'?'Tools':'Plan');
  const [tool, setTool] = useState('Notes');
  const updates = useUpdates(isFull ? (userId ?? '') : '');

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error || !user) {
          console.error('Authentication error:', error);
          window.location.href = '/login';
          return;
        }

        setUserId(user.id);
        setUserDisplayName(displayNameFromUser(user));

        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          console.error('No active session found');
          window.location.href = '/login';
          return;
        }
      } catch (err) {
        console.error('Error checking authentication:', err);
        window.location.href = '/login';
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  useEffect(() => {
    setHeaderScores(null);
  }, [selectedDate, timeframe]);

  const handlePrevDay = () => {
    const prev = new Date(selectedDate);
    prev.setDate(prev.getDate() - 1);
    setSelectedDate(prev);
    setTimeframe('daily');
  };

  const handleToday = () => {
    setSelectedDate(new Date());
    setTimeframe('daily');
  };

  const handleNextDay = () => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + 1);
    setSelectedDate(next);
    setTimeframe('daily');
  };

  const handleSetupNextDay = () => {
    const nextDay = new Date(selectedDate);
    nextDay.setDate(nextDay.getDate() + 1);
    setSelectedDate(nextDay);
    setTimeframe('daily');
  };

  const dateLine = selectedDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const overall = headerScores ? Math.round(headerScores.score_overall) : null;
  if (loading || accessLoading) {
    return (
      <main
        className={`${outfit.className} flex min-h-dvh items-center justify-center bg-white text-slate-900 transition-colors dark:bg-[#010205] dark:text-white`}
      >
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[#ff9d00] border-t-transparent" />
          <p className="text-sm text-slate-400">Loading…</p>
        </div>
      </main>
    );
  }

  return (
    <div className={`${outfit.className} flex h-dvh min-w-0 overflow-hidden bg-[#060a14] text-white`}>
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="min-w-0 flex-1 flex flex-col">
        <header className="border-b border-white/10 bg-[#0d1421]">
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:px-6">
            <button
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="grid size-11 place-items-center lg:hidden"
            >
              <IconMenu />
            </button>
            <h1 className="text-xl font-bold tracking-tight">
              Level<span className="text-[#ff9d00]">Up</span>
            </h1>
            <span className="ml-auto truncate text-sm text-slate-300">{userDisplayName?.split(' ')[0]}</span>
            <button
              aria-label="Calendar overview"
              onClick={() => setShowCalendarOverview(true)}
              className="grid size-11 place-items-center rounded-xl text-[#ffe066] hover:bg-white/10"
            >
              <IconCalendar />
            </button>
          </div>
          <nav
            aria-label="Dashboard"
            className="mx-auto flex max-w-6xl px-2 text-sm font-semibold text-slate-300 sm:px-6"
          >
            {(isFull ? ['Plan', 'Agents', 'Tools'] : ['Plan', 'Tools']).map((name) => (
              <button
                key={name}
                data-design-tab={name}
                aria-pressed={view === name}
                onClick={() => setView(name)}
                className="h-11 flex-1 border-b-2 border-transparent hover:bg-white/5 aria-pressed:border-[#ff9d00] aria-pressed:text-[#ffe066] sm:max-w-32"
              >
                {name}
              </button>
            ))}
            {isFull && (
              <Link
                className="flex flex-1 items-center justify-center gap-1 hover:bg-white/5 sm:ml-auto sm:max-w-32"
                href="/levelupos/ask"
              >
                Inbox{' '}
                {updates.count > 0 && (
                  <span
                    aria-live="polite"
                    className="rounded-full bg-[#ff9d00] px-1.5 text-xs leading-5 text-black"
                  >
                    {updates.count}
                  </span>
                )}
              </Link>
            )}
          </nav>
        </header>
        {showCalendarOverview && (
          <DashboardCalendarOverview
            userId={userId}
            selectedDate={selectedDate}
            onSelectDate={(date) => {
              setSelectedDate(date);
              setTimeframe('daily');
            }}
            onClose={() => setShowCalendarOverview(false)}
          />
        )}

        <main
          className="min-h-0 overflow-y-auto overscroll-contain"
          ref={(node) => {
            if (node && node.dataset.view !== view) {
              node.scrollTop = 0;
              node.dataset.view = view;
            }
          }}
        >
          <div className="mx-auto max-w-6xl px-3 py-4 pb-24 sm:px-6">
            {view !== 'Agents' && (
              <section className="mb-3 rounded-2xl border border-white/10 bg-[#0d1421] px-2 sm:px-4">
                <div className="flex items-center justify-between gap-1">
                  <button
                    aria-label="Previous day"
                    onClick={handlePrevDay}
                    className="size-11 shrink-0 rounded-xl text-2xl text-slate-300 hover:bg-white/5 hover:text-[#ffe066]"
                  >
                    ‹
                  </button>
                  <button
                    onClick={handleToday}
                    title="Return to today"
                    className="min-h-11 flex-1 rounded-lg text-sm font-semibold hover:text-[#ffe066] sm:text-base"
                  >
                    {dateLine}
                  </button>
                  <button
                    aria-label="Next day"
                    onClick={handleNextDay}
                    className="size-11 shrink-0 rounded-xl text-2xl text-slate-300 hover:bg-white/5 hover:text-[#ffe066]"
                  >
                    ›
                  </button>
                </div>
                {view === 'Plan' && timeframe === 'daily' && (
                  <>
                    <button
                      className="flex w-full items-center gap-2 rounded-b-xl border-t border-white/10 px-1 py-1 text-left hover:bg-white/[0.025] sm:gap-3"
                      aria-expanded={scoreBreakdownOpen}
                      onClick={() => setScoreBreakdownOpen((o) => !o)}
                    >
                      <DailyScoreGauge percent={overall} grade={headerScores?.grade} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                          Daily score
                          {headerScores?.grade && (
                            <span className="rounded-md bg-white/10 px-2 py-0.5 text-sm font-bold text-white">
                              <span className="sr-only">Grade </span>{headerScores.grade}
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-slate-400 sm:text-sm">
                          {scoreBreakdownOpen ? 'Hide' : 'View'} breakdown
                        </span>
                      </span>
                      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        className={`mr-2 size-5 shrink-0 text-slate-400 motion-safe:transition-transform ${scoreBreakdownOpen ? 'rotate-180' : ''}`}>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    <CollapsiblePanel open={scoreBreakdownOpen}>
                      <DashboardScoreBars scores={headerScores} />
                    </CollapsiblePanel>
                  </>
                )}
              </section>
            )}
            {isFull && view === 'Agents' && (
              <>
                <div id="design-agent" />
                <AgentPreviewCards data={updates.feed} failed={updates.failed} refresh={updates.refresh} />
              </>
            )}
            <div hidden={view !== 'Plan'}>
              <HabitDailyEntrySection
                selectedDate={selectedDate}
                timeframe={timeframe}
                customStartDate={customStartDate}
                customEndDate={customEndDate}
                userId={userId}
                onScoresChange={setHeaderScores}
              />
              <div className="mt-5 text-center">
                <button
                  onClick={handleSetupNextDay}
                  className="min-h-11 rounded-xl bg-[#ff9d00]/10 px-5 text-[#ffe066]"
                >
                  Set up next day
                </button>
              </div>
            </div>
            <div hidden={view !== 'Tools'}>
              <div className="mb-4 flex rounded-xl bg-white/5 p-1 text-sm">
                {['Notes', 'News', 'Finance', 'Fitness'].map((name) => (
                  <button
                    key={name}
                    className="h-11 flex-1 rounded-lg aria-pressed:bg-white/10 aria-pressed:text-[#ffe066]"
                    aria-pressed={name === tool}
                    onClick={() => setTool(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div hidden={tool !== 'Notes'}>
                <DashboardNotesSection selectedDate={selectedDate} userId={userId} />
              </div>
              {tool === 'News' &&
                (canUseDashboardFeature('newsfeed') ? (
                  <NewsfeedSection selectedDate={selectedDate} timeframe={timeframe} userId={userId} />
                ) : (
                  <LockedAppPreview app="newsfeed" compact />
                ))}
              {tool === 'Finance' &&
                (canUseDashboardFeature('finance') ? (
                  <FinanceWidget selectedDate={selectedDate} userId={userId} />
                ) : (
                  <LockedAppPreview app="finance" compact />
                ))}
              {tool === 'Fitness' &&
                (canUseDashboardFeature('fitness') ? (
                  <FitnessWidget selectedDate={selectedDate} userId={userId} />
                ) : (
                  <LockedAppPreview app="fitness" compact />
                ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
