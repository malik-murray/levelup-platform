'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@auth/supabaseClient';
import { playUiSound } from '@/lib/soundEffects';
import { useAccess } from '@/lib/access/useAccess';
import type { AppKey } from '@/lib/access/types';

const paths = {
    panel: 'M3 4h18v16H3z M9 4v16 M16 9l-3 3 3 3',
    close: 'M6 6l12 12M6 18L18 6',
    dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    agents: 'M12 3v4 M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2z M8 12v2 M16 12v2 M10 17h4',
    sales: 'M3 18l7-7 4 4 7-9 M14 6h7v7',
    todo: 'M3 6l2 2 4-5 M12 6h9 M3 16l2 2 4-5 M12 16h9',
    habit: 'M20 7a9 9 0 1 0 1 8 M20 3v5h-5 M8 12l3 3 5-5',
    goals: 'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l9-9 M17 3v4h4',
    week: 'M3 5h18v16H3z M3 10h18 M7 3v4 M17 3v4 M7 15h2 M13 15h2',
    trends: 'M4 20h16 M6 16v-5 M12 16V4 M18 16V8',
    career: 'M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M12 11v3',
    finance: 'M20 7H5a2 2 0 0 1 0-4h13v4 M3 5v13q0 2 2 2h15V7 M21 11h-6v5h6z',
    news: 'M3 4h15v15a2 2 0 0 0 4 0V8 M20 21H5q-2 0-2-2V4 M7 9h7 M7 13h7 M7 17h4',
    fitness: 'M2 12h5l3-9 4 18 3-9h5',
    markets: 'M6 3v4 M4 7h4v7H4z M6 14v5 M16 5v6 M14 11h4v6h-4z M16 17v4',
    home: 'M2 11l10-8 10 8 M5 9v12h5v-7h4v7h5V9',
    sports: 'M7 4h10v7a5 5 0 0 1-10 0z M7 6H3q0 7 4 7 M17 6h4q0 7-4 7 M12 16v5 M8 21h8',
    settings: 'M3 7h4m4 0h10 M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    logout: 'M10 4H4v16h6 M10 12h11 M16 7l5 5-5 5',
    more: 'M5 5h5v5H5z M14 5h5v5h-5z M5 14h5v5H5z M14 16.5h5 M16.5 14v5',
    arrow: 'M6 9l6 6 6-6',
    lock: 'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3',
};

function Icon({ name, className = '' }: { name: keyof typeof paths; className?: string }) {
    return (
        <svg aria-hidden="true" className={`shrink-0 ${className}`} width="19" height="19" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d={paths[name]} />
        </svg>
    );
}

type Item = { name: string; href: string; icon: keyof typeof paths; key?: AppKey };
const main: Item[] = [
    { name: 'Dashboard', href: '/dashboard', icon: 'dashboard', key: 'dashboard' },
    { name: 'Command center', href: '/levelupos', icon: 'agents' },
    { name: 'Sales', href: '/levelupos/sales', icon: 'sales' },
];
const plan: Item[] = [
    { name: 'To-dos', href: '/todo', icon: 'todo', key: 'todo' },
    { name: 'Habits', href: '/habit', icon: 'habit', key: 'habit' },
    { name: 'Weekly plan', href: '/habit/weekly-plan', icon: 'week', key: 'habit-weekly-plan' },
    { name: 'Goals', href: '/goals', icon: 'goals', key: 'goals' },
    { name: 'Trends', href: '/trends', icon: 'trends', key: 'trends' },
];
const tools: Item[] = [
    { name: 'Career', href: '/career', icon: 'career', key: 'career' },
    { name: 'Finance', href: '/finance', icon: 'finance', key: 'finance' },
    { name: 'Fitness', href: '/fitness', icon: 'fitness', key: 'fitness' },
    { name: 'Home search', href: '/home-search', icon: 'home', key: 'home-search' },
    { name: 'Markets', href: '/markets', icon: 'markets', key: 'markets' },
    { name: 'News', href: '/newsfeed', icon: 'news', key: 'newsfeed' },
    { name: 'Sports betting', href: '/sports-betting', icon: 'sports', key: 'sports-betting' },
];
const settings: Item = { name: 'Settings', href: '/settings', icon: 'settings', key: 'settings' };
const routes = [...main, ...plan, ...tools, settings].sort((a, b) => b.href.length - a.href.length);
const preference = 'levelup.sidebar.compact';
const idle = 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white';
const active = 'bg-amber-100 text-amber-950 dark:bg-amber-400/10 dark:text-amber-300';
const divider = 'border-slate-200 dark:border-white/10';

