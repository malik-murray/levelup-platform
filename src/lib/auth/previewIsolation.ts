// Fail closed in Vercel preview so isolated QA never talks to production.
export const PRODUCTION_SUPABASE_HOST = 'vyglzugrdehinfrktzvi.supabase.co';
export const PREVIEW_SUPABASE_HOST = 'ajxjxjhruzkvfxpbfnlw.supabase.co';

export function supabaseHost(url: string | undefined): string {
    try {
        return new URL(url ?? '').hostname;
    } catch {
        return '';
    }
}

export function assertServiceRoleEnvironment(env: Record<string, string | undefined>) {
    const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
    if (!supabaseUrl || !serviceKey) {
        throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    }
    const host = supabaseHost(supabaseUrl);
    if (!host) throw new Error('Invalid NEXT_PUBLIC_SUPABASE_URL');
    if (env.VERCEL_ENV === 'preview') {
        if (host === PRODUCTION_SUPABASE_HOST) {
            throw new Error('Preview cannot use the production Supabase project');
        }
        if (host !== PREVIEW_SUPABASE_HOST) {
            throw new Error('Preview must use the isolated QA Supabase project');
        }
        const expected = env.LEVELUPOS_PREVIEW_DB_HOST?.trim() || env.LEVELUPOS_SALES_RESEARCH_PREVIEW_DB_HOST?.trim() || '';
        if (expected && expected !== host) {
            throw new Error('Preview Supabase host does not match the configured isolated database');
        }
        if (anonKey && serviceKey === anonKey) {
            throw new Error('Preview service role key cannot be the public anon key');
        }
    }
    return { supabaseUrl, serviceKey, host };
}
