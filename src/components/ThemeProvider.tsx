'use client';

import {
    createContext,
    useCallback,
    useContext,
    useLayoutEffect,
    useMemo,
    useSyncExternalStore,
} from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextType {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function readStoredTheme(): Theme | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem('theme');
    if (raw === 'light' || raw === 'dark') return raw;
    return null;
}

function applyThemeToDocument(t: Theme) {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(t);
    localStorage.setItem('theme', t);
}

const subscribe = (notify: () => void) => {
    window.addEventListener('storage', notify);
    window.addEventListener('levelup-theme', notify);
    return () => {
        window.removeEventListener('storage', notify);
        window.removeEventListener('levelup-theme', notify);
    };
};
const browserTheme = (): Theme => readStoredTheme() ??
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const initialTheme = (): Theme => 'dark';
const mounted = () => true;
const notMounted = () => false;
const noop = () => () => {};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const theme = useSyncExternalStore(subscribe, browserTheme, initialTheme);
    const hydrated = useSyncExternalStore(noop, mounted, notMounted);
    useLayoutEffect(() => {
        if (hydrated) applyThemeToDocument(theme);
    }, [theme, hydrated]);
    const setTheme = useCallback((t: Theme) => {
        applyThemeToDocument(t);
        window.dispatchEvent(new Event('levelup-theme'));
    }, []);
    const toggleTheme = useCallback(() => {
        setTheme(browserTheme() === 'dark' ? 'light' : 'dark');
    }, [setTheme]);

    const value = useMemo(
        () => ({ theme, setTheme, toggleTheme }),
        [theme, setTheme, toggleTheme],
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
}
