/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import Opportunities from './Opportunities';

test('checkbox selections survive changing category, and both drafts are editable', () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const click = (selector: string) => act(() => el.querySelector<HTMLElement>(selector)?.click());
    const button = (text: string) => [...el.querySelectorAll('button')].find(node => node.textContent?.includes(text));
    try {
        act(() => root.render(<Opportunities />));
        click('input[type=checkbox]');
        act(() => button('Potential clients')?.click());
        expect(el.querySelector('#category-results')?.textContent).toContain('Sample Family Law Firm');
        click('input[type=checkbox]');
        expect(button('Prepare 2 selected drafts')).toBeDefined();
        act(() => button('Prepare 2 selected drafts')?.click());
        expect(el.querySelectorAll('section[aria-label="Editable drafts"] textarea')).toHaveLength(2);
        expect(button('Approve this version for handoff')?.disabled).toBe(true);
    } finally {
        act(() => root.unmount());
        el.remove();
    }
});
