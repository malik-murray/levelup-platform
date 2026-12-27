export const FINANCE_SOURCE = 'chatgpt_finances_v1';
export type FinanceStatus = 'complete' | 'partial' | 'unavailable';
export type FinancePreview = {
    reportDate: string;
    checkedAt: string | null;
    status: FinanceStatus;
    spendingThrough: string | null;
    comparisonThrough: string | null;
    currentSpending: number | null;
    priorSpending: number | null;
    netWorth: number | null;
    netWorthAsOf: string | null;
};
export type FinanceCategory = { label: string; current: number | null; prior: number | null };
export type FinanceReport = FinancePreview & { categories: FinanceCategory[]; actions: string[]; coverage: string };
export const FINANCE_PREVIEW_COLUMNS = 'source,report_date,checked_at,status,spending_through,comparison_through,current_spending,prior_spending,net_worth,net_worth_as_of';

const obj = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const day = (v: unknown): string | null => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = new Date(v + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};
const money = (v: unknown): number | null => {
    if (typeof v !== 'number' && (typeof v !== 'string' || !/^-?\d+(\.\d{1,2})?$/.test(v))) return null;
    const n = Number(v);
    return Number.isFinite(n) && Math.abs(n) < 1e14 ? n : null;
};
export function parseFinancePreview(v: unknown): FinancePreview | null {
    const row = obj(v);
    if (!row || row.source !== FINANCE_SOURCE) return null;
    const reportDate = day(row.report_date);
    const status = row.status;
    if (!reportDate || (status !== 'complete' && status !== 'partial' && status !== 'unavailable')) return null;
    const spendingThrough = day(row.spending_through);
    const comparisonThrough = day(row.comparison_through);
    const netWorthAsOf = day(row.net_worth_as_of);
    const current = status !== 'unavailable' && spendingThrough && spendingThrough <= reportDate ? money(row.current_spending) : null;
    const prior = current !== null && comparisonThrough && spendingThrough && comparisonThrough < spendingThrough ? money(row.prior_spending) : null;
    const netWorth = status !== 'unavailable' && netWorthAsOf && netWorthAsOf <= reportDate ? money(row.net_worth) : null;
    const checkedAt = typeof row.checked_at === 'string' && Number.isFinite(Date.parse(row.checked_at)) ? row.checked_at : null;
    return { reportDate, checkedAt, status,
        spendingThrough: current === null ? null : spendingThrough, comparisonThrough: prior === null ? null : comparisonThrough,
        currentSpending: current, priorSpending: prior, netWorth, netWorthAsOf: netWorth === null ? null : netWorthAsOf };
}
export function parseFinanceReport(v: unknown): FinanceReport | null {
    const preview = parseFinancePreview(v);
    const row = obj(v);
    if (!preview || !row) return null;
    const categories = (preview.currentSpending !== null && Array.isArray(row.categories) ? row.categories.slice(0,40) : []).flatMap((raw): FinanceCategory[] => {
        const c = obj(raw);
        const label = str(c?.label, 100);
        if (!label) return [];
        const current = money(c?.current), prior = preview.priorSpending !== null ? money(c?.prior) : null;
        return current === null && prior === null ? [] : [{ label, current, prior }];
    });
    const actions = Array.isArray(row.actions) ? row.actions.slice(0,8).map(a => str(a, 700)).filter(Boolean) : [];
    return { ...preview, categories, actions, coverage: str(row.coverage, 1800) || 'Coverage details unavailable.' };
}
export function financeMoney(n: number | null, decimals = 0): string {
    return n === null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
}
export function financeDate(v: string | null): string {
    return v ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }) : 'Unavailable';
}
export function financeDelta(current: number | null, prior: number | null) {
    if (current === null || prior === null) return null;
    const change = Math.round((current - prior) * 100) / 100;
    return { change, pct: prior > 0 ? change / prior * 100 : null };
}
export function financeChangeLabel(current: number | null, prior: number | null) {
    const diff = financeDelta(current, prior);
    if (!diff) return 'Comparable prior period unavailable';
    const signed = (n: number) => (n > 0 ? '+' : '') + financeMoney(n, 2);
    return signed(diff.change) + (diff.pct === null ? '' : ' (' + (diff.pct > 0 ? '+' : '') + diff.pct.toFixed(1) + '%)') + ' vs prior period';
}