export default function AppSidebar({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const pathname = usePathname();
    const { canAccessApp } = useAccess();
    const current = routes.find(item => pathname === item.href || pathname.startsWith(item.href + '/'));
    const inTools = !!current && tools.includes(current);
    const [compact, setCompact] = useState(false);
    const [more, setMore] = useState(inTools);
    const drawer = useRef<HTMLDialogElement>(null);
    const toolList = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (more) toolList.current?.scrollIntoView({ block: 'nearest' });
    }, [more, compact, isOpen]);

    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            try { setCompact(localStorage.getItem(preference) === '1'); } catch { /* Storage disabled */ }
        });
        return () => cancelAnimationFrame(frame);
    }, []);

    function resize(next: boolean) {
        setCompact(next);
        try { localStorage.setItem(preference, next ? '1' : '0'); } catch { /* Session only */ }
    }

    useEffect(() => {
        const dialog = drawer.current;
        if (!dialog || !isOpen) return;
        const desktop = matchMedia('(min-width: 64rem)');
        if (desktop.matches) return;
        dialog.showModal();
        const close = () => dialog.close();
        desktop.addEventListener('change', close);
        return () => {
            desktop.removeEventListener('change', close);
            dialog.close();
        };
    }, [isOpen]);

    function menu(mobile: boolean) {
        const small = !mobile && compact;
        const expanded = more && !small;
        const row = `flex min-h-11 lg:min-h-10 w-full items-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-500 ${small ? 'justify-center' : 'gap-3 px-3'}`;
        function link(item: Item) {
            const locked = item.key && !canAccessApp(item.key);
            const selected = item === current && !locked;
            const label = locked ? item.name + ' (premium)' : item.name;
            return (
                <Link key={item.href} href={locked ? '/upgrade?app=' + item.key : item.href}
                    aria-current={selected ? 'page' : undefined} aria-label={label} title={small ? label : undefined}
                    onClick={() => { playUiSound('tap'); onClose(); }}
                    className={`${row} ${selected ? active : idle}`}>
                    <Icon name={item.icon} />
                    {!small && item.name}
                    {locked && !small && <Icon name="lock" className="ml-auto size-4 opacity-70" />}
                </Link>
            );
        }
        const toggle = mobile ? 'Close menu' : small ? 'Expand menu' : 'Collapse menu';
        return (
            <>
                <div className={`flex h-15 shrink-0 items-center border-b ${divider} ${small ? 'justify-center' : 'justify-between pl-5 pr-2'}`}>
                    {!small && <h2 className="text-base font-semibold">Menu</h2>}
                    <button type="button" aria-label={toggle} title={toggle} aria-expanded={mobile ? undefined : !small}
                        className={`grid size-10 place-items-center rounded-lg ${idle}`}
                        onClick={() => mobile ? onClose() : resize(!compact)}>
                        <Icon name={mobile ? 'close' : 'panel'} className={small ? 'rotate-180' : ''} />
                    </button>
                </div>
                <nav aria-label="Main" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin]">
                    <div>{main.map(link)}</div>
                    <div className={`border-t pt-2 ${divider}`}>{plan.map(link)}</div>
                    <div className={`border-t pt-2 ${divider}`}>
                        <button type="button" aria-label="More tools" title={small ? 'More tools' : undefined}
                            aria-expanded={expanded} className={`${row} ${inTools && !expanded ? active : idle}`}
                            onClick={() => {
                                if (small) resize(false);
                                setMore(!expanded);
                            }}>
                            <Icon name="more" />
                            {!small && <>More tools<Icon name="arrow" className={`ml-auto size-4 ${expanded ? 'rotate-180' : ''}`} /></>}
                        </button>
                        {expanded && <div ref={mobile === isOpen ? toolList : undefined}>{tools.map(link)}</div>}
                    </div>
                </nav>
                <div className={`shrink-0 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${divider}`}>
                    {link(settings)}
                    <button type="button" aria-label="Log out" title={small ? 'Log out' : undefined}
                        className={`${row} ${idle}`} onClick={async () => {
                            playUiSound('tap');
                            onClose();
                            await supabase.auth.signOut();
                            window.location.href = '/login';
                        }}>
                        <Icon name="logout" />{!small && 'Log out'}
                    </button>
                </div>
            </>
        );
    }

    const theme = 'flex-col bg-white text-slate-900 dark:bg-[#090f1b] dark:text-slate-100';
    return (
        <>
            <aside className={`sticky top-0 hidden h-dvh min-h-0 shrink-0 self-start border-r lg:flex ${theme} ${divider} ${compact ? 'w-16' : 'w-56'}`}>
                {menu(false)}
            </aside>
            <dialog ref={drawer} aria-label="Menu" onCancel={onClose} onClose={() => { if (isOpen) onClose(); }}
                onClick={event => { if (event.target === event.currentTarget) onClose(); }}
                className="m-0 h-dvh max-h-dvh w-72 max-w-[88vw] bg-transparent p-0 backdrop:bg-black/60">
                {isOpen && <div className={`flex h-full ${theme}`}>{menu(true)}</div>}
            </dialog>
        </>
    );
}
