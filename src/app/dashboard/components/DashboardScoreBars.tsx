'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

export type DashboardScores = {
    score_overall: number;
    score_habits: number;
    score_priorities: number;
    score_todos: number;
    score_physical: number;
    score_mental: number;
    score_spiritual: number;
    score_morning: number;
    score_afternoon: number;
    score_evening: number;
    grade?: string;
};

type BarItem = {
    key: Exclude<keyof DashboardScores, 'grade'>;
    label: string;
    color: string;
    textColor: string;
};

const SCORE_GROUPS: { title: string; items: readonly BarItem[] }[] = [
    {
        title: 'Core',
        items: [
            { key: 'score_overall', label: 'Overall', color: 'from-[#ff5a00] to-[#ffea8a]', textColor: 'text-[#ffcc66]' },
            { key: 'score_priorities', label: 'Priorities', color: 'from-amber-500 to-amber-200', textColor: 'text-amber-200' },
            { key: 'score_habits', label: 'Habits', color: 'from-[#3b82f6] to-[#93c5fd]', textColor: 'text-[#93c5fd]' },
            { key: 'score_todos', label: 'To-dos', color: 'from-[#10b981] to-[#a7f3d0]', textColor: 'text-[#6ee7b7]' },
        ],
    },
    {
        title: 'Time of day',
        items: [
            { key: 'score_morning', label: 'Morning', color: 'from-[#f59e0b] to-[#fde68a]', textColor: 'text-[#fcd34d]' },
            { key: 'score_afternoon', label: 'Afternoon', color: 'from-[#ea580c] to-[#fdba74]', textColor: 'text-[#fb923c]' },
            { key: 'score_evening', label: 'Evening', color: 'from-[#c2410c] to-[#fed7aa]', textColor: 'text-[#fdba74]' },
        ],
    },
    {
        title: 'Categories',
        items: [
            { key: 'score_mental', label: 'Mental', color: 'from-[#9333ea] to-[#d8b4fe]', textColor: 'text-[#c084fc]' },
            { key: 'score_physical', label: 'Physical', color: 'from-[#2563eb] to-[#93c5fd]', textColor: 'text-[#60a5fa]' },
            { key: 'score_spiritual', label: 'Spiritual', color: 'from-[#d97706] to-[#fde68a]', textColor: 'text-[#fbbf24]' },
        ],
    },
];

const ALL_BARS: readonly BarItem[] = SCORE_GROUPS.flatMap((g) => g.items);

export default function DashboardScoreBars({ scores }: { scores: DashboardScores | null }) {
    const [activeGlowKeys, setActiveGlowKeys] = useState<Record<string, boolean>>({});
    const prevScoresRef = useRef<DashboardScores | null>(null);

    const scoreKey = useMemo(
        () =>
            scores
                ? ALL_BARS.map(({ key }) => `${key}:${Math.round(Math.min(100, Math.max(0, scores[key])))}`).join('|')
                : null,
        [scores],
    );

    useEffect(() => {
        if (!scores) {
            prevScoresRef.current = null;
            return;
        }

        const prev = prevScoresRef.current;
        prevScoresRef.current = scores;
        if (!prev) return;

        const changed = ALL_BARS.filter(({ key }) => Math.round(prev[key]) !== Math.round(scores[key])).map(
            ({ key }) => key,
        );
        if (changed.length === 0) return;

        setActiveGlowKeys((old) => {
            const next = { ...old };
            for (const key of changed) next[key] = true;
            return next;
        });

        const timeout = window.setTimeout(() => {
            setActiveGlowKeys((old) => {
                const next = { ...old };
                for (const key of changed) next[key] = false;
                return next;
            });
        }, 950);

        return () => window.clearTimeout(timeout);
    }, [scoreKey, scores]);

    return (
        <div className="grid gap-4 border-t border-white/10 px-2 py-4 lg:grid-cols-3 lg:gap-8">
            {SCORE_GROUPS.map((group) => (
                <div key={group.title} className="min-w-0 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {group.title}
                    </p>
                    <div className="space-y-1.5">
                        {group.items.map(({ key, label, color, textColor }) => {
                            const value = scores ? scores[key] : null;
                            const pct = value !== null ? Math.min(100, Math.max(0, Math.round(value))) : null;
                            const glowOn = Boolean(activeGlowKeys[key]);

                            return (
                                <div key={key} className="grid grid-cols-[5rem_minmax(0,1fr)_3rem] items-center gap-2 text-sm">
                                    <span className="text-slate-200">{label}</span>
                                    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/10">
                                        <div
                                            className={`h-full rounded-full bg-gradient-to-r ${color} motion-safe:transition-[width] duration-500 ease-out`}
                                            style={{ width: `${pct ?? 0}%` }}
                                        />
                                    </div>
                                    <span className={`text-right font-semibold tabular-nums ${pct !== null ? textColor : 'text-slate-400'} ${glowOn ? 'score-change-pulse' : ''}`}>
                                        {pct !== null ? `${pct}%` : '—'}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
}
