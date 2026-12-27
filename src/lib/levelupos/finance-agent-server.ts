import type { SupabaseClient } from '@supabase/supabase-js';
import { FINANCE_SOURCE, FINANCE_PREVIEW_COLUMNS, parseFinancePreview, parseFinanceReport, type FinancePreview, type FinanceReport } from './finance-agent';

/** Only ever pass an authenticated user-scoped client. */
export async function readFinancePreview(supabase: SupabaseClient, userId: string): Promise<FinancePreview | null> {
    const { data, error } = await supabase.from('levelupos_finance_reports').select(FINANCE_PREVIEW_COLUMNS)
        .eq('user_id', userId).eq('source', FINANCE_SOURCE).order('report_date', { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error('Finance report unavailable.');
    const parsed = parseFinancePreview(data);
    if (data && !parsed) throw new Error('Invalid finance report.');
    return parsed;
}
export async function readFinanceReports(supabase: SupabaseClient, userId: string): Promise<FinanceReport[]> {
    const { data, error } = await supabase.from('levelupos_finance_reports').select(FINANCE_PREVIEW_COLUMNS + ',categories,actions,coverage')
        .eq('user_id', userId).eq('source', FINANCE_SOURCE).order('report_date', { ascending: false }).limit(12);
    if (error) throw new Error('Finance reports unavailable.');
    return (data ?? []).map(row => {
        const parsed = parseFinanceReport(row);
        if (!parsed) throw new Error('Invalid finance report.');
        return parsed;
    });
}
