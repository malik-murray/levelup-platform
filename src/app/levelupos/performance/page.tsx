import CostControls from './CostControls';
import { reconcileServices, summarizeUsage, appRecurring, combineRecurring } from '@/lib/levelupos/cost-overview';
import { serviceSpend, parseCostSnapshot } from '@/lib/levelupos/costs';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { costOwner } from '@/lib/levelupos/cost-server';
import { getAuthenticatedUser, getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { easternClock } from '@/lib/levelupos/sales-research';
import { SCOPE_LABELS } from '@/lib/levelupos/agent-context';

const agents = { development:'Development', design:'Design & UX', chief: 'Chief of Staff', ...SCOPE_LABELS, workout: 'Workout', manager: 'Workout manager', fitness:'Fitness coaching', news:'News analysis', emotions:'Emotional reflection' };
const labels: Record<string, string> = {
  workout: 'Sessions · completed (30 days)',
  chief: 'Tasks · completed',
  sales: 'Prospects · replies',
  career: 'Applications · interviews',
  funding: 'Programs · saved',
  contracting: 'Notices · saved',
  finance: 'Reports · complete',
  markets: 'Briefings · complete',
};
const usd = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 9 });
export default async function Performance({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const auth = await getAuthenticatedUser();
  if (!auth) redirect('/login');
  const { user, supabase: db } = auth;
  if ((await resolveAccessTierForUser(user, db)) !== 'full') redirect('/upgrade?app=levelupos');
  const days = Number((await searchParams).days);
  const period = [1, 7, 30, 90, 365].includes(days) ? days : 7;
  const today = easternClock(new Date()).date;
  const start = new Date(Date.parse(today) - (period - 1) * 86400000).toISOString().slice(0, 10);
  const month = today.slice(0,7)+'-01';
  const [events, history, settings, costEvents, invoiceRows, transactions, categories, monthUsage, financeSnapshot, accounts, connections, recurring] = await Promise.all([
    db
      .from('levelupos_agent_usage')
      .select('agent,event_key,day,model,input_tokens,output_tokens,estimated_usd,search_calls', {
        count: 'exact',
      })
      .eq('user_id', user.id)
      .gte('day', start)
      .lte('day', today)
      .order('day', { ascending: false })
      .limit(1000),
    db
      .from('levelupos_agent_progress')
      .select('agent,day,activity,results,answers,pending,boost')
      .eq('user_id', user.id)
      .gte('day', start)
      .lte('day', today)
      .order('day', { ascending: false }),
    db.from('levelupos_cost_settings').select('daily_report,alerts,alert_above_usd,block_paid').eq('user_id',user.id).maybeSingle(),
    db.from('levelupos_cost_events').select('event_id,day,kind,agent,details,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(12),
    db.from('levelupos_provider_costs').select('provider,confirmed_usd,source_note').eq('user_id',user.id).eq('month',month),
    db.from('transactions').select('id,account_id,date,name,person,amount,category_id,is_transfer,transfer_group_id,pending,removed_at,iso_currency_code,plaid_transaction_id',{count:'exact'}).eq('user_id',user.id).gte('date',month).lte('date',today).order('date',{ascending:false}).limit(1000),
    db.from('categories').select('id,name,type').eq('user_id',user.id),
    db.from('levelupos_agent_usage').select('estimated_usd,model,day',{count:'exact'}).eq('user_id',user.id).gte('day',month).lte('day',today).limit(1000),
    db.from('levelupos_cost_finance_snapshots').select('report_date,coverage,services').eq('user_id',user.id).gte('report_date',month).lte('report_date',today).order('report_date',{ascending:false}).limit(1).maybeSingle(),
    db.from('accounts').select('id,name,type,plaid_item_id').eq('user_id',user.id),
    db.from('plaid_items').select('id,institution_id').eq('user_id',user.id),
    db.from('recurring_items').select('merchant_name,category_id,frequency,expected_amount,next_expected_date').eq('user_id',user.id).eq('active',true).eq('confirmed_by_user',true),
  ]);
  const all = (events.data ?? []).map((r) => ({
    ...r,
    agent: r.agent === 'workout' && r.event_key?.startsWith('manager:') ? 'manager' : r.agent,
  }));
  const rows = all.filter((r) => !r.model.startsWith('External '));
  const priced = rows.filter((r) => r.estimated_usd !== null);
  const snapshot = financeSnapshot.data ? parseCostSnapshot(financeSnapshot.data.services) : null;
  const spending=serviceSpend(transactions.data??[],categories.data??[],accounts.data??[],connections.data??[]);
  const overview=reconcileServices(spending,combineRecurring(snapshot,appRecurring(recurring.data??[],categories.data??[],snapshot)),invoiceRows.data??[]);
  const providerOpenAI=invoiceRows.data?.find(r=>r.provider==='openai');
  const todayUsage=summarizeUsage(all.filter(r=>r.day===today));
  const display=(n:number|null)=>n===null?'Unverified':usd(n);
  const monthPriced=(monthUsage.data??[]).filter(r=>!r.model.startsWith('External ')&&r.estimated_usd!==null);
  const estimatedMonth=monthPriced.reduce((n,r)=>n+Number(r.estimated_usd),0);
  const daysElapsed=Number(today.slice(-2));
  const monthDays=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).getUTCDate();
  const projection=daysElapsed>=7&&monthPriced.length>0?estimatedMonth/daysElapsed*monthDays:null;
  const partial=!!(transactions.error||categories.error||(transactions.count??0)>(transactions.data?.length??0));
  // These are shared operational counters, not per-user token usage or actual bills.
  let platform:{marketCalls:number;marketLast:string|null;newsRuns:number;newsLast:string|null;articles:number;partial:boolean}|null=null;
  if(costOwner()===user.id)try{
    const admin=getServiceRoleSupabase();
    const [markets,news]=await Promise.all([
      admin.from('market_api_usage').select('provider,usage_date,call_count',{count:'exact'}).gte('usage_date',start).lte('usage_date',today).order('usage_date',{ascending:false}).limit(1000),
      admin.from('newsfeed_ingestion_runs').select('started_at,total_inserted',{count:'exact'}).gte('started_at',start+'T00:00:00Z').order('started_at',{ascending:false}).limit(1000)
    ]);
    if(!markets.error&&!news.error)platform={marketCalls:(markets.data??[]).reduce((n,r)=>n+Number(r.call_count),0),marketLast:markets.data?.[0]?.usage_date??null,
      newsRuns:news.count??(news.data??[]).length,newsLast:news.data?.[0]?.started_at??null,articles:(news.data??[]).reduce((n,r)=>n+Number(r.total_inserted??0),0),
      partial:(markets.count??0)>(markets.data?.length??0)||(news.count??0)>(news.data?.length??0)};
  }catch{}
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-8">
      <Link href="/dashboard" className="text-sm underline">
        ← Dashboard
      </Link>
      <h1 className="text-3xl font-bold">Cost &amp; Usage</h1>
      <section className="space-y-3 rounded-2xl border border-slate-500/30 p-5">
        <p className="text-sm opacity-75">Month to date · {month.slice(0,7)} · matched posted services</p>
        <p className="text-3xl font-bold tabular-nums">{display(overview.posted)}</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>Technology &amp; services<br/><strong>{display(overview.technology)}</strong></div>
          <div>Personal / unclear subscriptions<br/><strong>{display(overview.personal)}</strong></div>
          <div>Recurring monthly equivalent<br/><strong>{display(overview.recurring)}</strong></div>
          <div>OpenAI provider total (month)<br/><strong>{providerOpenAI?usd(Number(providerOpenAI.confirmed_usd)):'Unavailable'}</strong><p className="text-xs opacity-75">Accrued, not a payment</p></div>
          <div>Today&apos;s API estimate<br/><strong>{display(todayUsage.estimate)}</strong></div>
          <div>Metered GPT estimate (month)<br/><strong>{monthPriced.length?usd(estimatedMonth):'Unavailable'}</strong></div>
          <div>Projected API estimate<br/><strong>{projection===null||monthUsage.error?'Unavailable':usd(projection)}</strong></div>
        </div>
        <p className="text-xs opacity-75">{overview.matched} matched services · {overview.invoiceCount} verified provider totals · {overview.unknown} providers with neither a matched charge nor provider total. One posted amount per service, not a sum of bank data, invoices and API estimates. Missing data is not free usage.</p>
        {snapshot&&<p className="text-xs opacity-75">Finances snapshot {financeSnapshot.data?.report_date}: {financeSnapshot.data?.coverage}. App ledger fills unmatched services; overlapping records are not added.</p>}
        {spending.likelyDuplicateCount>0&&<p className="text-sm text-amber-600">Likely duplicate linked-account entries excluded from app estimate: {spending.likelyDuplicateCount} ({usd(spending.likelyDuplicateNet)}). Review bank connections to confirm; no transactions were removed.</p>}
        {(accounts.error||connections.error)&&<p className="text-sm">Linked-account duplicate check unavailable.</p>}
        {partial&&<p role="alert" className="text-sm text-amber-600">Bank data is partial or unavailable.</p>}
        {(monthUsage.count??0)>(monthUsage.data?.length??0)&&<p className="text-sm">API estimate is partial.</p>}
      </section>
      <section className="divide-y divide-slate-500/20">
        <h2 className="text-lg font-bold py-2">Services &amp; billing coverage</h2>
        {overview.rows.map(r=><div key={r.key} className="flex justify-between gap-3 py-3">
          <div className="min-w-0"><strong>{r.name}</strong><p className="text-xs opacity-75">{r.purpose} · {r.source}</p>
          {r.latest&&<p className="text-xs">Last matched app charge {r.latest}</p>}
          {r.next&&<p className="text-xs">Next expected {r.next}</p>}
          {r.invoice!==null&&<p className="text-xs">{r.key==='openai'?'OpenAI accrued spend':'Reconciled provider total'} {usd(r.invoice)} (not added)</p>}
          {r.key==='openai'&&providerOpenAI&&<p className="text-xs">{providerOpenAI.source_note}</p>}
          {r.invoice===null&&r.group==='technology'&&<p className="text-xs opacity-75">Direct provider bill unverified</p>}</div>
          <div className="text-right tabular-nums shrink-0"><p>{display(r.posted)}</p>{r.monthly!==null&&<p className="text-xs opacity-75">{usd(r.monthly)}/mo estimate</p>}</div>
        </div>)}
      </section>
      <section className="rounded-2xl border border-slate-500/30 p-4 space-y-3">
        <h2 className="text-lg font-bold">Shared app activity · {period} days</h2>
        {platform?<div className="grid grid-cols-2 gap-3 text-sm">
          <div><strong>Stock &amp; crypto data</strong><p>{platform.marketCalls} recorded provider requests</p><p className="text-xs opacity-75">Last UTC day: {platform.marketLast??'No records'}</p></div>
          <div><strong>News ingestion</strong><p>{platform.newsRuns} runs · {platform.articles} articles added</p><p className="text-xs opacity-75">Last: {platform.newsLast?new Date(platform.newsLast).toISOString().slice(0,10):'No records'}</p></div>
        </div>:<p className="text-sm">Shared activity unavailable for this account or environment.</p>}
        <p className="text-xs opacity-75">Platform counters are not individual AI calls or verified charges.{platform?.partial?' Counts are partial.':''} Market and news activity dates use UTC.</p>
        <Link href="/finance/concierge/subscriptions" className="text-sm underline">Review detected finance subscriptions</Link>
      </section>
      <CostControls owner={user.id} month={month} settings={settings.data?{...settings.data,alert_above_usd:Number(settings.data.alert_above_usd)}:null}/>
      <section className="rounded-2xl border border-slate-500/30 p-4 space-y-3">
        <h2 className="text-lg font-bold">Cost notifications</h2>
        {costEvents.error?<p>Cost feed unavailable.</p>:!costEvents.data?.length?<p className="text-sm">No cost reports or alerts recorded yet.</p>:costEvents.data.map(e=><article key={e.event_id} className="border-b border-slate-500/20 pb-2">
          <p className="font-semibold">{e.kind==='daily'?'9 PM daily report':e.kind==='unexpected'?'API spending alert':e.kind==='payment'?'New provider payment':e.kind==='unmetered'?'Unpriced provider usage':'Usage sync unavailable'} · {e.day}</p>
          <p className="text-xs opacity-75">{e.agent?e.agent+' · ':''}{e.kind==='payment'?String(e.details.merchant??'Provider')+' · '+usd(Number(e.details.posted_usd)):e.kind==='daily'?(e.details.estimated_usd===null?'No priced calls':usd(Number(e.details.estimated_usd)))+' estimated · '+e.details.unpriced_calls+' unpriced calls':e.kind==='unexpected'?(typeof e.details.provider_delta_usd==='number'?usd(e.details.provider_delta_usd)+' new provider accrual':usd(Number(e.details.day_estimated_usd))+' day estimate'):e.kind==='unmetered'?'Cost not available for this call':String(e.details.source??'Provider')+' data may be incomplete'}</p>
            {e.kind==='daily'&&e.details.summary_version===2&&<p className="text-xs opacity-75">Month posted: {display(typeof e.details.posted_month_usd==='number'?e.details.posted_month_usd:null)} · Monthly recurring: {display(typeof e.details.recurring_month_usd==='number'?e.details.recurring_month_usd:null)} · OpenAI accrued: {display(typeof e.details.openai_accrued_usd==='number'?e.details.openai_accrued_usd:null)} · {e.details.unverified_providers} unverified providers{e.details.partial?' · partial data':''}</p>}
        </article>)}
      </section>
      <h2 className="text-lg font-bold">AI tokens by agent</h2>
      <nav className="flex flex-wrap gap-2">
        {[1, 7, 30, 90, 365].map((d) => (
          <Link
            key={d}
            aria-current={period === d ? 'page' : undefined}
            className="rounded-xl border border-slate-500/30 px-4 py-3 text-sm aria-[current=page]:bg-amber-400 aria-[current=page]:text-slate-950"
            href={'?days=' + d}
          >
            {d === 1 ? 'Today' : d + ' days'}
          </Link>
        ))}
      </nav>
      <div className="rounded-2xl bg-amber-400/10 p-5">
        <p className="text-sm">Estimated cost · priced calls only</p>
        <p className="text-3xl font-bold tabular-nums">
          {priced.length ? usd(priced.reduce((n, r) => n + Number(r.estimated_usd), 0)) : '—'}
        </p>
        <p className="mt-2 text-sm">
          {priced.length} of {rows.length} recorded calls priced · Eastern time
        </p>
      </div>
      {(events.error || history.error) && (
        <p role="alert">Some tracking data is unavailable. Check the database migration.</p>
      )}
      {(events.count ?? 0) > all.length && <p>Partial totals · latest {rows.length} calls</p>}
      <p className="text-sm">
        A dash means missing data. ChatGPT reports and answers have no token breakdown. Chief runs locally in
        the app. Estimates include recorded web searches and may differ from billing.
      </p>
      <div className="divide-y divide-slate-500/20">
        {Object.entries(agents).map(([key, label]) => {
          const external = all.filter((r) => r.agent === key && r.model.startsWith('External ')).length;
          const coverage = summarizeUsage(all.filter(r=>r.agent===key));
          const calls = rows.filter((r) => r.agent === key),
            known = calls.filter((r) => r.input_tokens !== null && r.output_tokens !== null),
            costs = calls.filter((r) => r.estimated_usd !== null);
          const daily = (history.data ?? []).filter((r) => r.agent === key);
          const latest = daily[0],
            first = daily.at(-1);
          const input = known.reduce((n, r) => n + Number(r.input_tokens), 0),
            output = known.reduce((n, r) => n + Number(r.output_tokens), 0);
          return (
            <details key={key} className="py-4">
              <summary className="cursor-pointer">
                <strong>{label}</strong>
                <span className="float-right tabular-nums">
                  {costs.length ? usd(costs.reduce((n, r) => n + Number(r.estimated_usd), 0)) : '—'}
                </span>
                <span className="mt-1 block text-sm opacity-75">
                  {known.length
                    ? (input + output).toLocaleString() + ' tokens'
                    : external
                      ? external + ' external deliveries · tokens unavailable'
                      : key === 'chief'
                        ? 'Rule-based planning · no model call'
                        : 'Usage unavailable'}
                  {known.length < calls.length || costs.length < calls.length ? ' · partial' : ''}
                  {coverage.lastDay&&' · Last recorded '+coverage.lastDay}
                </span>
              </summary>
              <div className="mt-3 space-y-2 rounded-xl bg-slate-500/10 p-4 text-sm">
                <p>{coverage.calls} recorded provider calls · {coverage.priced} priced · {coverage.unpriced} unpriced · {coverage.external} external deliveries</p>
                {external > 0 && <p>External deliveries have no token breakdown; subscription costs are separate.</p>}
                {calls.length > 0 && (
                  <p>
                    {[...new Set(calls.map((c) => c.model))].join(', ')} ·{' '}
                    {known.length
                      ? input.toLocaleString() + ' in / ' + output.toLocaleString() + ' out'
                      : 'Tokens unavailable'}{' '}
                    · {calls.length} calls
                  </p>
                )}
                {latest ? (
                  <>
                    <strong>
                      {labels[key]} · {latest.activity} / {latest.results}
                    </strong>
                    <p>
                      {latest.day} · {latest.pending} pending · {latest.answers} answered in 7 days
                    </p>
                    {first && daily.length > 1 && (
                      <p>
                        Change since {first.day} · {latest.results - first.results} results
                      </p>
                    )}
                    {key === 'workout' && latest.activity >= 3 && latest.results / latest.activity < 0.5 && (
                      <p>Try a shorter session and check that you log completed workouts.</p>
                    )}
                    {key !== 'chief' && key !== 'workout' && (
                      <p>Chief priority adjustment +{latest.boost} / 6</p>
                    )}
                    {daily.map((r) => (
                      <p key={r.day} className="tabular-nums">
                        {r.day} · {r.activity} / {r.results}
                      </p>
                    ))}
                  </>
                ) : (
                  <p>
                    {key === 'manager'
                      ? 'Planning calls are shown separately from workout generation.'
                      : 'No daily snapshot in this period.'}
                  </p>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </main>
  );
}

