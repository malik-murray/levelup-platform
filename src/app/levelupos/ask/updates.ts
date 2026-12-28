'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { AGENT_SCOPES, type AgentScope } from '@/lib/levelupos/agent-context';
import type { DashboardPreview } from '@/lib/levelupos/dashboard-preview';

export type Reply = { id: string; scope: AgentScope; answered_at: string | null };
export type Feed = DashboardPreview & { replies: Reply[] | null; owner: string };
export function reports(d: DashboardPreview | null) {
  const { sales, career, finance, funding, contracts, markets } = d ?? {};
  return {
    sales: sales?.latest && {
      date: sales.latest.run_date,
      text: sales.latest.inserted_count + ' prospects added · ' + sales.latest.status,
    },
    career: career?.latest && {
      date: career.latest.runDate,
      text: career.total + ' open jobs tracked' + (career.latest.fullCoverage ? '' : ' · Incomplete scan'),
    },
    finance: finance && { date: finance.reportDate, text: 'Financial review · ' + finance.status },
    funding: funding?.latest && {
      date: funding.latest.run_date,
      text: funding.latest.added + ' funding opportunities added · ' + funding.latest.status,
    },
    contracting: contracts?.latest && {
      date: contracts.latest.run_date,
      text: contracts.latest.added + ' contracts added · ' + contracts.latest.status,
    },
    markets: markets?.reportDate
      ? {
          date: markets.reportDate,
          text: markets.coveredCount + ' of ' + markets.watchlistCount + ' watchlist items covered',
        }
      : null,
  };
}
type Preferences = { seen: string[]; muted: AgentScope[] };
export async function notificationRequest(owner: string, options: Record<string, unknown>) {
  const response = await fetch('/api/levelupos/notifications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ owner, ...options }),
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.message || 'Could not update notifications. Retry.');
  return data;
}
export function useUpdates(owner: string, initial: Reply[] = []) {
  const generation = useRef(0);
  const pending = useRef(0);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!owner) return;
    let stopped = false;
    async function sync() {
      if (document.hidden || pending.current) return;
      const version = ++generation.current;
      try {
        const data: Preferences = await notificationRequest(owner, { action: 'state' });
        if (stopped || version !== generation.current) return;
        setPrefs(data);
        setTemporary(false);
      } catch {
        if (!stopped) setTemporary(true);
      }
    }
    void sync();
    const poll = setInterval(sync, 15000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const response = await fetch('/api/levelupos/dashboard-preview', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const data: Feed = await response.json();
        if (data.owner !== owner) throw Error();
        setFeed(data);
        setFailed(!data.replies);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', load);
      stopped = true;
      clearInterval(poll);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [owner, revision]);
  const writes = useRef(Promise.resolve());
  const save = useCallback(
    (change: Record<string, unknown>) => {
      generation.current++;
      pending.current++;
      writes.current = writes.current.then(async () => {
        try {
          await notificationRequest(owner, { action: 'change', ...change });
        } catch {
          setTemporary(true);
        } finally {
          pending.current--;
        }
      });
    },
    [owner],
  );
  const latest = reports(feed);
  const replies = feed?.replies ?? initial;
  const threads = AGENT_SCOPES.map((scope) => {
    const report = latest[scope];
    const ids = replies.filter((q) => q.scope === scope && q.answered_at).map((q) => q.id);
    if (report) ids.push(scope + ':' + report.date);
    const unread = prefs ? ids.filter((id) => !prefs.seen.includes(id)) : [];
    return { scope, report, unread, muted: !!prefs?.muted.includes(scope) };
  });
  const mark = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      setPrefs((p) => (p ? { ...p, seen: Array.from(new Set([...ids, ...p.seen])).slice(0, 500) } : p));
      save({ ids });
    },
    [save],
  );
  function mute(scope: AgentScope) {
    if (!prefs) return;
    const silence = !prefs.muted.includes(scope);
    setPrefs({ ...prefs, muted: silence ? [...prefs.muted, scope] : prefs.muted.filter((s) => s !== scope) });
    save({ agent: scope, silence });
  }
  const count = threads.reduce((n, t) => n + (t.muted ? 0 : t.unread.length), 0);
  return { threads, mark, mute, count, failed, temporary, feed, refresh: () => setRevision((n) => n + 1) };
}
