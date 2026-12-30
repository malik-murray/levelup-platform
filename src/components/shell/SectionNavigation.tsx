'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { activeSection, type SectionLink } from './sectionNavRoutes';

const target = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 py-2 text-center text-[13px] leading-tight font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400';
const selectedStyle = 'bg-amber-400/15 font-semibold text-amber-200 ring-1 ring-inset ring-amber-400/35';
const normalStyle = 'text-slate-200 hover:bg-white/10 hover:text-white';

function SectionItem({item, active, compact = false}: {item: SectionLink; active: boolean; compact?: boolean}) {
  return (
    <Link href={item.href} aria-current={active ? 'page' : undefined}
      aria-label={compact && item.shortLabel ? item.label : undefined}
      className={target + ' ' + (active ? selectedStyle : normalStyle)}>
      {compact ? item.shortLabel ?? item.label : item.label}
    </Link>
  );
}

/** Primary destinations stay within one tap; secondary pages never disappear. */
export default function SectionNavigation({label, links}: {label: string; links: readonly SectionLink[]}) {
  const pathname = usePathname() ?? '';
  const active = activeSection(links, pathname);
  const primary = links.filter(item => item.primary);
  const secondary = links.filter(item => !item.primary);
  const activeSecondary = !!active && secondary.includes(active);
  return <ResponsiveNavigation key={pathname} label={label} links={links} primary={primary} secondary={secondary} active={active} activeSecondary={activeSecondary} />;
}

function ResponsiveNavigation({label, links, primary, secondary, active, activeSecondary}: {label: string; links: readonly SectionLink[]; primary: SectionLink[]; secondary: SectionLink[]; active?: SectionLink; activeSecondary: boolean}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <nav aria-label={label} className="min-w-0 rounded-xl border border-slate-600/50 bg-slate-950/85 p-2">
      <div className="hidden flex-wrap gap-2 lg:flex">
        {links.map(item => <SectionItem key={item.href} item={item} active={active === item} />)}
      </div>
      <div className="lg:hidden">
        <div className={"grid grid-cols-3 gap-2 " + (secondary.length ? "sm:grid-cols-6" : "sm:grid-cols-5")}>
          {primary.map(item => <SectionItem key={item.href} item={item} active={active === item} compact />)}
          {secondary.length > 0 && (
            <button type="button" aria-expanded={expanded} aria-label={activeSecondary ? `More pages, current: ${active?.label}` : "More pages"} onClick={() => setExpanded(value => !value)}
              className={target + ' ' + (activeSecondary ? selectedStyle : normalStyle)}>
              <span>{activeSecondary ? `More · ${active?.shortLabel ?? active?.label}` : 'More'}</span>
              <span aria-hidden className={'ml-1 shrink-0 ' + (expanded ? 'rotate-180' : '')}>⌄</span>
            </button>
          )}
        </div>
        {expanded && secondary.length > 0 && <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-700 pt-2">
          {secondary.map(item => <SectionItem key={item.href} item={item} active={active === item} />)}
        </div>}
      </div>
    </nav>
  );
}
