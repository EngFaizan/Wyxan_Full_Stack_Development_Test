'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryItemDto, Via } from '@sw/shared';
import { fetchHistory } from '../api';
import { groupByDay, timeOf } from './historyDays';

/** Small pages so the infinite scroll is real even with an hour of seeded history. */
export const HISTORY_PAGE_SIZE = 10;

const VIA_LABEL: Record<Via, string> = {
  typed: 'typed',
  link: 'link',
  back: 'back',
  forward: 'forward',
  history: 'from history',
  search: 'from search',
  reload: 'reload',
};

/** What this entry's History page had loaded, kept so Back shows the same list (and depth). */
export type SavedHistory = { personId: string; list: ListState };

type Props = {
  personId: string | null;
  onOpen: (address: string) => void;
  saved?: SavedHistory;
  onSave?: (s: SavedHistory) => void;
};

/** about:history: one person's visits, newest first, grouped by day, loaded as you scroll. */
export function HistoryPage({ personId, onOpen, saved, onSave }: Props) {
  if (!personId) {
    return (
      <section className="mx-auto max-w-2xl p-10">
        <h1 className="text-2xl font-semibold text-zinc-800">History</h1>
        <p className="mt-3 text-zinc-500">Choose who is browsing to see their history.</p>
      </section>
    );
  }
  // key: switching person starts a fresh list
  return (
    <HistoryList
      key={personId}
      personId={personId}
      onOpen={onOpen}
      saved={saved?.personId === personId && saved.list.status !== 'loading' ? saved.list : undefined}
      onSave={(list) => onSave?.({ personId, list })}
    />
  );
}

type ListState = {
  items: HistoryItemDto[];
  nextBefore: string | null;
  status: 'loading' | 'idle' | 'error' | 'end';
};

function HistoryList({
  personId,
  onOpen,
  saved,
  onSave,
}: {
  personId: string;
  onOpen: (address: string) => void;
  saved?: ListState;
  onSave: (list: ListState) => void;
}) {
  const [state, setState] = useState<ListState>(saved ?? { items: [], nextBefore: null, status: 'loading' });
  const restored = useRef(!!saved);
  const inFlight = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(
    (before: string | null) => {
      if (inFlight.current) return; // one page at a time
      const ctrl = new AbortController();
      inFlight.current = ctrl;
      setState((s) => ({ ...s, status: 'loading' }));
      fetchHistory(personId, before, HISTORY_PAGE_SIZE, ctrl.signal)
        .then((page) =>
          setState((s) => ({
            items: before ? [...s.items, ...page.items] : page.items,
            nextBefore: page.nextBefore,
            status: page.nextBefore ? 'idle' : 'end',
          })),
        )
        .catch(() => {
          if (!ctrl.signal.aborted) setState((s) => ({ ...s, status: 'error' }));
        })
        .finally(() => {
          if (inFlight.current === ctrl) inFlight.current = null;
        });
    },
    [personId],
  );

  // Keep what is loaded for this entry, so going back shows exactly this list.
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  useEffect(() => {
    save.current(state);
  }, [state]);

  // First page (unless we came back to a list already loaded), and stop any request when leaving.
  useEffect(() => {
    if (!restored.current) load(null);
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [load]);

  // Infinite scroll: when the bottom comes into view, load the next (older) page.
  const { nextBefore, status } = state;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || status !== 'idle' || !nextBefore) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) load(nextBefore);
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [nextBefore, status, load]);

  const days = groupByDay(state.items);

  return (
    <section className="mx-auto max-w-2xl p-10">
      <h1 className="text-2xl font-semibold text-zinc-800">History</h1>
      {state.status === 'end' && state.items.length === 0 && (
        <p className="mt-3 text-zinc-500">Nowhere yet. Pages you visit will show up here.</p>
      )}
      {days.map((d) => (
        <div key={d.day} className="mt-8">
          <h2 className="sticky top-12 border-b border-zinc-200 bg-white/95 py-2 text-sm font-semibold text-zinc-500">
            {d.label}
          </h2>
          <ol>
            {d.items.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => onOpen(v.address)}
                  className={`flex w-full items-baseline gap-4 rounded-md px-2 py-2 text-left hover:bg-zinc-50 ${v.found ? '' : 'opacity-50'}`}
                  title={v.found ? `Open ${v.address}` : `Nothing was at ${v.address}`}
                  data-found={v.found}
                >
                  <time dateTime={v.at} className="w-12 shrink-0 font-mono text-xs text-zinc-500">
                    {timeOf(v.at)}
                  </time>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${v.found ? 'text-zinc-900' : 'text-zinc-500 line-through'}`}>
                      {v.title ?? 'No such address'}
                    </span>
                    <span className="block truncate font-mono text-xs text-zinc-500">{v.address}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                    {VIA_LABEL[v.via]}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <div ref={sentinel} aria-hidden className="h-1" />
      {state.status === 'loading' && <p className="mt-6 text-sm text-zinc-500" role="status">Loading…</p>}
      {state.status === 'error' && (
        <p className="mt-6 text-sm text-red-700">
          Could not load history.{' '}
          <button type="button" className="underline" onClick={() => load(state.nextBefore)}>
            Try again
          </button>
        </p>
      )}
      {state.status === 'end' && state.items.length > 0 && (
        <p className="mt-6 text-center text-sm text-zinc-400">That’s everything.</p>
      )}
    </section>
  );
}
