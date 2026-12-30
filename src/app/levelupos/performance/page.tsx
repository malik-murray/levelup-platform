import CostControls from './CostControls';
import { serviceSpend, parseCostSnapshot } from '@/lib/levelupos/costs';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { easternClock } from '@/lib/levelupos/sales-research';
import { SCOPE_LABELS } from '@/lib/levelupos/agent-context';

const agents = { chief: 'Chief of Staff', ...SCOPE_LABELS, workout: 'Workout', manager: 'Workout manager', fitness:'Fitness coaching', news:'News analysis', emotions:'Emotional reflection' };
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
  const period = [1, 7, 30].includes(days) ? days : 7;
  const today = easternClock(new Date()).date;
  const start = new Date(Date.parse(today) - (period - 1) * 86400000).toISOString().slice(0, 10);
  const month = today.slice(0,7)+'-01';
  const [events, history, settings, costEvents, invoiceRows, transactions, categories, monthUsage, financeSnapshot, accounts, connections] = await Promise.all([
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
  ]);
  const all = (events.data ?? []).map((r) => ({
    ...r,
    agent: r.agent === 'workout' && r.event_key?.startsWith('manager:') ? 'manager' : r.agent,
  }));
  const rows = all.filter((r) => !r.model.startsWith('External '));
  const priced = rows.filter((r) => r.estimated_usd !== null);
  const snapshot = financeSnapshot.data ? parseCostSnapshot(financeSnapshot.data.services) : null;
  const confirmed = snapshot?.filter(r=>r.posted_usd!==null) ?? [];
  const techTotal = confirmed.filter(r=>r.group==='technology').reduce((n,r)=>n+(r.posted_usd??0),0);
  const otherTotal = confirmed.filter(r=>r.group!=='technology').reduce((n,r)=>n+(r.posted_usd??0),0);
  const monthlyEstimated = snapshot?.filter(r=>r.monthly_equivalent_usd!==null) ?? [];
  const recurringTotal = monthlyEstimated.reduce((n,r)=>n+(r.monthly_equivalent_usd??0),0);
  const spending=serviceSpend(transactions.data??[],categories.data??[],accounts.data??[],connections.data??[]);
  const monthPriced=(monthUsage.data??[]).filter(r=>!r.model.startsWith('External ')&&r.estimated_usd!==null);
  const estimatedMonth=monthPriced.reduce((n,r)=>n+Number(r.estimated_usd),0);
  const daysElapsed=Number(today.slice(-2));
  const monthDays=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).getUTCDate();
  const projection=daysElapsed>=7&&monthPriced.length>0?estimatedMonth/daysElapsed*monthDays:null;
  const partial=!!(transactions.error||categories.error||(transactions.count??0)>(transactions.data?.length??0));
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-8">
      <Link href="/dashboard" className="text-sm underline">
        ← Dashboard
      </Link>
      <h1 className="text-3xl font-bold">Cost &amp; Usage</h1>
      <section className="space-y-3 rounded-2xl border border-slate-500/30 p-5">
        <p className="text-sm opacity-75">Month to date · {month.slice(0,7)} · {snapshot?'connected Finances snapshot':'estimated posted app transactions'}</p>
        <p className="text-3xl font-bold tabular-nums">{snapshot?(confirmed.length?usd(techTotal+otherTotal):'Unverified'):transactions.error||categories.error?'Unavailable':usd(spending.net)}</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>Technology &amp; services<br/><strong>{snapshot?usd(techTotal):usd(spending.technology)}</strong></div>
          <div>Other subscriptions<br/><strong>{snapshot?usd(otherTotal):usd(spending.subscriptions)}</strong></div>
          {snapshot&&<div>Recurring monthly equivalent<br/><strong>{monthlyEstimated.length?usd(recurringTotal):'Unverified'}</strong></div>}
          <div>Metered GPT estimate<br/><strong>{monthPriced.length?usd(estimatedMonth):'Unavailable'}</strong></div>
          <div>Projected API estimate<br/><strong>{projection===null||monthUsage.error?'Unavailable':usd(projection)}</strong></div>
        </div>
        <p className="text-xs opacity-75">Posted spending is based on matched merchants and subscription categories in the app&apos;s financial records. It is not an all-provider bill. GPT estimates and provider invoice totals are shown separately to avoid double-counting. Projections assume the month-to-date average continues; incomplete usage can understate them.</p>
        {snapshot&&<p className="text-xs opacity-75">Snapshot {financeSnapshot.data?.report_date}: {financeSnapshot.data?.coverage}. App matched transactions are not added to this snapshot.</p>}
        {spending.likelyDuplicateCount>0&&<p className="text-sm text-amber-600">Likely duplicate linked-account entries excluded from app estimate: {spending.likelyDuplicateCount} ({usd(spending.likelyDuplicateNet)}). Review bank connections to confirm; no transactions were removed.</p>}
        {!snapshot&&(accounts.error||connections.error)&&<p className="text-sm">Linked-account duplicate check unavailable.</p>}
        {!snapshot&&partial&&<p role="alert" className="text-sm text-amber-600">Bank data is partial or unavailable.</p>}
        {(monthUsage.count??0)>(monthUsage.data?.length??0)&&<p className="text-sm">API estimate is partial.</p>}
      </section>
      {snapshot&&<section className="divide-y divide-slate-500/20">
       <h2 className="text-lg font-bold py-2">Connected subscription details</h2>
       {snapshot.map(r=><div key={r.name} className="flex justify-between gap-3 py-3"><div><strong>{r.name}</strong><p className="text-xs">{r.purpose} · {r.group}</p>{r.next_payment&&<p className="text-xs">Next expected {r.next_payment}</p>}</div><div className="text-right text-sm"><p>{r.posted_usd===null?'Unverified':usd(r.posted_usd)} posted</p><p className="opacity-75">{r.monthly_equivalent_usd===null?'Unknown recurring cost':usd(r.monthly_equivalent_usd)+'/mo estimate'}</p></div></div>)}
      </section>}
      <section className="divide-y divide-slate-500/20">
        <h2 className="text-lg font-bold py-2">{snapshot?'App ledger cross-check (not additive)':'What you’re paying for'}</h2>
        {spending.rows.map(r=>{
          const invoice=invoiceRows.data?.find(i=>i.provider===r.key);
          return <div key={r.key} className="flex justify-between gap-3 py-3">
            <div><strong>{r.name}</strong><p className="text-xs opacity-75">{r.purpose}</p>
              {r.latestDate&&<p className="text-xs">Last matched charge {r.latestDate} · {usd(r.latestAmount??0)}</p>}
              {invoice&&<p className="text-xs">Manually reconciled invoice: {usd(Number(invoice.confirmed_usd))}</p>}
            </div><span className="text-right tabular-nums">{r.charges||r.refunds?usd(r.net):'Unverified'}</span>
          </div>;
        })}
        {invoiceRows.data?.filter(i=>!spending.rows.some(r=>r.key===i.provider)).map(i=><p key={i.provider} className="py-2 text-sm">{i.provider} · reconciled invoice {usd(Number(i.confirmed_usd))}; payment not verified</p>)}
      </section>
      <CostControls owner={user.id} month={month} settings={settings.data?{...settings.data,alert_above_usd:Number(settings.data.alert_above_usd)}:null}/>
      <section className="rounded-2xl border border-slate-500/30 p-4 space-y-3">
        <h2 className="text-lg font-bold">Cost notifications</h2>
        {costEvents.error?<p>Cost feed unavailable.</p>:!costEvents.data?.length?<p className="text-sm">No cost reports or alerts recorded yet.</p>:costEvents.data.map(e=><article key={e.event_id} className="border-b border-slate-500/20 pb-2">
          <p className="font-semibold">{e.kind==='daily'?'9 PM daily report':e.kind==='unexpected'?'API spending alert':e.kind==='payment'?'New provider payment':e.kind==='unmetered'?'Unpriced provider usage':'Usage sync unavailable'} · {e.day}</p>
          <p className="text-xs opacity-75">{e.agent?e.agent+' · ':''}{e.kind==='payment'?String(e.details.merchant??'Provider')+' · '+usd(Number(e.details.posted_usd)):e.kind==='daily'?(e.details.estimated_usd===null?'No priced calls':usd(Number(e.details.estimated_usd)))+' estimated · '+e.details.unpriced_calls+' unpriced calls':e.kind==='unexpected'?usd(Number(e.details.day_estimated_usd))+' day estimate':e.kind==='unmetered'?'Cost not available for this call':'Railway data may be incomplete'}</p>
        </article>)}
      </section>
      <h2 className="text-lg font-bold">AI tokens by agent</h2>
      <nav className="flex gap-2">
        {[1, 7, 30].map((d) => (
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
                </span>
              </summary>
              <div className="mt-3 space-y-2 rounded-xl bg-slate-500/10 p-4 text-sm">
                {external > 0 && <p>{external} external deliveries excluded from API totals</p>}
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

