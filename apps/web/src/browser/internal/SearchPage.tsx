'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { highlightParts, type SearchHitDto } from '@sw/shared';
import { fetchSearch } from '../api';

/** What this entry's results page had loaded, kept so Back returns to the same results. */
export type SavedSearch = { q: string; hits: SearchHitDto[]; nextPage: number | null };

type Props = {
  q: string;
  onOpen: (address: string) => void; // opening a result: via 'search'
  onPublish: () => void;
  saved?: SavedSearch;
  onSave?: (s: SavedSearch) => void;
};

type State = SavedSearch & { status: 'loading' | 'idle' | 'error' };

/** about:search?q=…: results live in back/forward like any page; the query is in the address. */
export function SearchPage({ q, onOpen, onPublish, saved, onSave }: Props) {
  const usable = saved && saved.q === q ? saved : undefined;
  const [state, setState] = useState<State>(
    usable ? { ...usable, status: 'idle' } : { q, hits: [], nextPage: 0, status: 'loading' },
  );
  const inFlight = useRef<AbortController | null>(null);

  const load = useCallback(
    (page: number) => {
      if (inFlight.current || !q) return;
      const ctrl = new AbortController();
      inFlight.current = ctrl;
      setState((s) => ({ ...s, status: 'loading' }));
      fetchSearch(q, page, ctrl.signal)
        .then((r) =>
          setState((s) => ({
            q,
            hits: page === 0 ? r.hits : [...s.hits, ...r.hits],
            nextPage: r.hasMore ? page + 1 : null,
            status: 'idle',
          })),
        )
        .catch(() => {
          if (!ctrl.signal.aborted) setState((s) => ({ ...s, status: 'error' }));
        })
        .finally(() => {
          if (inFlight.current === ctrl) inFlight.current = null;
        });
    },
    [q],
  );

  // First page, unless we came back to results already loaded.
  const restored = useRef(!!usable);
  useEffect(() => {
    if (!restored.current) load(0);
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [load]);

  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  useEffect(() => {
    if (state.status === 'idle') save.current?.({ q: state.q, hits: state.hits, nextPage: state.nextPage });
  }, [state]);

  if (!q) {
    return (
      <section className="mx-auto max-w-2xl p-10">
        <h1 className="text-2xl font-semibold text-zinc-800">Search</h1>
        <p className="mt-3 text-zinc-500">Type a few words in the address bar to search the small web.</p>
      </section>
    );
  }

  const nothing = state.status === 'idle' && state.hits.length === 0;
  return (
    <section className="mx-auto max-w-2xl p-10">
      <h1 className="text-2xl font-semibold text-zinc-800">Search</h1>
      <p className="mt-1 text-sm text-zinc-500">
        {nothing ? 'No results' : state.status === 'loading' && state.hits.length === 0 ? 'Searching…' : 'Results'} for{' '}
        <q className="text-zinc-800">{q}</q>
      </p>

      {nothing && (
        <div className="mt-8">
          <p className="text-zinc-700">
            Nothing on the small web mentions <q>{q}</q>.
          </p>
          <button
            type="button"
            onClick={onPublish}
            className="mt-4 h-9 rounded-md bg-sky-700 px-4 text-sm text-white hover:bg-sky-800"
          >
            Publish something about it
          </button>
        </div>
      )}

      <ol className="mt-6 space-y-5">
        {state.hits.map((h) => (
          <li key={h.address}>
            <button type="button" onClick={() => onOpen(h.address)} className="group block w-full text-left">
              <span className="block text-lg text-sky-800 group-hover:underline">
                <Highlighted text={h.title} q={q} />
              </span>
              <span className="block font-mono text-xs text-emerald-800">{h.address}</span>
              <span className="mt-1 block text-sm leading-relaxed text-zinc-700">
                <Highlighted text={h.snippet} q={q} />
              </span>
            </button>
          </li>
        ))}
      </ol>

      {state.status === 'loading' && state.hits.length > 0 && (
        <p role="status" className="mt-6 text-sm text-zinc-500">
          Loading more…
        </p>
      )}
      {state.status === 'idle' && state.nextPage !== null && (
        <button
          type="button"
          onClick={() => load(state.nextPage!)}
          className="mt-8 h-9 rounded-md border border-zinc-300 bg-white px-4 text-sm hover:bg-zinc-50"
        >
          More results
        </button>
      )}
      {state.status === 'error' && (
        <p className="mt-6 text-sm text-red-700">
          Search failed.{' '}
          <button type="button" className="underline" onClick={() => load(state.hits.length ? (state.nextPage ?? 0) : 0)}>
            Try again
          </button>
        </p>
      )}
    </section>
  );
}

/** Query words wrapped in <mark>. Text stays text: React escapes it, nothing is parsed as HTML. */
function Highlighted({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.match ? (
          <mark key={i} className="rounded-sm bg-amber-200 px-0.5 text-inherit">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
