'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { SCOPE_LABELS, type AgentScope } from '@/lib/levelupos/agent-context';
import { sourceUrl } from '@/lib/levelupos/market-agent';
import { useUpdates, type Reply } from './updates';
import './inbox.css';
import PushControl from './PushControl';

export type Question = Reply & {
  question: string;
  created_at: string;
  status: 'pending' | 'answered';
  answer: string | null;
  sources: { title: string; url: string }[];
};
const paths = {
  sales: '/levelupos/sales',
  career: '/career',
  finance: '/finance/agent',
  contracting: '/levelupos/contracts',
  funding: '/levelupos/funding',
  markets: '/markets/agent',
};
function Avatar({ scope }: { scope: AgentScope }) {
  return (
    <span className={'avatar ' + scope} aria-hidden>
      {{ sales: 'SB', career: 'CA', finance: 'PF', contracting: 'GC', funding: 'GF', markets: 'SC' }[scope]}
    </span>
  );
}
function Send() {
  const { pending } = useFormStatus();
  return (
    <button className="send" disabled={pending}>
      {pending ? 'Sending…' : 'Send'}
    </button>
  );
}
function stamp(value: string, short = false) {
  const day = value.length === 10;
  return new Date(day ? value + 'T12:00:00Z' : value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
    ...(!short && !day ? { hour: 'numeric', minute: '2-digit' as const } : {}),
  });
}
export default function Inbox({
  owner,
  questions,
  selected,
  submitAction,
  unavailable,
  inCenter = false,
}: {
  owner: string;
  questions: Question[];
  selected: AgentScope | null;
  submitAction: (data: FormData) => Promise<string>;
  unavailable: boolean;
  inCenter?: boolean;
}) {
  const router = useRouter();
  const inboxPath = inCenter ? '/levelupos/chief-of-staff?view=inbox' : '/levelupos/ask';
  const threadPath = (scope: AgentScope) => inboxPath + (inCenter ? '&agent=' : '?agent=') + encodeURIComponent(scope);
  const reportPath = (scope: AgentScope) => inCenter && scope === 'sales' ? '/levelupos/chief-of-staff?view=sales' : paths[scope];
  const [status, setStatus] = useState<{ agent: AgentScope; result: string } | null>(null);
  const result = status?.agent === selected ? status.result : null;
  const error = result === 'sent' ? null : result;
  const lastRefresh = useRef<unknown>(null);
  const { threads, mark, mute, count, failed, temporary, feed } = useUpdates(owner, questions);
  const [search, setSearch] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [drafts, setDrafts] = useState<Partial<Record<AgentScope, string>>>({});
  const log = useRef<HTMLDivElement>(null);
  const rows = threads
    .map((t) => {
      const messages = questions.filter((q) => q.scope === t.scope);
      const events = messages.flatMap((q) => [
        {
          id: q.id + '-q',
          at: q.created_at,
          body: q.question,
          mine: true,
          pending: q.status === 'pending',
          sources: [] as Question['sources'],
          report: false,
        },
        ...(q.answer
          ? [
              {
                id: q.id,
                at: q.answered_at || q.created_at,
                body: q.answer,
                mine: false,
                pending: false,
                sources: q.sources,
                report: false,
              },
            ]
          : []),
      ]);
      if (t.report)
        events.push({
          id: t.scope + ':' + t.report.date,
          at: t.report.date,
          body: t.report.text,
          mine: false,
          pending: false,
          sources: [],
          report: true,
        });
      events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      const last = events.at(-1);
      return { ...t, events, last, time: last ? Date.parse(last.at) : 0 };
    })
    .sort((a, b) => b.time - a.time);
  const current = rows.find((t) => t.scope === selected);
  const visible = rows.filter(
    (t) =>
      (!onlyNew || t.unread.length) &&
      [SCOPE_LABELS[t.scope], ...t.events.map((e) => e.body)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    if (feed?.replies?.some((r) => !questions.some((q) => q.id === r.id && q.answered_at === r.answered_at)))
      if (lastRefresh.current !== feed) {
        lastRefresh.current = feed;
        router.refresh();
      }
  }, [feed, router, questions]);
  const readable = current?.unread.filter((id) => current.events.some((e) => e.id === id)).join(',') || '';
  useEffect(() => {
    if (!readable) return;
    const read = () => {
      if (!document.hidden) mark(readable.split(','));
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [readable, mark]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [selected, current?.last?.id]);
  return (
    <main className="lu-inbox">
      <header>
        <Link href="/dashboard">‹ Dashboard</Link>
        <h1>Agent inbox</h1>
        <Link href="/levelupos/context">Context</Link>
      </header>
      {error && (
        <p role="alert">
          {error === 'limit'
            ? '20 questions pending. Wait for a reply before sending more.'
            : error === 'invalid'
              ? 'Enter 1 to 1,500 characters.'
              : 'Could not send. Please retry.'}
        </p>
      )}
      {(failed || unavailable) && (
        <p role="alert">
          Some updates are unavailable. <button onClick={() => location.reload()}>Retry</button>
        </p>
      )}
      {temporary && <p role="status">Sync unavailable. Check your connection and retry.</p>}
      <div className={'mailbox ' + (selected ? 'reading' : '')}>
        <section className="directory" aria-label="Conversations">
          <div className="filters">
            <input
              type="search"
              placeholder="Search messages"
              aria-label="Search messages"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div>
              <button aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>
                All
              </button>
              <button aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>
                Unread
              </button>
              {count > 0 && (
                <button onClick={() => mark(rows.flatMap((t) => t.unread))}>Mark all read</button>
              )}
            </div>
          </div>
          <div className="people">
            {visible.map((t) => (
              <Link
                key={t.scope}
                href={threadPath(t.scope)}
                aria-current={selected === t.scope ? 'page' : undefined}
              >
                <Avatar scope={t.scope} />
                <div>
                  <div>
                    <strong>{SCOPE_LABELS[t.scope]}</strong>
                    <small>{t.last && stamp(t.last.at, true)}</small>
                  </div>
                  <div>
                    <span>
                      {t.last ? (t.last.mine ? 'You · ' : '') + t.last.body : 'Start a conversation'}
                    </span>
                    {t.muted ? (
                      <small>Muted</small>
                    ) : t.unread.length > 0 ? (
                      <b aria-label={t.unread.length + ' unread'}>{t.unread.length}</b>
                    ) : null}
                  </div>
                </div>
              </Link>
            ))}
            {!visible.length && <p>{search ? 'No matches' : 'All caught up'}</p>}
          </div>
          <PushControl owner={owner} />
        </section>
        {selected && current ? (
          <section className="thread" aria-label={SCOPE_LABELS[selected]}>
            <header>
              <Link className="back" href={inboxPath} aria-label="Back to inbox">
                ‹
              </Link>
              <Avatar scope={selected} />
              <div>
                <h2>{SCOPE_LABELS[selected]}</h2>
                <Link href={reportPath(selected)}>Open agent ↗</Link>
              </div>
              <button onClick={() => mute(selected)} title="Toggle inbox badges for this agent">
                {current.muted ? 'Unmute' : 'Mute'}
              </button>
            </header>
            <div ref={log} className="history" role="log">
              {!current.events.length && <p>What would you like to ask {SCOPE_LABELS[selected]}?</p>}
              {current.events.map((e) => (
                <article key={e.id} className={e.mine ? 'outgoing' : ''}>
                  <small>
                    {e.mine ? 'You' : e.report ? 'Latest report' : SCOPE_LABELS[selected]} · {stamp(e.at)}
                    {e.pending ? ' · Queued' : ''}
                  </small>
                  <div>
                    <p>{e.body}</p>
                    {e.report && <Link href={reportPath(selected)}>View report →</Link>}
                    {Array.isArray(e.sources) && e.sources.length > 0 && (
                      <details>
                        <summary>Sources</summary>
                        {e.sources.map(
                          (s, i) =>
                            sourceUrl(s.url) && (
                              <a key={i} href={sourceUrl(s.url)!} target="_blank" rel="noopener noreferrer">
                                {s.title}
                              </a>
                            ),
                        )}
                      </details>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <form
              key={selected}
              action={async (data) => {
                const result = await submitAction(data).catch(() => 'save');
                setStatus({ agent: selected, result });
                if (result !== 'sent') return;
                router.refresh();
                setDrafts((d) => (d[selected] === data.get('question') ? { ...d, [selected]: '' } : d));
              }}
            >
              <input type="hidden" name="scope" value={selected} />
              <textarea
                aria-label="Message"
                name="question"
                required
                maxLength={1500}
                rows={2}
                placeholder="Write a message…"
                value={drafts[selected] ?? ''}
                onChange={(e) => {
                  setStatus(null);
                  setDrafts({ ...drafts, [selected]: e.target.value });
                }}
              />
              <div>
                <small>
                  {result === 'sent' && <span role="status">Queued · </span>}Replies around 8 AM ET
                  <br />
                  Keep account details private.
                </small>
                <Send />
              </div>
            </form>
          </section>
        ) : (
          <section className="placeholder">
            <h2>Select a conversation</h2>
            <p>Review reports or ask one of your six agents.</p>
            <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">
              Ask in ChatGPT now ↗
            </a>
          </section>
        )}
      </div>
    </main>
  );
}
