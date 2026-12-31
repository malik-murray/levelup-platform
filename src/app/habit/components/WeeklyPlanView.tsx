'use client';

import { useState, useEffect, useLayoutEffect, useRef, useCallback, type SyntheticEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@auth/supabaseClient';
import { formatDate } from '@/lib/habitHelpers';
import WeeklyScoreBars, { type WeeklyScores } from './WeeklyScoreBars';
import WeeklyTodoList from './WeeklyTodoList';
import {
    deleteWeeklyTodoLinkedRecords,
    syncWeeklyTodoDayAssignment,
    type WeeklyTodoItem,
} from '@/lib/habit/weeklyPlanActions';
import { neon } from '@/app/dashboard/neonTheme';
import NoteContentDisplay from '@/components/NoteContentDisplay';

type WeeklyPlan = {
    id: string;
    week_start_date: string;
    focus_intention: string | null;
    notes: string | null;
};

type WeeklyEvent = {
    id: string;
    title: string;
    date: string;
    start_time: string | null;
    end_time: string | null;
    sms_notify: boolean;
    todo_id?: string | null;
    is_done?: boolean;
};

type DailyWeekNote = {
    date: string;
    notes: string | null;
    lessons: string | null;
    ideas: string | null;
    feelings: string | null;
    reflection: string | null;
};

export default function WeeklyPlanView() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan | null>(null);
    const [events, setEvents] = useState<WeeklyEvent[]>([]);
    const [weeklyTodos, setWeeklyTodos] = useState<WeeklyTodoItem[]>([]);
    const [weeklyTodosBusy, setWeeklyTodosBusy] = useState(false);
    const [weeklyScores, setWeeklyScores] = useState<WeeklyScores | null>(null);
    const [weeklyDailyNotes, setWeeklyDailyNotes] = useState<DailyWeekNote[]>([]);

    const [focusIntention, setFocusIntention] = useState('');
    const focusIntentionRef = useRef<HTMLTextAreaElement>(null);

    const [newEventTitle, setNewEventTitle] = useState('');
    const [newEventDate, setNewEventDate] = useState('');
    const [newEventStartTime, setNewEventStartTime] = useState('');
    const [newEventEndTime, setNewEventEndTime] = useState('');

    const [newTodoTitle, setNewTodoTitle] = useState('');
    const [newTodoDate, setNewTodoDate] = useState('');

    // Selected week (Sunday)
    const getWeekStart = (date: Date): Date => {
        const d = new Date(date);
        d.setHours(0, 0, 0, 0);
        const day = d.getDay();
        const diff = d.getDate() - day;
        return new Date(d.setDate(diff));
    };
    const [selectedWeekStart, setSelectedWeekStart] = useState(() => getWeekStart(new Date()));
    const currentWeekStart = selectedWeekStart;
    const weekStartStr = formatDate(currentWeekStart);

    const handlePrevWeek = () => {
        const prev = new Date(selectedWeekStart);
        prev.setDate(prev.getDate() - 7);
        setSelectedWeekStart(prev);
    };
    const handleNextWeek = () => {
        const next = new Date(selectedWeekStart);
        next.setDate(next.getDate() + 7);
        setSelectedWeekStart(next);
    };
    const handleThisWeek = () => {
        setSelectedWeekStart(getWeekStart(new Date()));
    };

    // Get the 7 days of the week
    const getWeekDays = (): Date[] => {
        const days: Date[] = [];
        const start = new Date(currentWeekStart);
        for (let i = 0; i < 7; i++) {
            const day = new Date(start);
            day.setDate(start.getDate() + i);
            days.push(day);
        }
        return days;
    };

    const weekDays = getWeekDays();

    useEffect(() => {
        loadData();
    }, [weekStartStr]);

    useEffect(() => {
        setNewEventDate(weekStartStr);
        setNewTodoDate('');
    }, [weekStartStr]);

    const syncFocusIntentionHeight = useCallback(() => {
        const el = focusIntentionRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    }, []);

    useLayoutEffect(() => {
        if (loading) return;
        syncFocusIntentionHeight();
    }, [focusIntention, loading, syncFocusIntentionHeight]);

    const handleFocusDetailsToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
        if (!e.currentTarget.open) return;
        // Content was display:none while closed; measure after layout paints open state.
        requestAnimationFrame(() => {
            requestAnimationFrame(syncFocusIntentionHeight);
        });
    };

    const loadData = async () => {
        setLoading(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            // Load all daily notes-like content for this week
            const weekEndForNotes = new Date(selectedWeekStart);
            weekEndForNotes.setDate(weekEndForNotes.getDate() + 6);
            const weekEndStrForNotes = formatDate(weekEndForNotes);
            const { data: weekNotesData } = await supabase
                .from('habit_daily_content')
                .select('date, notes, lessons, ideas, feelings, reflection')
                .eq('user_id', user.id)
                .gte('date', weekStartStr)
                .lte('date', weekEndStrForNotes)
                .order('date', { ascending: true });
            setWeeklyDailyNotes((weekNotesData || []) as DailyWeekNote[]);

            // Load weekly events by date range first (independent of plan so they always persist)
            const weekEndForEvents = new Date(selectedWeekStart);
            weekEndForEvents.setDate(weekEndForEvents.getDate() + 6);
            const weekEndStrForEvents = formatDate(weekEndForEvents);
            const { data: eventsRaw } = await supabase
                .from('habit_weekly_events')
                .select('id, title, date, start_time, end_time, sms_notify, todo_id')
                .eq('user_id', user.id)
                .gte('date', weekStartStr)
                .lte('date', weekEndStrForEvents)
                .order('date')
                .order('start_time');
            const eventIdsWithTodo = (eventsRaw || []).map((e) => (e as { todo_id?: string }).todo_id).filter(Boolean) as string[];
            let todoIsDoneMap: Record<string, boolean> = {};
            if (eventIdsWithTodo.length > 0) {
                const { data: todosData } = await supabase
                    .from('habit_daily_todos')
                    .select('id, is_done')
                    .in('id', eventIdsWithTodo);
                if (todosData) todoIsDoneMap = Object.fromEntries(todosData.map((t) => [t.id, !!t.is_done]));
            }
            const eventsData: WeeklyEvent[] = (eventsRaw || []).map((e: Record<string, unknown>) => {
                const todoId = e.todo_id as string | undefined;
                return {
                    id: e.id,
                    title: e.title,
                    date: e.date,
                    start_time: e.start_time,
                    end_time: e.end_time,
                    sms_notify: e.sms_notify,
                    todo_id: todoId ?? null,
                    is_done: todoId ? todoIsDoneMap[todoId] ?? false : false,
                } as WeeklyEvent;
            });
            setEvents(eventsData);

            // Load or create weekly plan
            const { data: loadedPlan, error: planLoadError } = await supabase
                .from('habit_weekly_plans')
                .select('*')
                .eq('user_id', user.id)
                .eq('week_start_date', weekStartStr)
                .maybeSingle();

            let planData = loadedPlan;
            if (planLoadError && planLoadError.code !== 'PGRST116') {
                // PGRST116 is "not found" which is expected if no plan exists
                console.error('Error loading weekly plan:', planLoadError);
            }

            if (!planData) {
                // Create new weekly plan
                const { data: newPlan, error: planCreateError } = await supabase
                    .from('habit_weekly_plans')
                    .insert({
                        user_id: user.id,
                        week_start_date: weekStartStr,
                        focus_intention: null,
                        notes: null,
                    })
                    .select()
                    .single();
                
                if (planCreateError) {
                    console.error('Error creating weekly plan:', planCreateError);
                    throw planCreateError;
                }
                
                planData = newPlan;
            }

            if (planData) {
                setWeeklyPlan(planData);
                setFocusIntention(planData.focus_intention || '');

                const { data: weeklyItemsRaw } = await supabase
                    .from('habit_weekly_items')
                    .select(`
                        id,
                        title,
                        sort_order,
                        status,
                        habit_weekly_item_days (
                            id,
                            date,
                            completed,
                            todo_id
                        )
                    `)
                    .eq('weekly_plan_id', planData.id)
                    .eq('user_id', user.id)
                    .or('item_type.eq.todo,item_type.is.null')
                    .order('sort_order');

                const weeklyTodosData: WeeklyTodoItem[] = (weeklyItemsRaw || []).map((item) => {
                    const days = (item.habit_weekly_item_days || []) as Array<{
                        id: string;
                        date: string;
                        completed: boolean;
                        todo_id: string | null;
                    }>;
                    const primaryDay = days[0] ?? null;
                    const isDone = item.status === 'done' || (primaryDay?.completed ?? false);
                    return {
                        id: item.id,
                        title: item.title,
                        sort_order: item.sort_order ?? 0,
                        status: item.status ?? 'not_started',
                        assigned_date: primaryDay?.date ?? null,
                        item_day_id: primaryDay?.id ?? null,
                        todo_id: primaryDay?.todo_id ?? null,
                        is_done: isDone,
                    };
                });
                setWeeklyTodos(weeklyTodosData);

                // Compute weekly scores from habit_daily_scores (events already loaded above)
                const weekEnd = new Date(currentWeekStart);
                weekEnd.setDate(weekEnd.getDate() + 6);
                const weekEndStr = formatDate(weekEnd);
                const { data: dailyScores } = await supabase
                    .from('habit_daily_scores')
                    .select('date, score_overall, score_habits, score_priorities, score_todos')
                    .eq('user_id', user.id)
                    .gte('date', weekStartStr)
                    .lte('date', weekEndStr);
                const todayStr = formatDate(new Date());
                const scoresUpToToday = (dailyScores || []).filter((d: { date: string }) => d.date <= todayStr);
                if (scoresUpToToday.length > 0) {
                    const avgOverall = Math.round(scoresUpToToday.reduce((s: number, d: { score_overall?: number }) => s + (d.score_overall || 0), 0) / scoresUpToToday.length);
                    const avgHabits = Math.round(scoresUpToToday.reduce((s: number, d: { score_habits?: number }) => s + (d.score_habits || 0), 0) / scoresUpToToday.length);
                    const avgPriorities = Math.round(scoresUpToToday.reduce((s: number, d: { score_priorities?: number }) => s + (d.score_priorities || 0), 0) / scoresUpToToday.length);
                    const avgTodos = Math.round(scoresUpToToday.reduce((s: number, d: { score_todos?: number }) => s + (d.score_todos || 0), 0) / scoresUpToToday.length);
                    const eventsUpToToday = eventsData.filter((e: WeeklyEvent) => e.date <= todayStr);
                    const eventsCompleted = eventsUpToToday.filter((e: WeeklyEvent) => e.is_done).length;
                    const eventsScore = eventsUpToToday.length > 0 ? Math.round((eventsCompleted / eventsUpToToday.length) * 100) : 0;
                    setWeeklyScores({
                        avg_daily_score: avgOverall,
                        weekly_habits_score: avgHabits,
                        weekly_todos_score: avgTodos,
                        weekly_events_score: eventsScore,
                        // Avg Daily is already a composite; keep weights simple and ensure non-future days only.
                        score_overall: Math.round((avgOverall * 0.4 + avgHabits * 0.25 + avgTodos * 0.25 + eventsScore * 0.1)),
                    });
                } else {
                    setWeeklyScores(null);
                }
            }
        } catch (error) {
            console.error('Error loading weekly plan:', error);
        } finally {
            setLoading(false);
        }
    };

    const saveFocus = async () => {
        if (!weeklyPlan) return;
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            await supabase
                .from('habit_weekly_plans')
                .update({
                    focus_intention: focusIntention || null,
                })
                .eq('id', weeklyPlan.id);
        } catch (error) {
            console.error('Error saving focus:', error);
        }
    };

    const formatEventTimeShort = (start: string | null, end: string | null): string => {
        const fmt = (t: string) => {
            const [h, m] = t.slice(0, 5).split(':').map(Number);
            const hour = h % 12 || 12;
            const ampm = h < 12 ? 'am' : 'pm';
            return m ? `${hour}:${String(m).padStart(2, '0')}${ampm}` : `${hour}${ampm}`;
        };
        if (start && end) return `${fmt(start)}-${fmt(end)}`;
        if (start) return fmt(start);
        return '';
    };

    const handleAddEvent = async () => {
        if (!newEventTitle.trim() || !weeklyPlan) return;
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;
            const eventDate = newEventDate || weekStartStr;
            const { data: newEvent, error } = await supabase
                .from('habit_weekly_events')
                .insert({
                    user_id: user.id,
                    weekly_plan_id: weeklyPlan.id,
                    title: newEventTitle.trim(),
                    date: eventDate,
                    start_time: newEventStartTime || null,
                    end_time: newEventEndTime || null,
                    sms_notify: false,
                })
                .select()
                .single();
            if (!error && newEvent) {
                setNewEventTitle('');
                setNewEventStartTime('');
                setNewEventEndTime('');
                const timeLabel = formatEventTimeShort(newEvent.start_time, newEvent.end_time);
                const todoTitle = timeLabel ? `(${timeLabel}) ${newEvent.title}` : newEvent.title;
                // Create todo on that day for two-way sync (title includes time for daily list)
                const { data: newTodo } = await supabase
                    .from('habit_daily_todos')
                    .insert({
                        user_id: user.id,
                        date: eventDate,
                        title: todoTitle,
                        is_done: false,
                        weekly_event_id: newEvent.id,
                    })
                    .select('id')
                    .single();
                if (newTodo) {
                    await supabase
                        .from('habit_weekly_events')
                        .update({ todo_id: newTodo.id })
                        .eq('id', newEvent.id);
                }
                const addedEvent = { ...newEvent, todo_id: newTodo?.id ?? null, is_done: false };
                setEvents(prev => {
                    const next = [...prev, addedEvent];
                    setWeeklyScores(s => {
                        if (!s) return s;
                        const todayStr = formatDate(new Date());
                        const eligible = next.filter(e => e.date <= todayStr);
                        const eventsScore = eligible.length > 0 ? Math.round((eligible.filter(e => e.is_done).length / eligible.length) * 100) : 0;
                        return {
                            ...s,
                            weekly_events_score: eventsScore,
                            score_overall: Math.round(s.avg_daily_score * 0.4 + s.weekly_habits_score * 0.25 + s.weekly_todos_score * 0.25 + eventsScore * 0.1),
                        };
                    });
                    return next;
                });
            }
        } catch (error) {
            console.error('Error adding event:', error);
        }
    };

    const handleToggleEventCompletion = async (ev: WeeklyEvent, completed: boolean) => {
        if (!ev.todo_id) return;
        try {
            await supabase
                .from('habit_daily_todos')
                .update({ is_done: completed, completed_at: completed ? new Date().toISOString() : null })
                .eq('id', ev.todo_id);
            const nextEvents = events.map(e => e.id === ev.id ? { ...e, is_done: completed } : e);
            setEvents(nextEvents);
            setWeeklyScores(prev => {
                if (!prev) return prev;
                const todayStr = formatDate(new Date());
                const eligible = nextEvents.filter(e => e.date <= todayStr);
                const completedCount = eligible.filter(e => e.is_done).length;
                const eventsScore = eligible.length > 0 ? Math.round((completedCount / eligible.length) * 100) : 0;
                return {
                    ...prev,
                    weekly_events_score: eventsScore,
                    score_overall: Math.round(prev.avg_daily_score * 0.4 + prev.weekly_habits_score * 0.25 + prev.weekly_todos_score * 0.25 + eventsScore * 0.1),
                };
            });
        } catch (err) {
            console.error('Error toggling event completion:', err);
        }
    };

    const handleAddWeeklyTodo = async () => {
        if (!newTodoTitle.trim() || !weeklyPlan) return;
        setWeeklyTodosBusy(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            const nextSortOrder = weeklyTodos.length > 0
                ? Math.max(...weeklyTodos.map((t) => t.sort_order)) + 1
                : 0;
            const assignedDate = newTodoDate || null;

            const { data: newItem, error } = await supabase
                .from('habit_weekly_items')
                .insert({
                    user_id: user.id,
                    weekly_plan_id: weeklyPlan.id,
                    title: newTodoTitle.trim(),
                    item_type: 'todo',
                    status: 'not_started',
                    sort_order: nextSortOrder,
                })
                .select('id, title, sort_order, status')
                .single();

            if (error || !newItem) throw error;

            let itemDayId: string | null = null;
            let todoId: string | null = null;
            if (assignedDate) {
                const linked = await syncWeeklyTodoDayAssignment(
                    user.id,
                    newItem.id,
                    newItem.title,
                    assignedDate
                );
                itemDayId = linked.itemDayId;
                todoId = linked.todoId;
            }

            setWeeklyTodos((prev) => [
                ...prev,
                {
                    id: newItem.id,
                    title: newItem.title,
                    sort_order: newItem.sort_order ?? nextSortOrder,
                    status: 'not_started',
                    assigned_date: assignedDate,
                    item_day_id: itemDayId,
                    todo_id: todoId,
                    is_done: false,
                },
            ]);
            setNewTodoTitle('');
            setNewTodoDate('');
        } catch (error) {
            console.error('Error adding weekly todo:', error);
        } finally {
            setWeeklyTodosBusy(false);
        }
    };

    const handleToggleWeeklyTodo = async (todo: WeeklyTodoItem, completed: boolean) => {
        setWeeklyTodosBusy(true);
        try {
            const completedAt = completed ? new Date().toISOString() : null;
            const nextStatus = completed ? 'done' : 'not_started';

            if (todo.todo_id) {
                await supabase
                    .from('habit_daily_todos')
                    .update({ is_done: completed, completed_at: completedAt })
                    .eq('id', todo.todo_id);
            }
            if (todo.item_day_id) {
                await supabase
                    .from('habit_weekly_item_days')
                    .update({ completed, completed_at: completedAt })
                    .eq('id', todo.item_day_id);
            }
            await supabase
                .from('habit_weekly_items')
                .update({ status: nextStatus })
                .eq('id', todo.id);

            setWeeklyTodos((prev) =>
                prev.map((t) =>
                    t.id === todo.id ? { ...t, is_done: completed, status: nextStatus } : t
                )
            );
        } catch (error) {
            console.error('Error toggling weekly todo:', error);
        } finally {
            setWeeklyTodosBusy(false);
        }
    };

    const handleDeleteWeeklyTodo = async (todo: WeeklyTodoItem) => {
        if (!confirm('Delete this to-do?')) return;
        setWeeklyTodosBusy(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            await deleteWeeklyTodoLinkedRecords(user.id, todo.todo_id, todo.item_day_id);
            await supabase.from('habit_weekly_items').delete().eq('id', todo.id).eq('user_id', user.id);
            setWeeklyTodos((prev) => prev.filter((t) => t.id !== todo.id));
        } catch (error) {
            console.error('Error deleting weekly todo:', error);
        } finally {
            setWeeklyTodosBusy(false);
        }
    };

    const handleDeleteEvent = async (eventId: string) => {
        if (!confirm('Delete this event?')) return;
        try {
            const ev = events.find(e => e.id === eventId);
            const { data } = await supabase.from('habit_weekly_events').select('todo_id').eq('id', eventId).single();
            if (data?.todo_id) {
                await supabase.from('habit_daily_todos').delete().eq('id', data.todo_id);
            }
            await supabase.from('habit_weekly_events').delete().eq('id', eventId);
            setEvents(prev => {
                const next = prev.filter(e => e.id !== eventId);
                setWeeklyScores(s => {
                    if (!s) return s;
                    const todayStr = formatDate(new Date());
                    const eligible = next.filter(e => e.date <= todayStr);
                    const eventsScore = eligible.length > 0 ? Math.round((eligible.filter(e => e.is_done).length / eligible.length) * 100) : 0;
                    return {
                        ...s,
                        weekly_events_score: eventsScore,
                        score_overall: Math.round(s.avg_daily_score * 0.4 + s.weekly_habits_score * 0.25 + s.weekly_todos_score * 0.25 + eventsScore * 0.1),
                    };
                });
                return next;
            });
        } catch (error) {
            console.error('Error deleting event:', error);
        }
    };

    // Calendar sync placeholder - would need Google Calendar API etc.
    // TODO: Add calendar integration when API is available

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-16">
                <div className="mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[#ff9d00] border-t-transparent" />
                <p className="text-sm text-slate-400">Loading…</p>
            </div>
        );
    }

    const weekRange = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

    const notesByDate = new Map(weeklyDailyNotes.map((n) => [n.date, n]));

    return (
        <div className="space-y-6">
            {/* Open, boxless week switcher matching the Dashboard date bar */}
            <div className="flex w-full items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={handlePrevWeek}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#ff9d00]/80 transition hover:bg-[#ff9d00]/15 hover:text-[#ffe066]"
                    aria-label="Previous week"
                >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
                    </svg>
                </button>
                <div className="flex min-w-0 flex-col items-center justify-center">
                    <button
                        type="button"
                        onClick={handleThisWeek}
                        className="truncate text-center text-xl font-bold tracking-tight text-[#ffe066] transition hover:opacity-90 sm:text-2xl"
                        style={{ textShadow: '0 0 18px rgba(255,157,0,0.3)' }}
                    >
                        {weekRange}
                    </button>
                    <span className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ff9d00]/70">
                        Weekly Plan
                    </span>
                </div>
                <button
                    type="button"
                    onClick={handleNextWeek}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#ff9d00]/80 transition hover:bg-[#ff9d00]/15 hover:text-[#ffe066]"
                    aria-label="Next week"
                >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5l7 7-7 7" />
                    </svg>
                </button>
            </div>

            {/* Weekly Score — clean divider-style collapsible matching Dashboard Score breakdown */}
            <section className="min-w-0 overflow-hidden border-y border-[#ff9d00]/20">
                <details open className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-1 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-[#ff9d00]/90 transition-colors hover:bg-[#ff9d00]/5">
                        <span>Weekly Breakdown</span>
                        <svg className="h-4 w-4 text-[#ff9d00] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </summary>
                    <div className="px-1 pb-2">
                        <WeeklyScoreBars scores={weeklyScores} />
                    </div>
                </details>
            </section>

            {/* This Week's Focus */}
            <section className={`${neon.panel} p-4 sm:p-5`}>
                <details open className="group" onToggle={handleFocusDetailsToggle}>
                    <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold text-[#ffe066]">
                        <span>This Week&apos;s Focus</span>
                        <svg className="h-5 w-5 text-[#ff9d00] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </summary>
                    <div className="mt-3 space-y-2">
                        <label className="block text-xs font-medium uppercase tracking-wider text-slate-400">
                            Weekly Intention / Theme
                        </label>
                        <textarea aria-label="Weekly focus"
                            ref={focusIntentionRef}
                            value={focusIntention}
                            onChange={(e) => setFocusIntention(e.target.value)}
                            onBlur={saveFocus}
                            placeholder="What's your focus this week? (one sentence)"
                            rows={1}
                            className="min-h-[3rem] w-full resize-none overflow-hidden rounded-xl border border-[#ff9d00]/25 bg-[#03060f]/90 px-3.5 py-2.5 text-sm leading-normal text-white placeholder-slate-500 focus:border-[#ff9d00]/60 focus:outline-none focus:ring-1 focus:ring-[#ff9d00]/30"
                        />
                    </div>
                </details>
            </section>

            {/* Weekly To-Do List */}
            <section className={`${neon.panel} p-4 sm:p-5`}>
                <details open className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold text-[#a7f3d0]">
                        <span>Weekly To-Do List</span>
                        <svg className="h-5 w-5 text-[#ff9d00] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </summary>
                    <div className="mt-3 space-y-3">
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ff9d00]/20 bg-[#060a14]/70 p-2.5">
                            <input aria-label="New weekly to-do"
                                type="text"
                                value={newTodoTitle}
                                onChange={(e) => setNewTodoTitle(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleAddWeeklyTodo();
                                }}
                                placeholder="Add a weekly to-do..."
                                className="min-w-[140px] flex-1 rounded-lg border border-[#ff9d00]/25 bg-[#03060f]/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#ff9d00]/60 focus:outline-none"
                            />
                            <select aria-label="Weekly to-do day"
                                value={newTodoDate}
                                onChange={(e) => setNewTodoDate(e.target.value)}
                                className="rounded-lg border border-[#ff9d00]/25 bg-[#03060f]/90 px-2.5 py-2 text-sm text-slate-200 focus:border-[#ff9d00]/60 focus:outline-none"
                            >
                                <option value="">No day</option>
                                {weekDays.map((d) => (
                                    <option key={formatDate(d)} value={formatDate(d)}>
                                        {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                    </option>
                                ))}
                            </select>
                            <button
                                onClick={handleAddWeeklyTodo}
                                disabled={weeklyTodosBusy || !newTodoTitle.trim()}
                                className="rounded-full bg-[#ff9d00] px-4 py-2 text-sm font-semibold text-black shadow-[0_0_16px_rgba(255,157,0,0.3)] transition hover:bg-[#ffb020] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                Add To-Do
                            </button>
                        </div>
                        <WeeklyTodoList
                            todos={weeklyTodos}
                            busy={weeklyTodosBusy}
                            onToggle={handleToggleWeeklyTodo}
                            onDelete={handleDeleteWeeklyTodo}
                        />
                    </div>
                </details>
            </section>

            {/* Weekly Events */}
            <section className={`${neon.panel} p-4 sm:p-5`}>
                <details open className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold text-[#93c5fd]">
                        <span>Weekly Events &amp; Appointments</span>
                        <svg className="h-5 w-5 text-[#ff9d00] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </summary>
                    <div className="mt-3 space-y-3">
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ff9d00]/20 bg-[#060a14]/70 p-2.5">
                            <input aria-label="New weekly event"
                                type="text"
                                value={newEventTitle}
                                onChange={(e) => setNewEventTitle(e.target.value)}
                                placeholder="Add an event..."
                                className="min-w-[140px] flex-1 rounded-lg border border-[#ff9d00]/25 bg-[#03060f]/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#ff9d00]/60 focus:outline-none"
                            />
                            <select aria-label="Weekly event day"
                                value={newEventDate}
                                onChange={(e) => setNewEventDate(e.target.value)}
                                className="rounded-lg border border-[#ff9d00]/25 bg-[#03060f]/90 px-2.5 py-2 text-sm text-slate-200 focus:border-[#ff9d00]/60 focus:outline-none"
                            >
                                {weekDays.map(d => (
                                    <option key={formatDate(d)} value={formatDate(d)}>
                                        {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                    </option>
                                ))}
                            </select>
                            <input aria-label="Weekly event start time"
                                type="time"
                                value={newEventStartTime}
                                onChange={(e) => setNewEventStartTime(e.target.value)}
                                className="rounded border border-slate-700 bg-slate-800 px-2 py-2 text-sm"
                            />
                            <input aria-label="Weekly event end time"
                                type="time"
                                value={newEventEndTime}
                                onChange={(e) => setNewEventEndTime(e.target.value)}
                                className="rounded border border-slate-700 bg-slate-800 px-2 py-2 text-sm"
                            />
                            <button
                                onClick={handleAddEvent}
                                className="px-4 py-2 rounded bg-amber-500 text-black text-sm font-semibold hover:bg-amber-400"
                            >
                                Add Event
                            </button>
                        </div>
                        <ul className="space-y-2">
                            {events.map(ev => (
                                <li
                                    key={ev.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => router.push(`/habit/weekly-plan/${ev.id}/edit`)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            router.push(`/habit/weekly-plan/${ev.id}/edit`);
                                        }
                                    }}
                                    className="flex items-center gap-3 p-3 rounded border border-slate-700 bg-slate-900/50 min-h-[44px] cursor-pointer transition-colors hover:border-slate-600 hover:bg-slate-900/80"
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!ev.is_done}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => handleToggleEventCompletion(ev, e.target.checked)}
                                        disabled={!ev.todo_id}
                                        aria-label={`Mark ${ev.title} complete`}
                                        className="h-5 w-5 shrink-0 rounded border-slate-600 text-amber-500 focus:ring-amber-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <span className={`font-medium block ${ev.is_done ? 'line-through text-slate-500' : 'text-slate-200'}`}>
                                            {ev.title}
                                        </span>
                                        <span className="text-xs text-slate-400">
                                            {new Date(ev.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                            {ev.start_time && ` • ${ev.start_time.slice(0, 5)}`}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            router.push(`/habit/weekly-plan/${ev.id}/edit`);
                                        }}
                                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#ff9d00]/30 text-[#ff9d00]/80 transition hover:border-[#ff9d00]/60 hover:text-[#ffe066] shrink-0"
                                        aria-label={`Edit ${ev.title}`}
                                    >
                                        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={2}
                                                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                                            />
                                        </svg>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteEvent(ev.id);
                                        }}
                                        className="text-red-400 hover:text-red-300 text-sm shrink-0"
                                    >
                                        Delete
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {events.length === 0 && (
                            <p className="text-sm text-slate-500 text-center py-2">No events scheduled.</p>
                        )}
                        <p className="text-xs text-slate-500">
                            Calendar sync: placeholder for future Google Calendar integration.
                        </p>
                    </div>
                </details>
            </section>

            {/* Weekly Notes (aggregated from daily content) */}
            <section className={`${neon.panel} p-4`}>
                <details open className="group">
                    <summary className="mb-3 flex cursor-pointer list-none items-center justify-between text-lg font-bold text-[#ff9d00]/95">
                        <span>Weekly Notes</span>
                        <svg className="h-5 w-5 text-[#ff9d00] transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </summary>
                    <div className="mt-3 space-y-3">
                        {weekDays.map((day) => {
                            const dateStr = formatDate(day);
                            const entry = notesByDate.get(dateStr);
                            const sections = [
                                { label: 'Notes', value: entry?.notes },
                                { label: 'Lessons', value: entry?.lessons },
                                { label: 'Ideas', value: entry?.ideas },
                                { label: 'Feelings', value: entry?.feelings },
                                { label: 'Reflection', value: entry?.reflection },
                            ].filter((s) => !!s.value && s.value.trim().length > 0);

                            return (
                                <div key={dateStr} className="rounded border border-slate-700 bg-slate-900/50 p-3">
                                    <div className="text-sm font-semibold text-slate-200 mb-2">
                                        {day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                                    </div>
                                    {sections.length === 0 ? (
                                        <p className="text-xs text-slate-500">No notes for this day.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {sections.map((s) => (
                                                <div key={`${dateStr}-${s.label}`}>
                                                    <div className="text-xs font-medium text-slate-400">{s.label}</div>
                                                    <NoteContentDisplay value={s.value ?? ''} />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </details>
            </section>
        </div>
    );
}

