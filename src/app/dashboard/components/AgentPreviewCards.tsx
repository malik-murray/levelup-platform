'use client';

import Link from 'next/link';
import AgentCharacter from '@/components/AgentCharacter';
import {AGENT_CHARACTERS,type CharacterId} from '@/lib/levelupos/agent-characters';
import ChiefPanel from '@/app/levelupos/chief-of-staff/ChiefPanel';
import { useState } from 'react';
import { changeLabel, marketStatus } from '@/lib/levelupos/market-agent';
import { financeMoney, financeDate, financeChangeLabel } from '@/lib/levelupos/finance-agent';
import { NOTICE_TYPES } from '@/lib/levelupos/contracts';
import { FUNDING_TYPES } from '@/lib/levelupos/funding';
import type { DashboardPreview } from '@/lib/levelupos/dashboard-preview';
import { neon } from '../neonTheme';

const heading = 'text-base font-semibold text-[#ffe066] sm:text-lg';
const small = 'text-xs text-slate-300';
const label = 'text-[11px] uppercase tracking-wide text-slate-400';
const panel = 'min-w-0 rounded-2xl border border-white/10 bg-[#0d1421] p-4';
const number = 'text-2xl font-bold tabular-nums text-white';
const dateLabel = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function AgentPreviewCards({data,failed,refresh}:{data:DashboardPreview|null;failed:boolean;refresh:()=>void}) {
    const [filter,setFilter]=useState('Sales');
    const names=['Sales','Career','Finance','Funding','Contracts','Markets'] as const;
    const characters:Record<typeof names[number],CharacterId>={Sales:'sales',Career:'career',Finance:'finance',Funding:'funding',Contracts:'contracting',Markets:'markets'};
    const sales = data?.sales, career = data?.career, finance = data?.finance, funding = data?.funding, contracts = data?.contracts, markets = data?.markets;
    const loading = !data && !failed;
    const latest = sales?.latest;
    const digest = career?.latest;
    return <section aria-label="AI agents" className="mb-6 text-slate-100">
        <details open className="mb-4 rounded-2xl border border-white/10">
            <summary className="cursor-pointer px-4 py-3 text-base font-semibold text-[#ffe066]">
                <span className="inline-flex items-center gap-2"><AgentCharacter id="chief" size={34}/>Chief of Staff</span>
            </summary>
            <ChiefPanel compact />
        </details>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Agents</h2>
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-300">
<Link href="/levelupos/performance" className="inline-flex items-center gap-1.5 py-2 hover:text-white"><AgentCharacter id="usage" size={28}/>Usage</Link>
                <Link href="/levelupos/ask" className="py-3 hover:text-white">Inbox</Link>
                <Link href="/levelupos/context" className="py-3 hover:text-white">Context</Link>
                <button type="button" onClick={() => void refresh()} className="py-3 hover:text-white">Refresh</button>
            </div>
        </div>
        <div role="group" aria-label="Select agent" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1 text-sm sm:grid-cols-6">
            {names.map(name => (
                <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}
                    className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-slate-300 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-amber-400 aria-pressed:bg-amber-400/15 aria-pressed:font-semibold aria-pressed:text-[#ffe066]">
                    <AgentCharacter id={characters[name]} size={44}/><span className="text-xs font-semibold">{AGENT_CHARACTERS[characters[name]].name}</span><span className="text-[11px]">{name}</span>
                </button>
            ))}
        </div>
        <div>
            <article className={panel+(filter==='Sales'?'':' hidden')} aria-label="Sales agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h3 className={heading}>Business Command Center</h3><p className={small}>Daily vetted leads · 8 AM ET</p></div>
<Link href="/levelupos/sales" className={neon.buttonOutline}>Pipeline</Link>
                    <Link href="/levelupos/business" className={neon.buttonOutline}>Open business</Link>
                </div>
                {loading ? <p role="status" className="mt-3 text-sm text-slate-300">Loading prospects…</p> :
                    !sales ? <p className="mt-3 text-sm text-amber-200">Sales status unavailable. Refresh to retry.</p> :
                    <>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <div><p className={label}>New to review</p><p className={number}>{sales.newCount}</p></div>
                            <div><p className={label}>Latest run added</p><p className={number}>{latest ? latest.inserted_count + '/' + latest.target_count : '—'}</p></div>
                        </div>
                        <p className={small + ' mt-1'}>{latest ? 'Latest run · ' + dateLabel(latest.run_date) + ' · ' + latest.status + ' · ' + latest.candidate_count + ' reviewed' : 'No research run recorded yet.'}</p>
                        {sales.leads.length > 0 && <ul className="mt-3 divide-y divide-white/10">
                            {sales.leads.map((lead, index) => <li key={lead.title + index} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm">
                                <span className="truncate" title={lead.title}>{lead.title}</span><span className="shrink-0 text-xs text-amber-200">{lead.fit}</span>
                            </li>)}
                        </ul>}
                    </>}
            </article>
            <article className={panel+(filter==='Career'?'':' hidden')} aria-label="Career agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h3 className={heading}>GS-13 OTW Job Watch</h3><p className={small}>Weekly · Monday 8 AM ET</p></div>
                    <Link href="/career" className={neon.buttonOutline}>Open career</Link>
                </div>
                {loading ? <p role="status" className="mt-3 text-sm text-slate-300">Loading job watch…</p> :
                    !career ? <p className="mt-3 text-sm text-amber-200">Career status unavailable. Refresh to retry.</p> :
                    <>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <div><p className={label}>Open tracked jobs</p><p className={number}>{career.total}</p></div>
                            <div><p className={label}>Needs verification</p><p className={number}>{digest ? digest.unresolved.length : '—'}</p></div>
                        </div>
                        <p className={small + ' mt-1'}>{digest ? 'Latest scan · ' + dateLabel(digest.runDate) + (digest.fullCoverage ? '' : ' · Coverage incomplete') : 'Waiting for the first connected job-watch report.'}</p>
                        {career.jobs.length > 0 && <ul className="mt-3 divide-y divide-white/10">
                            {career.jobs.map(job => <li key={job.control} className="flex items-center justify-between gap-2 py-2 text-sm">
                                <span className="min-w-0 truncate" title={job.title}>{job.title}</span><span className="shrink-0 text-xs text-amber-200">{job.score === null ? job.ladder : job.score + '/100'}</span>
                            </li>)}
                        </ul>}
                    </>}
            </article>
            <article className={panel+(filter==='Finance'?'':' hidden')} aria-label="Personal finance agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h3 className={heading}>Personal Finance Agent</h3><p className={small}>Weekly · Saturday 8 AM ET</p></div>
                    <Link href="/finance/agent" className={neon.buttonOutline}>Open finance</Link>
                </div>
                {loading ? <p role="status" className="mt-3 text-sm text-slate-300">Loading finance report…</p> :
                    failed || data?.financeUnavailable ? <p className="mt-3 text-sm text-amber-200">Finance report unavailable. Refresh to retry.</p> :
                    !finance ? <p className="mt-3 text-sm text-slate-300">Waiting for the first connected report.</p> : <>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <div className="min-w-0"><p className={label}>Tracked net worth</p><p className={number + ' break-words'}>{financeMoney(finance.netWorth)}</p><p className={small}>{finance.netWorthAsOf ? 'As of ' + financeDate(finance.netWorthAsOf) : 'Not reported'}</p></div>
                            <div className="min-w-0"><p className={label}>MTD posted spending</p><p className={number + ' break-words'}>{financeMoney(finance.currentSpending)}</p><p className={small}>{finance.spendingThrough ? 'Through ' + financeDate(finance.spendingThrough) : 'Not reported'}</p></div>
                        </div>
                        {finance.priorSpending !== null && <p className="mt-3 text-sm text-slate-100">{financeChangeLabel(finance.currentSpending,finance.priorSpending)}</p>}
                        <p className={small + ' mt-2'}>Latest report · {financeDate(finance.reportDate)} · {finance.status === 'complete' ? 'Coverage reported complete' : finance.status === 'partial' ? 'Partial coverage' : 'Data unavailable'}</p>
                        <p className={small + ' mt-1'}>Dated snapshot, not live balances. Open finance for coverage and actions.</p>
                    </>}
            </article>
            <article className={panel+(filter==='Funding'?'':' hidden')} aria-label="Grants and funding agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h3 className={heading}>Grants &amp; Funding Agent</h3><p className={small}>Daily research · Around 9 AM ET</p></div>
                    <Link href="/levelupos/funding" className={neon.buttonOutline}>Open funding</Link>
                </div>
                {loading ? <p role="status" className="mt-3 text-sm text-slate-300">Loading funding opportunities…</p> :
                    !funding ? <p className="mt-3 text-sm text-amber-200">Funding feed unavailable. Refresh to retry.</p> :
                    <>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <div><p className={label}>Ready to review</p><p className={number}>{funding.readyCount}</p></div>
                            <div><p className={label}>Needs verification</p><p className={number}>{funding.verificationCount}</p></div>
                        </div>
                        <p className={small+' mt-1'}>{funding.latest?'Latest scan · '+dateLabel(funding.latest.run_date)+' · '+funding.latest.added+' new · '+funding.latest.reviewed+' reviewed · '+(funding.latest.status==='complete'?'Coverage complete as reported':funding.latest.status==='partial'?'Coverage incomplete':'Unavailable'):'Waiting for first scan.'}</p>
                        {funding.total>funding.loaded&&<p className={small}>Counts from {funding.loaded} of {funding.total} tracked.</p>}
                        {funding.candidates.length>0&&<ul className="mt-3 divide-y divide-white/10">{funding.candidates.map((c,i)=><li key={c.title+i} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm"><span className="truncate" title={c.title}>{c.title}</span><span className="shrink-0 text-xs text-amber-200">{FUNDING_TYPES[c.funding_type]} · {c.fit_score}/100</span></li>)}</ul>}
                    </>}
            </article>
            <article className={panel+(filter==='Contracts'?'':' hidden')} aria-label="Government contracting agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h3 className={heading}>Government Contracting Agent</h3><p className={small}>Daily research · Around 8 AM ET</p></div>
                    <Link href="/levelupos/contracts" className={neon.buttonOutline}>Open contracts</Link>
                </div>
                {loading ? <p role="status" className="mt-3 text-sm text-slate-300">Loading contracts…</p> :
                    !contracts ? <p className="mt-3 text-sm text-amber-200">Contract feed unavailable. Refresh to retry.</p> :
                    <>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <div><p className={label}>Needs review</p><p className={number}>{contracts.reviewCount}</p></div>
                            <div><p className={label}>Research only</p><p className={number}>{contracts.researchCount}</p></div>
                        </div>
                        <p className={small+' mt-1'}>{contracts.latest?'Latest scan · '+dateLabel(contracts.latest.run_date)+' · '+contracts.latest.added+' new · '+contracts.latest.reviewed+' reviewed · '+(contracts.latest.status==='complete'?'Coverage complete as reported':contracts.latest.status==='partial'?'Coverage incomplete':'Unavailable'):'Waiting for first scan.'}</p>
                        {contracts.total>contracts.loaded&&<p className={small}>Counts from {contracts.loaded} of {contracts.total} tracked.</p>}
                        {contracts.candidates.length>0&&<ul className="mt-3 divide-y divide-white/10">{contracts.candidates.map((c,i)=><li key={c.title+i} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm"><span className="truncate" title={c.title}>{c.title}</span><span className="shrink-0 text-xs text-amber-200">{c.state==='research'?'Research only':NOTICE_TYPES[c.notice_type]} · {c.fit_score}/100</span></li>)}</ul>}
                        <p className={small+' mt-2'}>Federal notices are research only; all bids require independent ethics review.</p>
                    </>}
            </article>
            <article className={panel+(filter==='Markets'?'':' hidden')} aria-label="Stock and crypto agent preview">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className={heading}>Stock &amp; Crypto AI Agent</h3><p className={small}>Weekly · Saturday around 8 AM ET</p></div><Link href="/markets/agent" className={neon.buttonOutline}>Open markets AI</Link></div>
                {loading?<p className="mt-3 text-sm">Loading market briefing…</p>:!markets?<p className="mt-3 text-sm text-amber-200">Market briefing unavailable. Refresh to retry.</p>:<>
                    <div className="mt-3 grid grid-cols-2 gap-3"><div><p className={label}>Watchlist</p><p className={number}>{markets.watchlistCount}</p></div><div><p className={label}>Covered</p><p className={number}>{markets.coveredCount}/{markets.watchlistCount}</p></div></div>
                    <p className={small+' mt-1'}>{markets.reportDate?'Latest report · '+dateLabel(markets.reportDate)+' · '+marketStatus(markets.status):'Waiting for first report.'}</p>
                    <ul className="mt-3 divide-y divide-white/10">{markets.tickers.map((t,i)=><li key={t.ticker+i} className="flex justify-between gap-2 py-2 text-sm"><span>{t.ticker}</span><span className="tabular-nums">{changeLabel(t.change)}</span></li>)}</ul>
                    {markets.action&&<p className={small+' mt-2'}>Next consideration: {markets.action}</p>}
                    <p className={small+' mt-1'}>Dated prices · Finance: {marketStatus(markets.financeStatus)}</p>
                    <Link href="/levelupos/ask?agent=markets" className={neon.buttonGhost}>Ask market agent</Link>
                </>}
            </article>
        </div>
    </section>;
}



