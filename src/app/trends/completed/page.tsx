'use client';

import { useEffect, useMemo, useState } from 'react';
import { Outfit } from 'next/font/google';
import { supabase } from '@auth/supabaseClient';
import { formatDate, getWeekStart } from '@/lib/habitHelpers';
import { neon } from '@/app/dashboard/neonTheme';
import TrendsLayoutShell from '@/app/trends/components/TrendsLayoutShell';

const outfit = Outfit({ subsets: ['latin'], weight: ['400', '600', '700', '800'] });

type CompletedPriority = {
    id: string;
    date: string;
    text: string;
    completed_at: string | null;
};

type CompletedTodo = {
    id: string;
    date: string;
    title: string;
    completed_at: string | null;
};

type HabitTemplateRow = {
    id: string;
    name: string;
    icon: string | null;
    is_bad_habit?: boolean | null;
};

type HabitEntryRow = {
    habit_template_id: string;
    date: string;
};

type RepeatedHabit = {
    id: string;
    name: string;
    icon: string;
    count: number;
};

function formatDayShort(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatWeekRange(weekStart: Date): string {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 6);
    const startLabel = weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endLabel = end.toLocaleDateString('en-US', {
        month: weekStart.getMonth() === end.getMonth() ? undefined : 'short',
        day: 'numeric',
        year: 'numeric',
    });
    return `${startLabel} – ${endLabel}`;
}

