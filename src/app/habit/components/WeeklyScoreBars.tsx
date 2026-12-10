'use client';

export type WeeklyScores = {
    avg_daily_score: number;
    weekly_habits_score: number;
    weekly_todos_score: number;
    weekly_events_score: number;
    score_overall: number;
};

const BAR_CONFIG = [
    { key: 'avg_daily_score' as const, label: 'Avg Daily', color: 'from-[#ff5a00] to-[#ffea8a]', textColor: 'text-[#ffcc66]' },
    { key: 'weekly_habits_score' as const, label: 'Habits', color: 'from-[#a855f7] to-[#e9d5ff]', textColor: 'text-[#d8b4fe]' },
    { key: 'weekly_todos_score' as const, label: 'To-Do', color: 'from-[#10b981] to-[#a7f3d0]', textColor: 'text-[#6ee7b7]' },
    { key: 'weekly_events_score' as const, label: 'Events', color: 'from-[#3b82f6] to-[#93c5fd]', textColor: 'text-[#93c5fd]' },
] as const;

export default function WeeklyScoreBars({ scores }: { scores: WeeklyScores | null }) {
    return (
        <div className="grid w-full grid-cols-1 gap-x-6 gap-y-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
            {BAR_CONFIG.map(({ key, label, color, textColor }) => {
                const value = scores ? scores[key] : null;
                const pct = value !== null ? Math.min(100, Math.max(0, Math.round(value ?? 0))) : null;
                return (
                    <div key={key} className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-medium text-slate-200">{label}</span>
                            <span
                                className={`text-sm font-extrabold tabular-nums ${
                                    pct !== null ? textColor : 'text-slate-500'
                                }`}
                            >
                                {pct !== null ? `${pct}%` : '—%'}
                            </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                                className={`h-full rounded-full bg-gradient-to-r ${color} transition-all duration-500 ease-out`}
                                style={{ width: `${pct ?? 0}%` }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
