import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

async function client() {
    const cookieStore = await cookies();
    return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        cookies: {
            get(name: string) { return cookieStore.get(name)?.value; },
            set(name: string, value: string, options: CookieOptions) { try { cookieStore.set(name, value, options); } catch {} },
            remove(name: string, options: CookieOptions) { try { cookieStore.set(name, '', { ...options, maxAge: 0 }); } catch {} }
        }
    });
}
export async function GET() {
    try {
        const supabase = await client();
        const { data: {user}, error: authError } = await supabase.auth.getUser();
        if (authError || !user) return NextResponse.json({error:'Unauthorized'}, {status:401});
        const {data,error} = await supabase.from('newsfeed_user_preferences').select('*').eq('user_id',user.id).single();
        if (error?.code === 'PGRST116') return NextResponse.json({preferences:{selected_source_ids:[],selected_topic_ids:[]}});
        if (error) throw error;
        return NextResponse.json({preferences:data});
    } catch {
        console.error('Newsfeed preferences read failed');
        return NextResponse.json({error:'Failed to load preferences'}, {status:500});
    }
}
export async function POST(request: NextRequest) {
    try {
        const supabase = await client();
        const {data:{user},error:authError} = await supabase.auth.getUser();
        if (authError || !user) return NextResponse.json({error:'Unauthorized'}, {status:401});
        let body: unknown;
        try { body = await request.json(); } catch { return NextResponse.json({error:'Invalid JSON'}, {status:400}); }
        if (typeof body !== 'object' || body === null) return NextResponse.json({error:'Invalid request'}, {status:400});
        const {selected_source_ids, selected_topic_ids} = body as Record<string, unknown>;
        if (!Array.isArray(selected_source_ids) || !Array.isArray(selected_topic_ids) ||
            !selected_source_ids.every(id=>typeof id==='string') || !selected_topic_ids.every(id=>typeof id==='string')) {
            return NextResponse.json({error:'Preference IDs must be string arrays'}, {status:400});
        }
        const {data,error} = await supabase.from('newsfeed_user_preferences').upsert({
            user_id:user.id, selected_source_ids, selected_topic_ids, updated_at:new Date().toISOString()
        },{onConflict:'user_id'}).select().single();
        if (error || !data) throw error || new Error('No result');
        return NextResponse.json({preferences:data});
    } catch {
        console.error('Newsfeed preferences save failed');
        return NextResponse.json({error:'Failed to save preferences'}, {status:500});
    }
}
