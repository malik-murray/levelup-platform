'use client';

import { useState } from 'react';
import { outfit } from '@/lib/outfit';
import { trendsHero } from '@/lib/trends/trendsCopy';
import TrendsLayoutShell from '@/app/trends/components/TrendsLayoutShell';
import TrendsStreaksPageContent from '@/app/trends/components/TrendsStreaksPageContent';
import { useStreaksPageData } from '@/app/trends/useStreaksPageData';


export default function TrendsStreaksPage() {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const data = useStreaksPageData();

    if (data.loading) {
        return (
            <main
                className={`${outfit.className} flex min-h-dvh items-center justify-center bg-[#010205] text-white`}
            >
                <div className="text-center">
                    <div
                        className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-[#ff9d00] border-t-transparent"
                        aria-hidden
                    />
                    <p className="text-sm text-slate-400">{trendsHero.loading}</p>
                </div>
            </main>
        );
    }

    const { loading: _loading, ...model } = data;

    return (
        <div className={`${outfit.className} min-w-0 max-w-full overflow-x-clip`}>
            <TrendsLayoutShell
                title="Streaks"
                sidebarOpen={sidebarOpen}
                setSidebarOpen={setSidebarOpen}
            >
                <TrendsStreaksPageContent model={model} />
            </TrendsLayoutShell>
        </div>
    );
}
