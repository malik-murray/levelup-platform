import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { easternClock } from '@/lib/levelupos/sales-research';
import { SCOPE_LABELS } from '@/lib/levelupos/agent-context';

const agents = { chief: 'Chief of Staff', ...SCOPE_LABELS, workout: 'Workout', manager: 'Workout manager' };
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
  const [events, history] = await Promise.all([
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
  ]);
  const all = (events.data ?? []).map((r) => ({
    ...r,
    agent: r.agent === 'workout' && r.event_key?.startsWith('manager:') ? 'manager' : r.agent,
  }));
  const rows = all.filter((r) => !r.model.startsWith('External '));
  const priced = rows.filter((r) => r.estimated_usd !== null);
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-8">
      <Link href="/dashboard" className="text-sm underline">
        ← Dashboard
      </Link>
      <h1 className="text-3xl font-bold">Agent usage & progress</h1>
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

