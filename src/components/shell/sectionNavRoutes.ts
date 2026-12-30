export type SectionLink = {
  href: string;
  label: string;
  shortLabel?: string;
  primary?: boolean;
  aliases?: readonly string[];
  exact?: boolean;
};

export const financeLinks: readonly SectionLink[] = [
  { href: '/finance', label: 'Overview', primary: true, exact: true },
  { href: '/finance/accounts', label: 'Accounts', primary: true },
  { href: '/finance/transactions', label: 'Transactions', primary: true, aliases: ['/finance/review', '/finance/categorize'] },
  { href: '/finance/budget', label: 'Financial plan', shortLabel: 'Plan', primary: true },
  { href: '/finance/agent', label: 'Finance agent', shortLabel: 'Agent', primary: true },
  { href: '/finance/reports', label: 'Reports' },
  { href: '/finance/chat', label: 'Ask' },
  { href: '/finance/concierge', label: 'Concierge' },
  { href: '/finance/settings/integrations', label: 'Settings', aliases: ['/finance/settings'] },
];

export const marketsLinks: readonly SectionLink[] = [
  { href: '/markets', label: 'Overview', primary: true },
  { href: '/markets/agent', label: 'Markets agent', shortLabel: 'Agent', primary: true },
  { href: '/markets/portfolio', label: 'Portfolio', primary: true },
  { href: '/markets/alerts', label: 'Alerts', primary: true },
  { href: '/markets/settings', label: 'Settings', primary: true },
];

export function activeSection(links: readonly SectionLink[], pathname: string): SectionLink | undefined {
  let active: SectionLink | undefined;
  let specificity = -1;
  for (const link of links) {
    for (const prefix of [link.href, ...(link.aliases ?? [])]) {
      const matches = pathname === prefix || (!link.exact && pathname.startsWith(prefix + '/'));
      if (matches && prefix.length > specificity) {
        active = link;
        specificity = prefix.length;
      }
    }
  }
  return active;
}
