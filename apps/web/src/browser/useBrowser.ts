'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { isInternalAddress, type NotFoundDto, type SiteDto, type Via } from '@sw/shared';
import { fetchSite } from './api';
import { canBack, canForward, current, reduce, type Entry } from './session';
import { loadSession, mirrorAddress, saveSession } from './storage';

/** What one entry loaded: kept per entry key, so going back is instant and exact. */
export type Payload = SiteDto | NotFoundDto | { found: 'error'; address: string };

export type View =
  | { status: 'internal'; address: string } // about:* pages render React, not the frame
  | { status: 'loading'; address: string }
  | { status: 'shown'; site: SiteDto }
  | { status: 'not-found'; address: string }
  | { status: 'error'; address: string };

const newKey = () => crypto.randomUUID();
const MAX_CACHED = 100;

function viewOf(entry: Entry, payload: Payload | undefined): View {
  if (isInternalAddress(entry.address)) return { status: 'internal', address: entry.address };
  if (!payload) return { status: 'loading', address: entry.address };
  if (payload.found === true) return { status: 'shown', site: payload };
  if (payload.found === false) return { status: 'not-found', address: payload.address };
  return { status: 'error', address: payload.address };
}

/**
 * The browser's brain: session (back/forward), what each entry shows, and how
 * the person got there.
 *
 * Stale responses cannot show: every response is stored under the key of the
 * entry that asked for it, and the page renders whatever is stored under the
 * CURRENT entry's key. A slow answer for a page already left just fills the
 * cache for that entry (useful if we go back to it) and is never shown in the
 * wrong place. A second fetch for the same entry (reload) supersedes the first.
 */
export function useBrowser() {
  // Browser renders client-only (see app/page.tsx), so storage is readable here.
  const [session, dispatch] = useReducer(reduce, undefined, () => loadSession(newKey));
  const entry = current(session)!;
  const [pages, setPages] = useState<ReadonlyMap<string, Payload>>(() => new Map());
  const latestRequest = useRef(new Map<string, number>()); // entry key -> request id
  const requestSeq = useRef(0);
  const [reloads, setReloads] = useState(0); // forces a refetch even if one is already in flight
  const pendingVia = useRef<Via>('typed'); // how we arrived at the current entry (visits, step 13)

  // Persist the session and mirror the address on every change.
  useEffect(() => {
    saveSession(session);
  }, [session]);
  useEffect(() => {
    mirrorAddress(entry.address);
  }, [entry.address]);

  const store = useCallback((key: string, payload: Payload | null) => {
    setPages((prev) => {
      const next = new Map(prev);
      next.delete(key); // re-insert so the map stays in least-recently-stored order
      if (payload) next.set(key, payload);
      while (next.size > MAX_CACHED) next.delete(next.keys().next().value!);
      return next;
    });
  }, []);

  // Fetch the current entry when nothing is stored for it.
  const needsFetch = !isInternalAddress(entry.address) && !pages.has(entry.key);
  const { key, address, revisionId } = entry;
  useEffect(() => {
    if (!needsFetch) return;
    const id = ++requestSeq.current;
    latestRequest.current.set(key, id);
    fetchSite(address, revisionId)
      .then((r): Payload => r)
      .catch((): Payload => ({ found: 'error', address }))
      .then((payload) => {
        if (latestRequest.current.get(key) !== id) return; // superseded by a reload of this entry
        latestRequest.current.delete(key);
        store(key, payload);
        // First successful load pins the revision: this entry is now that version.
        if (payload.found === true && !revisionId) {
          dispatch({ type: 'pinRevision', key, revisionId: payload.revisionId });
        }
      });
    // revisionId is read, not watched: pinning after a load must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFetch, key, address, store, reloads]);

  const leave = () => dispatch({ type: 'saveScroll', y: Math.round(window.scrollY) });

  /** Reload: let go of the pin and the stored page, fetch the latest. */
  const reloadEntry = (k: string) => {
    pendingVia.current = 'reload';
    latestRequest.current.delete(k);
    dispatch({ type: 'unpin', key: k });
    store(k, null);
    setReloads((n) => n + 1);
  };

  const go = (target: string, via: Via) => {
    if (target === entry.address) return reloadEntry(entry.key); // same address = reload
    leave();
    pendingVia.current = via;
    dispatch({ type: 'navigate', address: target, key: newKey() });
  };
  const back = () => {
    if (!canBack(session)) return;
    leave();
    pendingVia.current = 'back';
    dispatch({ type: 'back' });
  };
  const forward = () => {
    if (!canForward(session)) return;
    leave();
    pendingVia.current = 'forward';
    dispatch({ type: 'forward' });
  };
  const reload = () => reloadEntry(entry.key);

  // A new entry starts at the top (restoring the saved scroll is step 14).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [entry.key]);

  return {
    session,
    entry,
    view: viewOf(entry, pages.get(entry.key)),
    canBack: canBack(session),
    canForward: canForward(session),
    go,
    back,
    forward,
    reload,
    pendingVia,
  };
}
