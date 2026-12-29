'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import Link from 'next/link';
import { supabase } from '@auth/supabaseClient';
import {
    formatDate,
    getGrade,
    getMonthRange,
    getDatesInMonth,
    getWeekStart,
    getWeekDates,
    isSameDay,
} from '@/lib/habitHelpers';

const LOGO_SRC = '/brand/levelup-logo.png?v=2';

type DayScore = {
    date: string;
    grade: string;
    score_overall: number;
};

export default function DashboardCalendarOverview({
    userId,
    selectedDate,
    onSelectDate,
    onClose,
}: {
    userId: string | null;
    selectedDate: Date;
    onSelectDate: (date: Date) => void;
    onClose: () => void;
}) {
    const [currentMonth, setCurrentMonth] = useState(new Date(selectedDate));
    const [viewMode, setViewMode] = useState<'month' | 'year'>('month');
    const [scoresByDate, setScoresByDate] = useState<Map<string, DayScore>>(new Map());
    const [yearScoreByDate, setYearScoreByDate] = useState<Map<string, number>>(new Map());
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!userId) return;
        const { start: monthStart, end: monthEnd } = getMonthRange(currentMonth);
        const weekStart = getWeekStart(new Date());
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);
        const start = new Date(Math.min(monthStart.getTime(), weekStart.getTime()));
        const end = new Date(Math.max(monthEnd.getTime(), weekEnd.getTime()));
        const startStr = formatDate(start);
        const endStr = formatDate(end);
        setLoading(true);

        (async () => {
            try {
                const { data: scoreData } = await supabase
                    .from('habit_daily_scores')
                    .select('date, grade, score_overall')
                    .eq('user_id', userId)
                    .gte('date', startStr)
                    .lte('date', endStr);

                const map = new Map<string, DayScore>();
                scoreData?.forEach((row: { date: string; grade: string; score_overall: number }) => {
                    map.set(row.date, { date: row.date, grade: row.grade, score_overall: row.score_overall });
                });
                setScoresByDate(map);
            } finally {
                setLoading(false);
            }
        })();
    }, [userId, currentMonth]);

    const calendarDays = getDatesInMonth(currentMonth).map((date) => ({
        date,
        score: scoresByDate.get(formatDate(date)) ?? null,
    }));

    let monthOverallSum = 0;
    let monthOverallCount = 0;
    for (const { score } of calendarDays) {
        if (score) {
            monthOverallSum += score.score_overall;
            monthOverallCount += 1;
        }
    }
    const monthOverallPct =
        monthOverallCount > 0 ? Math.round(monthOverallSum / monthOverallCount) : null;
    const monthOverall =
        monthOverallPct !== null
            ? { percent: monthOverallPct, grade: getGrade(monthOverallPct) }
            : null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isViewingCurrentMonth =
        currentMonth.getFullYear() === today.getFullYear() &&
        currentMonth.getMonth() === today.getMonth();
    const currentWeekDays = isViewingCurrentMonth
        ? getWeekDates(getWeekStart(today)).filter(
              (d) =>
                  d.getFullYear() === currentMonth.getFullYear() &&
                  d.getMonth() === currentMonth.getMonth()
          )
        : [];
    let weekOverallSum = 0;
    let weekOverallCount = 0;
    for (const date of currentWeekDays) {
        if (date > today) break;
        const score = scoresByDate.get(formatDate(date));
        if (score) {
            weekOverallSum += score.score_overall;
            weekOverallCount += 1;
        }
    }
    const weekOverallPct =
        weekOverallCount > 0 ? Math.round(weekOverallSum / weekOverallCount) : null;
    const weekOverall =
        weekOverallPct !== null
            ? { percent: weekOverallPct, grade: getGrade(weekOverallPct) }
            : null;

    const monthLabel = currentMonth.toLocaleDateString('en-US', { month: 'long' });
    const yearLabel = currentMonth.getFullYear();
    const weekDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const firstDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    const startOffset = firstDay.getDay();

    const handleJumpToday = () => {
        const now = new Date();
        if (
            viewMode === 'month' &&
            currentMonth.getFullYear() === now.getFullYear() &&
            currentMonth.getMonth() === now.getMonth()
        ) {
            onSelectDate(now);
            onClose();
            return;
        }
        setCurrentMonth(now);
        setViewMode('month');
    };

    const handleSelectMonthFromYear = (year: number, monthIndex: number) => {
        setCurrentMonth(new Date(year, monthIndex, 1));
        setViewMode('month');
    };

    const yearsToRender = [yearLabel - 2, yearLabel - 1, yearLabel, yearLabel + 1, yearLabel + 2];
    const activeYearRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (viewMode === 'year' && activeYearRef.current) {
            activeYearRef.current.scrollIntoView({ block: 'start' });
        }
    }, [viewMode, yearLabel]);

    useEffect(() => {
        if (!userId || viewMode !== 'year') return;
        const startYear = yearLabel - 2;
        const endYear = yearLabel + 2;
        let cancelled = false;

        (async () => {
            const { data } = await supabase
                .from('habit_daily_scores')
                .select('date, score_overall')
                .eq('user_id', userId)
                .gte('date', `${startYear}-01-01`)
                .lte('date', `${endYear}-12-31`);

            if (cancelled) return;
            const byDate = new Map<string, number>();
            data?.forEach((row: { date: string; score_overall: number }) => {
                byDate.set(row.date, row.score_overall);
            });
            setYearScoreByDate(byDate);
        })();

        return () => {
            cancelled = true;
        };
    }, [userId, viewMode, yearLabel]);

    const nowDate = new Date();

    const scorePillTone = (pct: number) => {
        if (pct >= 85) return 'border border-emerald-500/35 bg-emerald-500/20 text-emerald-300';
        if (pct >= 70) return 'border border-[#ff9d00]/40 bg-[#ff9d00]/20 text-[#ffe066]';
        if (pct >= 50) return 'border border-orange-500/35 bg-orange-500/20 text-orange-300';
        return 'border border-rose-500/35 bg-rose-500/20 text-rose-300';
    };

    const totalCells = startOffset + calendarDays.length;
    const trailingEmpty = (7 - (totalCells % 7)) % 7;

    const modal = (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/90 backdrop-blur-md sm:p-4"
            onClick={onClose}
        >
            <div
                className="relative flex h-[100dvh] w-full max-w-full flex-col overflow-hidden bg-[#02040a] text-white sm:h-auto sm:max-h-[92vh] sm:max-w-xl sm:rounded-3xl sm:border-2 sm:border-[#ff9d00]/45 sm:shadow-[0_0_48px_rgba(255,157,0,0.22)]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Ambient space-gold glow */}
                <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                        background:
                            'radial-gradient(ellipse 110% 45% at 50% -10%, rgba(255,157,0,0.2) 0%, transparent 65%), linear-gradient(to bottom, #070b18 0%, #02040a 35%, #010205 100%)',
                    }}
                    aria-hidden
                />

                {/* Top bar: < Year on left, gamish Month & Week score bars on top right */}
                <div className="relative z-10 flex min-w-0 shrink-0 items-start justify-between gap-2 px-3 pt-3 pb-1.5 sm:px-4 sm:pt-4 sm:pb-2">
                    {viewMode === 'month' ? (
                        <button
                            type="button"
                            onClick={() => setViewMode('year')}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#ff9d00]/40 bg-[#060a14]/90 px-3.5 py-2 text-sm font-semibold text-[#ffe066] shadow-[0_0_14px_rgba(255,157,0,0.14)] transition-colors hover:border-[#ff9d00] hover:bg-[#ff9d00]/15"
                            aria-label={`Show all months in ${yearLabel}`}
                        >
                            <svg className="h-4 w-4 text-[#ff9d00]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
                            </svg>
                            <span className="tabular-nums">{yearLabel}</span>
                        </button>
                    ) : (
                        <div className="h-9" aria-hidden />
                    )}

                    {!loading && viewMode === 'month' && (
                        <div className="flex min-w-0 flex-col items-end gap-2">
                            <div
                                className="w-36 sm:w-44"
                                role="status"
                                aria-label={
                                    monthOverall
                                        ? `Monthly overall score ${monthOverall.percent} percent, grade ${monthOverall.grade}`
                                        : 'No daily scores yet for this month'
                                }
                            >
                                <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
                                    <span className="font-bold uppercase tracking-[0.14em] text-[#ff9d00]/85">
                                        Month
                                    </span>
                                    {monthOverall ? (
                                        <span className="inline-flex items-center gap-1">
                                            <span className="font-extrabold tabular-nums text-[#ffe066]">
                                                {monthOverall.percent}%
                                            </span>
                                            <span className="rounded bg-[#ff9d00]/25 px-1.5 py-0.5 text-[9px] font-extrabold text-[#ffe066] ring-1 ring-[#ff9d00]/40">
                                                {monthOverall.grade}
                                            </span>
                                        </span>
                                    ) : (
                                        <span className="text-slate-500">—</span>
                                    )}
                                </div>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-[#ff5a00] via-[#ff9d00] to-[#ffe066] shadow-[0_0_10px_rgba(255,157,0,0.75)] transition-all duration-500"
                                        style={{ width: `${monthOverall ? Math.min(100, Math.max(0, monthOverall.percent)) : 0}%` }}
                                    />
                                </div>
                            </div>

                            {isViewingCurrentMonth && (
                                <div
                                    className="w-36 sm:w-44"
                                    role="status"
                                    aria-label={
                                        weekOverall
                                            ? `Weekly overall score ${weekOverall.percent} percent, grade ${weekOverall.grade}`
                                            : 'No daily scores yet for this week'
                                    }
                                >
                                    <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
                                        <span className="font-bold uppercase tracking-[0.14em] text-[#93c5fd]/90">
                                            Week
                                        </span>
                                        {weekOverall ? (
                                            <span className="inline-flex items-center gap-1">
                                                <span className="font-extrabold tabular-nums text-white">
                                                    {weekOverall.percent}%
                                                </span>
                                                <span className="rounded bg-[#93c5fd]/20 px-1.5 py-0.5 text-[9px] font-extrabold text-[#93c5fd] ring-1 ring-[#93c5fd]/40">
                                                    {weekOverall.grade}
                                                </span>
                                            </span>
                                        ) : (
                                            <span className="text-slate-500">—</span>
                                        )}
                                    </div>
                                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-sky-500 via-[#93c5fd] to-cyan-200 shadow-[0_0_10px_rgba(147,197,253,0.7)] transition-all duration-500"
                                            style={{ width: `${weekOverall ? Math.min(100, Math.max(0, weekOverall.percent)) : 0}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {viewMode === 'year' ? (
                    <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pt-1 pb-24 sm:px-4">
                        <div className="space-y-8">
                            {yearsToRender.map((yr) => {
                                const months = Array.from({ length: 12 }, (_, monthIndex) => {
                                    const first = new Date(yr, monthIndex, 1);
                                    const daysInMonth = new Date(yr, monthIndex + 1, 0).getDate();
                                    const offset = first.getDay();
                                    const label = first.toLocaleDateString('en-US', { month: 'short' });
                                    return { monthIndex, label, offset, daysInMonth };
                                });

                                return (
                                    <div
                                        key={yr}
                                        ref={yr === yearLabel ? activeYearRef : undefined}
                                        className="scroll-mt-2"
                                    >
                                        <div className="mb-3 border-b border-[#ff9d00]/25 pb-1.5">
                                            <h2
                                                className="text-3xl font-bold tracking-tight text-[#ffe066] sm:text-4xl"
                                                style={{ textShadow: '0 0 20px rgba(255,157,0,0.35)' }}
                                            >
                                                {yr}
                                            </h2>
                                        </div>
                                        <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6">
                                            {months.map(({ monthIndex, label, offset, daysInMonth }) => {
                                                const isCurrentMonth =
                                                    yr === nowDate.getFullYear() && monthIndex === nowDate.getMonth();

                                                return (
                                                    <button
                                                        key={monthIndex}
                                                        type="button"
                                                        onClick={() => handleSelectMonthFromYear(yr, monthIndex)}
                                                        className="min-w-0 rounded-xl p-1.5 text-left transition-colors hover:bg-[#ff9d00]/10"
                                                    >
                                                        <div
                                                            className={`mb-1.5 text-base font-bold tracking-tight sm:text-lg ${
                                                                isCurrentMonth ? 'text-[#ff9d00]' : 'text-white'
                                                            }`}
                                                        >
                                                            {label}
                                                        </div>
                                                        <div className="grid grid-cols-7 gap-y-0.5 text-center text-[9px] tabular-nums sm:text-[10px]">
                                                            {Array.from({ length: offset }).map((_, i) => (
                                                                <span key={`o-${i}`} />
                                                            ))}
                                                            {Array.from({ length: daysInMonth }, (_, i) => {
                                                                const dayNum = i + 1;
                                                                const isMiniToday =
                                                                    isCurrentMonth && dayNum === nowDate.getDate();
                                                                const dateKey = `${yr}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                                                                const dayScore = yearScoreByDate.get(dateKey);

                                                                let dayTone = 'text-slate-200';
                                                                if (dayScore !== undefined) {
                                                                    if (dayScore > 80) {
                                                                        dayTone = 'bg-emerald-500/35 text-emerald-200 font-semibold';
                                                                    } else if (dayScore >= 60) {
                                                                        dayTone = 'bg-yellow-400/30 text-yellow-200 font-semibold';
                                                                    } else if (dayScore >= 40) {
                                                                        dayTone = 'bg-orange-500/35 text-orange-200 font-semibold';
                                                                    }
                                                                }

                                                                return (
                                                                    <span
                                                                        key={dayNum}
                                                                        className={`mx-auto flex h-4 w-4 items-center justify-center rounded-full leading-none ${
                                                                            isMiniToday
                                                                                ? `${dayScore !== undefined && dayScore >= 40 ? dayTone : 'bg-gradient-to-br from-[#ff5a00] via-[#ff9d00] to-[#ffe066] font-bold text-black'} ring-1 ring-white`
                                                                                : dayTone
                                                                        }`}
                                                                    >
                                                                        {dayNum}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Centered month heading */}
                        <div className="relative z-10 min-w-0 shrink-0 px-3 pt-1 pb-2 sm:px-4">
                            <h2
                                className="truncate text-center text-2xl font-bold tracking-tight text-[#ffe066] sm:text-3xl"
                                style={{ textShadow: '0 0 20px rgba(255,157,0,0.35)' }}
                            >
                                {monthLabel}
                            </h2>
                        </div>

                        {/* Weekday header */}
                        <div className="relative z-10 grid w-full shrink-0 grid-cols-7 border-b border-[#ff9d00]/25 px-1 pb-1.5">
                            {weekDays.map((day, idx) => (
                                <div
                                    key={`${day}-${idx}`}
                                    className={`min-w-0 text-center text-[11px] font-semibold ${
                                        idx === 0 || idx === 6 ? 'text-[#ff9d00]/60' : 'text-[#ffe066]/90'
                                    }`}
                                >
                                    {day}
                                </div>
                            ))}
                        </div>

                        {/* Calendar grid */}
                        <div className="relative z-10 min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden px-1 pb-24">
                            {loading ? (
                                <div className="py-16 text-center text-sm text-slate-400">Loading...</div>
                            ) : (
                                <div className="grid w-full grid-cols-7">
                                    {Array.from({ length: startOffset }).map((_, i) => (
                                        <div
                                            key={`empty-${i}`}
                                            className="min-h-[82px] min-w-0 border-b border-[#ff9d00]/15 sm:min-h-[92px]"
                                        />
                                    ))}
                                    {calendarDays.map(({ date, score }) => {
                                        const isSelected = isSameDay(date, selectedDate);
                                        const isToday = isSameDay(date, new Date());
                                        const dayOfWeek = date.getDay();
                                        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

                                        return (
                                            <button
                                                key={formatDate(date)}
                                                type="button"
                                                onClick={() => {
                                                    onSelectDate(date);
                                                    onClose();
                                                }}
                                                className={`flex min-h-[82px] min-w-0 flex-col items-stretch overflow-hidden border-b border-[#ff9d00]/15 px-0.5 pt-1.5 pb-1 text-left transition-colors sm:min-h-[92px] sm:px-1 ${
                                                    isSelected && !isToday
                                                        ? 'bg-[#ff9d00]/15'
                                                        : 'hover:bg-[#ff9d00]/10'
                                                }`}
                                            >
                                                <div className="mb-1 flex justify-center">
                                                    <span
                                                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums sm:h-7 sm:w-7 sm:text-sm ${
                                                            isToday
                                                                ? 'bg-gradient-to-br from-[#ff5a00] via-[#ff9d00] to-[#ffe066] font-bold text-black shadow-[0_0_14px_rgba(255,157,0,0.55)]'
                                                                : isSelected
                                                                  ? 'bg-[#ff9d00]/25 text-[#ffe066] ring-1 ring-[#ff9d00]'
                                                                  : isWeekend
                                                                    ? 'text-slate-500'
                                                                    : 'text-white'
                                                        }`}
                                                    >
                                                        {date.getDate()}
                                                    </span>
                                                </div>

                                                {score && (
                                                    <div className="flex min-w-0 flex-col gap-0.5">
                                                        <div
                                                            className={`w-full truncate rounded-[5px] px-1 py-0.5 text-center text-[9px] font-semibold tabular-nums leading-tight sm:text-[10px] ${scorePillTone(
                                                                score.score_overall
                                                            )}`}
                                                        >
                                                            {score.grade} · {Math.round(score.score_overall)}%
                                                        </div>
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                    {Array.from({ length: trailingEmpty }).map((_, i) => (
                                        <div
                                            key={`trail-${i}`}
                                            className="min-h-[82px] min-w-0 border-b border-[#ff9d00]/15 sm:min-h-[92px]"
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    </>
                )}

                {/* Watermark logo centered at bottom */}
                <div
                    className="pointer-events-none absolute inset-x-0 -bottom-2 z-[21] flex justify-center"
                    aria-hidden
                >
                    <div className="relative h-24 w-64 opacity-20 sm:h-28 sm:w-72">
                        <Image
                            src={LOGO_SRC}
                            alt=""
                            fill
                            unoptimized
                            className="object-contain object-center"
                            sizes="288px"
                        />
                    </div>
                </div>

                {/* Bottom floating pill bar */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between bg-gradient-to-t from-[#010205] via-[#010205]/85 to-transparent px-4 pt-6 pb-5">
                    <button
                        type="button"
                        onClick={handleJumpToday}
                        className="pointer-events-auto rounded-full border border-[#ff9d00]/45 bg-[#060a14]/95 px-5 py-2.5 text-sm font-semibold text-[#ffe066] shadow-[0_0_18px_rgba(255,157,0,0.2)] backdrop-blur-md transition-colors hover:border-[#ff9d00] hover:bg-[#ff9d00]/15"
                    >
                        Today
                    </button>

                    <Link
                        href="/habit/weekly-plan"
                        onClick={onClose}
                        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[#ff9d00]/45 bg-[#060a14]/95 px-4 py-2.5 text-sm font-semibold text-[#ffe066] shadow-[0_0_18px_rgba(255,157,0,0.2)] backdrop-blur-md transition-colors hover:border-[#ff9d00] hover:bg-[#ff9d00]/15"
                    >
                        <svg className="h-4 w-4 text-[#ff9d00]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={1.8}
                                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                            />
                        </svg>
                        <span>Weekly Plan</span>
                    </Link>
                </div>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return modal;
    return createPortal(modal, document.body);
}
