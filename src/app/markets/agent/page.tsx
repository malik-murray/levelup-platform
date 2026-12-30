import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { readMarketAgent } from '@/lib/levelupos/market-agent-server';
import { amount,changeLabel,marketStatus,marketKey,sourceUrl } from '@/lib/levelupos/market-agent';

export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Stock & Crypto AI Agent'};
const panel='rounded-2xl border border-slate-500/35 p-4 sm:p-5';
const muted='text-sm text-slate-500 dark:text-slate-400';
export default async function MarketAgentPage(){
    const auth=await getAuthenticatedUser();if(!auth)redirect('/login');
    if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=markets');
    let data:Awaited<ReturnType<typeof readMarketAgent>>|null=null;
    try{data=await readMarketAgent(auth.supabase,auth.user.id);}catch{/* display safe error */}
    const latest=data?.latest;
    const covered=new Set(data?.assets.map(marketKey)??[]);
    const waiting=data?.current.filter(a=>!covered.has(marketKey(a)))??[];
    return <main className="mx-auto max-w-5xl space-y-5 px-2 py-4 text-slate-900 dark:text-slate-100 sm:px-4">
        <nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/markets" className="hover:underline">Edit watchlist</Link><Link href="/finance/agent" className="hover:underline">Finance agent</Link><Link href="/levelupos/ask?agent=markets" className="font-bold hover:underline">Ask this agent</Link></nav>
        <header><h1 className="text-3xl font-bold">Stock &amp; Crypto AI Agent</h1><p className={muted+' mt-2'}>Weekly · Saturday around 8 AM Eastern · Researches your Level Up watchlist and reviews your connected finances.</p></header>
        {!data?<p role="status" className={panel}>Market report unavailable. Refresh to retry.</p>:<>
            <section className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Watchlist briefing</h2><Link href="/markets" className="text-sm underline">Manage investments</Link></div>
                <div className="mt-3 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-500/10 p-3"><p className={muted}>Current watchlist</p><p className="text-2xl font-bold">{data.total}</p></div><div className="rounded-xl bg-slate-500/10 p-3"><p className={muted}>Covered in latest report</p><p className="text-2xl font-bold">{covered.size}/{data.total}</p></div></div>
                <p className={muted+' mt-3'}>{latest?latest.report_date+' · '+marketStatus(latest.status)+' · News window '+latest.window_start+' to '+latest.window_end:'Waiting for the first weekly report.'}</p>
                {latest&&<p className="mt-3 text-sm">{latest.coverage}</p>}
                {waiting.length>0&&<p className="mt-3 rounded-lg border border-amber-500/30 p-3 text-sm">Awaiting weekly research: {waiting.map(a=>a.ticker).join(', ')}.</p>}
                {data.current.length<data.total&&<p className={muted}>Showing {data.current.length} of {data.total} watchlist items.</p>}
                {data.total===0&&<p className="mt-3 text-sm">Add a stock, ETF or crypto asset to your watchlist to include it in future briefings.</p>}
                <div className="mt-4 space-y-4">{data.assets.map(a=><article key={marketKey(a)} className="rounded-xl border border-slate-500/25 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-xl font-bold">{a.ticker} <span className={muted}>{a.asset_type}</span></h3><p className={muted}>{a.price_as_of?'USD price as of '+a.price_as_of:'Price date not verified'}</p></div><div className="text-right"><p className="text-xl font-semibold tabular-nums">{amount(a.price)}</p><p className="text-sm tabular-nums">{changeLabel(a.week_change_pct)} · period price change</p>{sourceUrl(a.price_source)&&<a href={sourceUrl(a.price_source)!} target="_blank" rel="noopener noreferrer" className="text-xs underline">Price source</a>}</div></div>
<details className="my-3"><summary className="cursor-pointer py-2 text-sm font-semibold">Outlook, risks & news</summary>
                    <p className="mt-3 text-sm">{a.outlook}</p><p className="mt-2 text-sm"><strong>Risk:</strong> {a.risks}</p><p className={muted+' mt-2'}>{a.coverage}</p>
                    <h4 className="mt-4 font-semibold">News and catalysts</h4>
                    {Array.isArray(a.news)&&a.news.length>0?<ul className="mt-2 space-y-3">{a.news.map((n,i)=><li key={i} className="text-sm">{sourceUrl(n.url)?<a href={sourceUrl(n.url)!} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{n.title}</a>:<strong>{n.title}</strong>} <span className={muted}>{n.date}</span><p>{n.summary}</p></li>)}</ul>:<p className={muted+' mt-2'}>No verified news included in this report.</p>}
</details>
                </article>)}</div>
            </section>
            <section className={panel}><h2 className="text-xl font-bold">Finance-aware moves to review</h2><p className={muted+' mt-2'}>{latest?marketStatus(latest.finance_status):'Waiting for financial analysis'}</p>
                {latest?<><p className="mt-3 whitespace-pre-wrap text-sm">{latest.finance_context}</p><ol className="mt-4 space-y-3">{latest.moves.map((m,i)=><li key={i} className="rounded-lg bg-slate-500/10 p-3 text-sm"><strong>{m.action}</strong><p className="mt-1">{m.reason}</p><p className={muted+' mt-1'}>Before acting: {m.conditions}</p></li>)}</ol></>:<p className="mt-3 text-sm">No investment budget or recommendation assumed without confirmed financial data.</p>}
                <p className={muted+' mt-4'}>I&apos;m not a financial advisor. These are considerations, not trade instructions. No trades, transfers, or account changes are made. Prices are dated snapshots.</p><Link href="/levelupos/ask?agent=markets" className="mt-4 inline-block rounded-lg border border-slate-500/50 px-4 py-2 text-sm font-semibold">Ask the market agent</Link>
            </section>
        </>}
    </main>;
}

