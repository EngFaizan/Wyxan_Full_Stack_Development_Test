'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { isInternalAddress, type NotFoundDto, type SiteDto, type Via } from '@sw/shared';
import { fetchSite, recordVisit } from './api';
import { usePersonId } from './personStore';
import { canBack, canForward, current, reduce, type Entry } from './session';
import { loadSession, mirrorAddress, saveSession } from './storage';
import { useScrollRestore } from './useScrollRestore';

/** What one entry loaded: kept per entry key, so going back is instant and exact. */
export type Payload = SiteDto | NotFoundDto | { found: 'error'; address: string };

export type View =
  | { status: 'internal'; address: string } // about:* pages render React, not the frame
  | { status: 'loading'; address: string }
  | { status: 'shown'; site: SiteDto }
  | { status: 'not-found'; address: string }
  | { status: 'error'; address: string };

const newKey = () => crypto.randomUUID();

/** An arrival waiting to be logged as a visit once its page has loaded. */
type Arrival = { key: string; via: Via; from: string | null };

/** Where an arrival came from: the page being left (a blank tab is nowhere). */
const fromOf = (e: Entry | undefined) => (e && e.address !== 'about:blank' ? e.address : null);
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
 *
 * Visits: every arrival (typed, link, back, forward, history, search, reload)
 * is remembered with how it happened, and logged for the person browsing
 * once its page has settled (shown or not found), with the revision shown.
 * Internal about: pages are the browser's own and are not visits. Switching
 * person keeps this tab's back/forward; history and logging follow the person.
 *
 * Restore on return ("a page gone back to is the page that was left"):
 * - same version: the entry pins its revision; the cache, or ?rev=, serves it
 * - same scroll: saved when leaving (and when the tab is hidden or reloaded),
 *   restored once the page is tall enough (useScrollRestore)
 * - same internal state: about: pages keep their state per entry (pageState)
 * - survives reload: the session is in sessionStorage; pinned revisions refetch
 */
export function useBrowser() {
  // Browser renders client-only (see app/page.tsx), so storage is readable here.
  const [start] = useState(() => loadSession(newKey));
  const [session, dispatch] = useReducer(reduce, start.session);
  const personId = usePersonId();
  const entry = current(session)!;
  const [pages, setPages] = useState<ReadonlyMap<string, Payload>>(() => new Map());
  const latestRequest = useRef(new Map<string, number>()); // entry key -> request id
  const requestSeq = useRef(0);
  const [reloads, setReloads] = useState(0); // forces a refetch even if one is already in flight
  // Internal pages' own state (e.g. History's loaded list), per entry, so Back shows them as left.
  const [pageState] = useState(() => new Map<string, unknown>());
  // The tab's first page is an arrival too: a reload if the session was restored, else typed/opened.
  const arrival = useRef<Arrival | null>({
    key: current(start.session)!.key,
    via: start.restored ? 'reload' : 'typed',
    from: null,
  });

  // Persist the session and mirror the address on every change.
  useEffect(() => {
    saveSession(session);
  }, [session]);
  useEffect(() => {
    mirrorAddress(entry.address);
  }, [entry.address]);

  // A new entry starts at the top; one gone back to returns to where it was left.
  const restoring = useScrollRestore(entry.key, entry.scrollY);
  /** Where the current page is being left: its saved spot if we have not finished getting back there. */
  const leftAt = (savedY: number) => (restoring.current ? savedY : Math.round(window.scrollY));

  // Leaving the tab (reload, close, switching app on mobile) is leaving the page too: save its scroll.
  const sessionRef = useRef(session);
  const leftAtRef = useRef(leftAt);
  useEffect(() => {
    sessionRef.current = session;
    leftAtRef.current = leftAt;
  });
  useEffect(() => {
    const onHide = () => {
      const s = sessionRef.current;
      saveSession(reduce(s, { type: 'saveScroll', y: leftAtRef.current(current(s)!.scrollY) }));
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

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

  const leave = () => dispatch({ type: 'saveScroll', y: leftAt(entry.scrollY) });

  /** Reload: let go of the pin and the stored page, fetch the latest. */
  const reloadEntry = (k: string) => {
    arrival.current = { key: k, via: 'reload', from: null };
    pageState.delete(k);
    latestRequest.current.delete(k);
    dispatch({ type: 'unpin', key: k });
    store(k, null);
    setReloads((n) => n + 1);
  };

  const go = (target: string, via: Via) => {
    if (target === entry.address) return reloadEntry(entry.key); // same address = reload
    leave();
    const nextKey = newKey();
    arrival.current = { key: nextKey, via, from: fromOf(entry) };
    dispatch({ type: 'navigate', address: target, key: nextKey });
  };
  const back = () => {
    if (!canBack(session)) return;
    leave();
    arrival.current = { key: session.entries[session.index - 1].key, via: 'back', from: fromOf(entry) };
    dispatch({ type: 'back' });
  };
  const forward = () => {
    if (!canForward(session)) return;
    leave();
    arrival.current = { key: session.entries[session.index + 1].key, via: 'forward', from: fromOf(entry) };
    dispatch({ type: 'forward' });
  };
  const reload = () => reloadEntry(entry.key);


  // Log the arrival once the current entry has settled, for whoever is browsing now.
  const view = viewOf(entry, pages.get(entry.key));
  const settled = view.status === 'shown' || view.status === 'not-found';
  const shownRevision = view.status === 'shown' ? view.site.revisionId : null;
  useEffect(() => {
    const a = arrival.current;
    if (!a || a.key !== key || !personId) return;
    if (isInternalAddress(address)) {
      arrival.current = null; // the browser's own pages are not visits
      return;
    }
    if (!settled) return; // still loading, or failed: wait (a retry will settle it)
    arrival.current = null;
    recordVisit({ personId, address, via: a.via, fromAddress: a.from, revisionId: shownRevision });
  }, [key, address, personId, settled, shownRevision]);

  return {
    personId,
    pageState,
    /** Changes when the current entry is reloaded, so internal pages start over. */
    renderKey: `${entry.key}:${reloads}`,
    session,
    entry,
    view,
    canBack: canBack(session),
    canForward: canForward(session),
    go,
    back,
    forward,
    reload,
  };
}
