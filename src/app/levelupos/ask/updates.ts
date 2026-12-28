'use client';
import { useState, useEffect, useCallback } from 'react';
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
const empty: Preferences = { seen: [], muted: [] };
export function useUpdates(owner: string, initial: Reply[] = []) {
  const key = 'levelup:notifications:' + owner;
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!owner) return;
    function read() {
      try {
        const value = JSON.parse(localStorage.getItem(key) ?? 'null');
        setPrefs(Array.isArray(value?.seen) && Array.isArray(value?.muted) ? value : empty);
      } catch {
        setPrefs(empty);
        setTemporary(true);
      }
    }
    read();
    window.addEventListener('storage', read);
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
      window.removeEventListener('storage', read);
    };
  }, [owner, key, revision]);
  const save = useCallback(
    (next: Preferences) => {
      setPrefs(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        setTemporary(true);
      }
    },
    [key],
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
      if (prefs && ids.length)
        save({ ...prefs, seen: Array.from(new Set([...ids, ...prefs.seen])).slice(0, 500) });
    },
    [prefs, save],
  );
  function mute(scope: AgentScope) {
    if (prefs)
      save({
        ...prefs,
        muted: prefs.muted.includes(scope) ? prefs.muted.filter((s) => s !== scope) : [...prefs.muted, scope],
      });
  }
  const count = threads.reduce((n, t) => n + (t.muted ? 0 : t.unread.length), 0);
  return { threads, mark, mute, count, failed, temporary, feed, refresh: () => setRevision((n) => n + 1) };
}
