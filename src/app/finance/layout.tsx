'use client';

import type { ReactNode } from 'react';
import AppAccessGate from '@/components/access/AppAccessGate';
import AppShell from '@/components/shell/AppShell';
import SectionNavigation from '@/components/shell/SectionNavigation';
import { financeLinks } from '@/components/shell/sectionNavRoutes';

export default function FinanceLayout({children}: {children: ReactNode}) {
  return (
    <AppAccessGate app="finance">
      <AppShell title="Finance" subnav={<SectionNavigation label="Finance navigation" links={financeLinks} />}>
        {children}
      </AppShell>
    </AppAccessGate>
  );
}
