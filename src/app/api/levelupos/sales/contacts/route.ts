import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { canWork, type Prospect } from '@/lib/levelupos/sales';
import { discoverContacts } from '@/lib/levelupos/sales-contacts';

export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (
    (origin && origin !== req.nextUrl.origin) ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return new NextResponse(null, { status: 403 });
  const auth = await getAuthenticatedUser(req);
  if (!auth) return new NextResponse(null, { status: 401 });
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^[a-f0-9-]{36}$/i.test(id)) return new NextResponse(null, { status: 400 });
  const { data, error } = await auth.supabase
    .from('levelupos_sales_prospects')
    .select('stage,touches,research_domain,research_evidence')
    .eq('user_id', auth.user.id)
    .eq('id', id)
    .maybeSingle();
  if (error || !data || !canWork(data as Prospect)) return new NextResponse(null, { status: 404 });
  return NextResponse.json(await discoverContacts(data as Prospect), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
