import { activeSection, financeLinks, marketsLinks } from '../sectionNavRoutes';

describe('responsive app navigation', () => {
  test('Finance keeps every previous destination accessible and adds current-page context', () => {
    expect(financeLinks.map(link => link.href).sort()).toEqual([
      '/finance', '/finance/accounts', '/finance/agent', '/finance/budget', '/finance/chat',
      '/finance/concierge', '/finance/reports', '/finance/settings/integrations', '/finance/transactions',
    ].sort());
    expect(financeLinks.filter(link => link.primary)).toHaveLength(5);
    expect(financeLinks.filter(link => !link.primary)).toHaveLength(4);
  });
  test.each([
    ['/finance', '/finance'],
    ['/finance/review', '/finance/transactions'],
    ['/finance/categorize/synthetic-id', '/finance/transactions'],
    ['/finance/budget/category/synthetic-id', '/finance/budget'],
    ['/finance/concierge/subscriptions', '/finance/concierge'],
    ['/finance/settings/integrations', '/finance/settings/integrations'],
    ['/finance/chat', '/finance/chat'],
  ])('Finance route %s selects %s', (pathname, href) => {
    expect(activeSection(financeLinks, pathname)?.href).toBe(href);
  });
  test('unknown routes do not match arbitrary prefixes', () => {
    expect(activeSection(financeLinks, '/finance/reviews')).toBeUndefined();
    expect(activeSection(financeLinks, '/fitness')).toBeUndefined();
  });
  test.each([
    ['/markets', '/markets'],
    ['/markets/agent', '/markets/agent'],
    ['/markets/portfolio', '/markets/portfolio'],
    ['/markets/alerts', '/markets/alerts'],
    ['/markets/settings', '/markets/settings'],
    ['/markets/SYNTHETIC', '/markets'],
  ])('Markets route %s selects %s', (pathname, href) => {
    expect(activeSection(marketsLinks, pathname)?.href).toBe(href);
  });
});
