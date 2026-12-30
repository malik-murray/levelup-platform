/** @jest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import SectionNavigation from '../SectionNavigation';
import { financeLinks, marketsLinks } from '../sectionNavRoutes';

let mockPathname = '/finance/reports';
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({children, ...props}: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}));

describe('compact section navigation', () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    mockPathname = '/finance/reports';
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  test('Finance exposes primary destinations first and clearly labels the current secondary destination', () => {
    act(() => root.render(<SectionNavigation label="Finance navigation" links={financeLinks}/>));
    expect(container.querySelectorAll('a')).toHaveLength(5);
    const more = container.querySelector('button')!;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.getAttribute('aria-label')).toBe('More pages, current: Reports');
    act(() => more.click());
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('a')).toHaveLength(9);
    expect(container.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/finance/reports');
    act(() => more.click());
    expect(container.querySelectorAll('a')).toHaveLength(5);
  });
  test('Markets retains all five destinations with no unnecessary disclosure', () => {
    mockPathname = '/markets/portfolio';
    act(() => root.render(<SectionNavigation label="Markets navigation" links={marketsLinks}/>));
    expect(container.querySelectorAll('a')).toHaveLength(5);
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/markets/portfolio');
  });
});
