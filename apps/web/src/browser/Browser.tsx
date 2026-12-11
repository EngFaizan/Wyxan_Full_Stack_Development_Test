'use client';

import { useCallback, useEffect, useReducer, useState } from 'react';
import type { NotFoundDto, SiteDto } from '@sw/shared';
import { fetchSite } from './api';
import { Chrome } from './Chrome';
import { PageFrame } from './PageFrame';
import { canBack, canForward, current, initialSession, reduce } from './session';

type View =
  | { key: string; status: 'shown'; site: SiteDto }
  | { key: string; status: 'not-found'; address: string }
  | { key: string; status: 'error' };

/**
 * The browser: chrome row on top, the current page below.
 *
 * Step 11 wires the session reducer and a plain fetch of the current site into
 * the sandboxed PageFrame. Step 12 moves this into the useBrowser hook with
 * caching, revision pinning, sessionStorage and the stale-response guard.
 */
export function Browser() {
  // A fixed key for the first blank entry: render must stay deterministic (it is
  // prerendered), and every later entry gets a random key in an event handler.
  const [session, dispatch] = useReducer(reduce, 'initial', initialSession);
  const entry = current(session)!;
  const [view, setView] = useState<View | null>(null);
  const [reloads, setReloads] = useState(0);

  const go = useCallback((address: string) => {
    dispatch({ type: 'navigate', address, key: crypto.randomUUID() });
  }, []);
  const back = useCallback(() => dispatch({ type: 'back' }), []);
  const forward = useCallback(() => dispatch({ type: 'forward' }), []);
  const onKey = useCallback((d: 'back' | 'forward') => dispatch({ type: d }), []);

  const isInternal = entry.address.startsWith('about:');
  useEffect(() => {
    if (isInternal) return;
    const ctrl = new AbortController();
    fetchSite(entry.address, undefined, ctrl.signal)
      .then((r: SiteDto | NotFoundDto) =>
        setView(
          r.found
            ? { key: entry.key, status: 'shown', site: r }
            : { key: entry.key, status: 'not-found', address: r.address },
        ),
      )
      .catch(() => {
        if (!ctrl.signal.aborted) setView({ key: entry.key, status: 'error' });
      });
    return () => ctrl.abort();
  }, [entry.key, entry.address, isInternal, reloads]);

  // A view left over from another entry means this one is still loading.
  const shown = view && view.key === entry.key ? view : null;
  const loading = !isInternal && !shown;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Chrome
        address={entry.address}
        loading={loading}
        canBack={canBack(session)}
        canForward={canForward(session)}
        onBack={back}
        onForward={forward}
        onReload={() => setReloads((n) => n + 1)}
        onGo={go}
      />
      <main className="flex-1 bg-white">
        {isInternal ? (
          <p className="p-8 text-zinc-500">
            <code className="font-mono text-zinc-800">{entry.address}</code> arrives in a later step.
          </p>
        ) : !shown ? null : shown.status === 'shown' ? (
          <PageFrame
            key={shown.site.revisionId}
            html={shown.site.safeHtml}
            title={shown.site.title}
            onNavigate={go}
            onKey={onKey}
          />
        ) : shown.status === 'not-found' ? (
          <p className="p-8 text-zinc-600">
            No such address: <code className="font-mono">{shown.address}</code>
          </p>
        ) : shown.status === 'error' ? (
          <p className="p-8 text-red-700">Could not reach the small web. Is the API running?</p>
        ) : null}
      </main>
    </div>
  );
}
