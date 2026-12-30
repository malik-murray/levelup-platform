import type { SupabaseClient } from '@supabase/supabase-js';
import { marketKey, type MarketReport, type MarketWatchItem, type MarketPreview } from './market-agent';
export async function readMarketAgent(supabase:SupabaseClient,userId:string) {
    const [report, watchlist] = await Promise.all([
        supabase.from('levelupos_market_reports').select('report_date,checked_at,window_start,window_end,status,watchlist_count,assets,finance_status,finance_context,moves,coverage').eq('user_id',userId).order('report_date',{ascending:false}).limit(1).maybeSingle(),
        supabase.from('market_watchlist').select('ticker,asset_type',{count:'exact'}).eq('user_id',userId).order('ticker'),
    ]);
    if(report.error||watchlist.error||watchlist.count===null)throw new Error('Market agent unavailable.');
    const latest = report.data as MarketReport|null;
    if(latest&&(!Array.isArray(latest.assets)||!Array.isArray(latest.moves)))throw new Error('Invalid market report.');
    const current=(watchlist.data??[]) as MarketWatchItem[];
    const currentKeys=new Set(current.map(marketKey));
    const assets=latest?.assets.filter(a=>a&&typeof a.ticker==='string'&&typeof a.asset_type==='string'&&currentKeys.has(marketKey(a)))??[];
    return {latest,current,assets,total:watchlist.count};
}
export async function readMarketPreview(supabase:SupabaseClient,userId:string):Promise<MarketPreview>{
    const {latest,current,assets,total}=await readMarketAgent(supabase,userId);
    const covered=new Map(assets.map(a=>[marketKey(a),a]));
    return {reportDate:latest?.report_date??null,checkedAt:latest?.checked_at??null,status:latest?.status??null,financeStatus:latest?.finance_status??null,watchlistCount:total,coveredCount:covered.size,tickers:current.slice(0,4).map(a=>({ticker:a.ticker,change:covered.get(marketKey(a))?.week_change_pct??null})),action:latest?.moves[0]?.action??null};
}