export default function TrendsWeeklyCompletedPage() {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [userId, setUserId] = useState<string | null>(null);
    const [authChecked, setAuthChecked] = useState(false);
    const [weekStart, setWeekStart] = useState<Date>(() => getWeekStart(new Date()));
    const [loading, setLoading] = useState(true);

    const [priorities, setPriorities] = useState<CompletedPriority[]>([]);
    const [habits, setHabits] = useState<RepeatedHabit[]>([]);
    const [todos, setTodos] = useState<CompletedTodo[]>([]);

    useEffect(() => {
        let active = true;
        supabase.auth.getUser().then(({ data: { user } }) => {
            if (!active) return;
            if (!user) {
                window.location.href = '/login';
                return;
            }
            setUserId(user.id);
            setAuthChecked(true);
        });
        return () => {
            active = false;
        };
    }, []);

    const weekRange = useMemo(() => {
        const end = new Date(weekStart);
        end.setDate(end.getDate() + 6);
        return {
            startStr: formatDate(weekStart),
            endStr: formatDate(end),
            label: formatWeekRange(weekStart),
        };
    }, [weekStart]);

    const isCurrentWeek = useMemo(() => {
        const current = getWeekStart(new Date());
        return formatDate(current) === weekRange.startStr;
    }, [weekRange.startStr]);

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        setLoading(true);

        (async () => {
            try {
                const [
                    { data: priorityRows },
                    { data: templateRows },
                    { data: entryRows },
                    { data: todoRows },
                ] = await Promise.all([
                    supabase
                        .from('habit_daily_priorities')
                        .select('id, date, text, completed_at')
                        .eq('user_id', userId)
                        .eq('completed', true)
                        .gte('date', weekRange.startStr)
                        .lte('date', weekRange.endStr)
                        .order('date', { ascending: false })
                        .order('sort_order', { ascending: true }),
                    supabase
                        .from('habit_templates')
                        .select('id, name, icon, is_bad_habit')
                        .eq('user_id', userId),
                    supabase
                        .from('habit_daily_entries')
                        .select('habit_template_id, date')
                        .eq('user_id', userId)
                        .eq('status', 'checked')
                        .gte('date', weekRange.startStr)
                        .lte('date', weekRange.endStr),
                    supabase
                        .from('habit_daily_todos')
                        .select('id, date, title, completed_at')
                        .eq('user_id', userId)
                        .eq('is_done', true)
                        .gte('date', weekRange.startStr)
                        .lte('date', weekRange.endStr)
                        .order('date', { ascending: false })
                        .order('completed_at', { ascending: false }),
                ]);

                if (cancelled) return;

                const templates = (templateRows as HabitTemplateRow[] | null) ?? [];
                const templateById = new Map<string, HabitTemplateRow>();
                const habitNameSet = new Set<string>();
                for (const t of templates) {
                    templateById.set(t.id, t);
                    if (t.name?.trim()) {
                        habitNameSet.add(t.name.trim().toLowerCase());
                    }
                }

                // Aggregate completed habits by template id (count unique dates completed)
                const habitDatesById = new Map<string, Set<string>>();
                for (const entry of (entryRows as HabitEntryRow[] | null) ?? []) {
                    const tpl = templateById.get(entry.habit_template_id);
                    if (!tpl || tpl.is_bad_habit) continue;
                    const dates = habitDatesById.get(entry.habit_template_id) ?? new Set<string>();
                    dates.add(entry.date);
                    habitDatesById.set(entry.habit_template_id, dates);
                }

                const aggregatedHabits: RepeatedHabit[] = Array.from(habitDatesById.entries())
                    .map(([id, dates]) => {
                        const tpl = templateById.get(id)!;
                        return {
                            id,
                            name: tpl.name,
                            icon: tpl.icon || '•',
                            count: dates.size,
                        };
                    })
                    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

                // Exclude habits from completed To-Dos
                const filteredTodos = ((todoRows as CompletedTodo[] | null) ?? []).filter((t) => {
                    const normalized = t.title?.trim().toLowerCase();
                    if (!normalized) return false;
                    return !habitNameSet.has(normalized);
                });

                setPriorities((priorityRows as CompletedPriority[] | null) ?? []);
                setHabits(aggregatedHabits);
                setTodos(filteredTodos);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [userId, weekRange.startStr, weekRange.endStr]);

    const shiftWeek = (deltaWeeks: number) => {
        setWeekStart((prev) => {
            const next = new Date(prev);
            next.setDate(next.getDate() + deltaWeeks * 7);
            return next;
        });
    };

    if (!authChecked) {
        return (
            <main className={`${outfit.className} flex min-h-dvh items-center justify-center bg-[#010205] text-white`}>
                <div className="text-center">
                    <div
                        className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[#ff9d00] border-t-transparent"
                        aria-hidden
                    />
                    <p className="text-sm text-slate-400">Loading…</p>
                </div>
            </main>
        );
    }

    const totalHabitReps = habits.reduce((sum, h) => sum + h.count, 0);

    return (
        <div className={`${outfit.className} min-w-0 max-w-full overflow-x-clip`}>
            <TrendsLayoutShell
                title="Weekly tasks complete"
                subtitle="Completed priorities, repeated habits, and to-dos for the week"
                sidebarOpen={sidebarOpen}
                setSidebarOpen={setSidebarOpen}
            >
                <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
                    {/* Week switcher */}
                    <div className={`${neon.panel} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
                        <button
                            type="button"
                            onClick={() => shiftWeek(-1)}
                            className="rounded-lg border border-[#ff9d00]/40 bg-[#060a14]/90 px-3 py-1.5 text-sm font-medium text-[#ffe066] transition hover:bg-[#ff9d00]/15"
                        >
                            ← Prev week
                        </button>
                        <div className="flex flex-wrap items-center justify-center gap-2 text-center">
                            <span className="text-sm font-bold text-white sm:text-base">{weekRange.label}</span>
                            {!isCurrentWeek && (
                                <button
                                    type="button"
                                    onClick={() => setWeekStart(getWeekStart(new Date()))}
                                    className="rounded-full border border-[#ff9d00]/40 bg-[#ff9d00]/15 px-2.5 py-0.5 text-xs font-semibold text-[#ffe066] transition hover:bg-[#ff9d00]/25"
                                >
                                    This week
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => shiftWeek(1)}
                            className="rounded-lg border border-[#ff9d00]/40 bg-[#060a14]/90 px-3 py-1.5 text-sm font-medium text-[#ffe066] transition hover:bg-[#ff9d00]/15"
                        >
                            Next week →
                        </button>
                    </div>

                    {loading ? (
                        <div className={`${neon.panel} py-16 text-center text-sm text-slate-400`}>
                            Loading completed tasks…
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                            {/* 1. Priorities */}
                            <section className={`${neon.panel} flex min-w-0 flex-col overflow-hidden`}>
                                <div className="flex items-center justify-between border-b border-[#ff9d00]/25 px-4 py-3">
                                    <h2 className="text-lg font-bold text-[#ffe066]">Priorities</h2>
                                    <span className="rounded-full bg-[#ff9d00]/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#ffe066]">
                                        {priorities.length}
                                    </span>
                                </div>
                                <div className="flex-1 p-4">
                                    {priorities.length === 0 ? (
                                        <p className="text-sm text-slate-500">No completed priorities this week.</p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {priorities.map((item) => (
                                                <li
                                                    key={item.id}
                                                    className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-[#ff9d00]/20 bg-[#060a14]/80 px-3 py-2"
                                                >
                                                    <span className="min-w-0 flex-1 break-words text-sm text-white">
                                                        {item.text}
                                                    </span>
                                                    <span className="shrink-0 text-[11px] font-medium text-slate-400">
                                                        {formatDayShort(item.date)}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </section>

                            {/* 2. Habits (aggregated with repeat count) */}
                            <section className={`${neon.panel} flex min-w-0 flex-col overflow-hidden`}>
                                <div className="flex items-center justify-between border-b border-[#ff9d00]/25 px-4 py-3">
                                    <h2 className="text-lg font-bold text-[#93c5fd]">Habits</h2>
                                    <span className="rounded-full bg-[#93c5fd]/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#93c5fd]">
                                        {habits.length} · {totalHabitReps}×
                                    </span>
                                </div>
                                <div className="flex-1 p-4">
                                    {habits.length === 0 ? (
                                        <p className="text-sm text-slate-500">No completed habits this week.</p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {habits.map((habit) => (
                                                <li
                                                    key={habit.id}
                                                    className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[#93c5fd]/20 bg-[#060a14]/80 px-3 py-2"
                                                >
                                                    <span className="flex min-w-0 flex-1 items-center gap-2">
                                                        <span className="shrink-0 text-base" aria-hidden>
                                                            {habit.icon}
                                                        </span>
                                                        <span className="min-w-0 break-words text-sm text-white">
                                                            {habit.name}
                                                        </span>
                                                    </span>
                                                    <span className="shrink-0 rounded-full bg-[#93c5fd]/20 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#93c5fd]">
                                                        {habit.count}×
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </section>

                            {/* 3. To-Do (excluding habits) */}
                            <section className={`${neon.panel} flex min-w-0 flex-col overflow-hidden`}>
                                <div className="flex items-center justify-between border-b border-[#ff9d00]/25 px-4 py-3">
                                    <h2 className="text-lg font-bold text-[#a7f3d0]">To-Do</h2>
                                    <span className="rounded-full bg-[#a7f3d0]/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#a7f3d0]">
                                        {todos.length}
                                    </span>
                                </div>
                                <div className="flex-1 p-4">
                                    {todos.length === 0 ? (
                                        <p className="text-sm text-slate-500">No completed to-dos this week.</p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {todos.map((item) => (
                                                <li
                                                    key={item.id}
                                                    className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-[#a7f3d0]/20 bg-[#060a14]/80 px-3 py-2"
                                                >
                                                    <span className="min-w-0 flex-1 break-words text-sm text-white">
                                                        {item.title}
                                                    </span>
                                                    <span className="shrink-0 text-[11px] font-medium text-slate-400">
                                                        {formatDayShort(item.date)}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </section>
                        </div>
                    )}
                </main>
            </TrendsLayoutShell>
        </div>
    );
}
