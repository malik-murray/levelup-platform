import { foundingEmail } from '@/lib/levelupos/sales-email';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { changesFor, parseAction, parseSalesImport, SalesInputError, type Prospect } from '@/lib/levelupos/sales';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const TABLE = 'levelupos_sales_prospects';
const PAGE_SIZE = 100;
const headers = { 'Cache-Control': 'private, no-store' };
function json(value: unknown, status = 200) { return NextResponse.json(value, { status, headers }); }
function dbFailure(error: { code?: string }) {
    if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST204' || error.code === 'PGRST202')
        return json({ error: 'Sales database is not configured. Apply the sales migration in a preview database first.' }, 503);
    return json({ error: 'Unable to access sales records. Please try again.' }, 500);
}
function failure(error: unknown) {
    return error instanceof SalesInputError ? json({ error: error.message }, 400) : json({ error: 'Unable to process sales request.' }, 500);
}
function guard(request: NextRequest) {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
        return json({ error: 'Expected application/json.' }, 415);
    return null;
}
async function body(request: NextRequest, max: number) {
    // Read a bounded stream instead of buffering arbitrary-sized client input.
    if (!request.body) throw new SalesInputError('Missing request body.');
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, text = '';
    try {
        for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > max) { await reader.cancel(); throw new SalesInputError('Request is too large.'); }
            text += decoder.decode(chunk.value, { stream: true });
        }
        text += decoder.decode();
    } finally { reader.releaseLock(); }
    try { return JSON.parse(text) as unknown; } catch { throw new SalesInputError('Invalid JSON.'); }
}

export async function GET(request: NextRequest) {
    try {
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to view sales records.' }, 401);
        const page = Number(request.nextUrl.searchParams.get('page') ?? 0);
        if (!Number.isSafeInteger(page) || page < 0 || page > 10000) throw new SalesInputError('Invalid page.');
        const { data, count, error } = await auth.supabase.from(TABLE).select('*', { count: 'exact' })
            .eq('user_id', auth.user.id).order('created_at', { ascending: false }).order('rank').order('id')
            .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        if (error) return dbFailure(error);
        return json({ leads: data ?? [], total: count ?? 0, pageSize: PAGE_SIZE });
    } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
    try {
        const rejected = guard(request); if (rejected) return rejected;
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to import prospects.' }, 401);
        const rows = parseSalesImport(await body(request, 1000000));
        const template = await auth.supabase.from('levelupos_sales_email_templates').select('revision').eq('user_id',auth.user.id).maybeSingle();
        for (const row of rows) {
            const body = template.data ? row.suggestions.email_body : foundingEmail(row.suggestions.email_body);
            if (body.length > 5000) throw new SalesInputError('Shorten the email to fit the founding offer.');
            row.suggestions.email_body = body;
            if (row.draft.channel === 'email' && body) row.draft.body = body;
        }
        const { data, error } = await auth.supabase.rpc('levelupos_sales_import', { p_items: rows });
        if (error) return dbFailure(error);
        return json({ imported: Number(data), duplicates: rows.length - Number(data) }, 201);
    } catch (error) { return failure(error); }
}

export async function PATCH(request: NextRequest) {
    try {
        const rejected = guard(request); if (rejected) return rejected;
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to update prospects.' }, 401);
        const { id, version, action } = parseAction(await body(request, 45000));
        const { data, error } = await auth.supabase.from(TABLE).select('*').eq('user_id', auth.user.id).eq('id', id).maybeSingle();
        if (error) return dbFailure(error);
        if (!data) return json({ error: 'Prospect not found.' }, 404);
        const lead = data as Prospect;
        if (lead.version !== version) return json({ error: 'This prospect changed. Reload it before trying again.' }, 409);
        const patch = changesFor(lead, action, new Date().toISOString());
        const result = await auth.supabase.from(TABLE).update(patch)
            .eq('user_id', auth.user.id).eq('id', id).eq('version', version).select('*').maybeSingle();
        if (result.error) return dbFailure(result.error);
        if (!result.data) return json({ error: 'This prospect changed. Reload it before trying again.' }, 409);
        return json({ lead: result.data });
    } catch (error) { return failure(error); }
}

