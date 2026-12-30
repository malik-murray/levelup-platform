'use client';

import type { ReactNode } from 'react';
import { MoneyQuotesCarousel } from '@/components/MoneyQuotesCarousel';
import AppAccessGate from '@/components/access/AppAccessGate';
import AppShell from '@/components/shell/AppShell';
import SectionNavigation from '@/components/shell/SectionNavigation';
import { marketsLinks } from '@/components/shell/sectionNavRoutes';

export default function MarketsLayout({children}: {children: ReactNode}) {
  return (
    <AppAccessGate app="markets">
      <AppShell title="Markets" subnav={
        <div className="flex flex-col gap-3">
          <SectionNavigation label="Markets navigation" links={marketsLinks} />
          <MoneyQuotesCarousel />
        </div>
      }>
        {children}
      </AppShell>
    </AppAccessGate>
  );
}
