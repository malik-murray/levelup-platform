'use client';

import { useState } from 'react';
import { outfit } from '@/lib/outfit';
import TrendsLayoutShell from '@/app/trends/components/TrendsLayoutShell';
import GoalsPageContent from '@/app/goals/components/GoalsPageContent';


export default function GoalsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={`${outfit.className} min-w-0 max-w-full overflow-x-clip`}>
      <TrendsLayoutShell
        title="Goals & Vision"
        subtitle="Your north star — track progress across habits, tasks, and milestones"
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      >
        <GoalsPageContent />
      </TrendsLayoutShell>
    </div>
  );
}
