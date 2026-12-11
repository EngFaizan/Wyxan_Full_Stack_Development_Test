import { interpret, searchAddress } from '@sw/shared';
import { initialSession, reduce, type Entry, type Session } from './session';

/*
 * The tab's session lives in sessionStorage: per tab, survives reload, gone
 * when the tab closes, exactly like a real browser's back/forward list.
 * Storage can be unavailable or hold anything, so every read is validated and
 * every failure falls back to a fresh session.
 */

const KEY = 'sw.session';
const MAX_ENTRIES = 200; // keep storage small; the oldest entries go first

/** The canonical address for whatever was typed or found in the URL. */
export function addressFor(input: string): string {
  const intent = interpret(input);
  return intent.kind === 'search' ? searchAddress(intent.q) : intent.address;
}

function isEntry(e: unknown): e is Entry {
  if (!e || typeof e !== 'object') return false;
  const x = e as Record<string, unknown>;
  return (
    typeof x.key === 'string' &&
    x.key.length > 0 &&
    typeof x.address === 'string' &&
    addressFor(x.address) === x.address && // only canonical addresses come back
    typeof x.scrollY === 'number' &&
    Number.isFinite(x.scrollY) &&
    x.scrollY >= 0 &&
    (x.revisionId === undefined || (typeof x.revisionId === 'string' && /^[a-f0-9]{24}$/.test(x.revisionId)))
  );
}

/** A stored session if it is well-formed, otherwise null. */
export function parseSession(json: string | null): Session | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as Partial<Session>;
    if (!Array.isArray(s.entries) || s.entries.length === 0 || !s.entries.every(isEntry)) return null;
    if (!Number.isInteger(s.index) || s.index! < 0 || s.index! >= s.entries.length) return null;
    if (new Set(s.entries.map((e) => e.key)).size !== s.entries.length) return null;
    return { entries: s.entries, index: s.index! };
  } catch {
    return null;
  }
}

/** Trims a long session from the oldest end, keeping the current entry. */
export function trimSession(s: Session): Session {
  const drop = Math.max(0, Math.min(s.entries.length - MAX_ENTRIES, s.index));
  return drop === 0 ? s : { entries: s.entries.slice(drop), index: s.index - drop };
}

/**
 * Where the tab starts.
 * - stored session whose current page is the one in the URL: restore it (reload)
 * - stored session, different ?at=: keep the history and navigate to ?at=
 * - no session, ?at=: a fresh tab opened on that address (a shared link)
 * - neither: a blank tab
 */
export function startSession(stored: Session | null, at: string | null, newKey: () => string): Session {
  const target = at ? addressFor(at) : null;
  if (stored) {
    const cur = stored.entries[stored.index];
    if (!target || cur.address === target) return stored;
    return reduce(stored, { type: 'navigate', address: target, key: newKey() });
  }
  return target ? initialSession(newKey(), target) : initialSession(newKey());
}

/** The tab's session, and whether it was restored as it was (a reload) rather than started or extended. */
export function loadSession(newKey: () => string): { session: Session; restored: boolean } {
  let stored: Session | null = null;
  try {
    stored = parseSession(window.sessionStorage.getItem(KEY));
  } catch {
    // storage disabled: start fresh
  }
  const at = new URLSearchParams(window.location.search).get('at');
  const session = startSession(stored, at, newKey);
  return { session, restored: session === stored };
}

export function saveSession(s: Session): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(trimSession(s)));
  } catch {
    // full or disabled: the session still works, it just won't survive a reload
  }
}

/** Mirrors the current address into the URL so reload and copy-paste reopen it. */
export function mirrorAddress(address: string): void {
  const url = address === 'about:blank' ? '/' : `/?${new URLSearchParams({ at: address })}`;
  if (window.location.pathname + window.location.search !== url) {
    window.history.replaceState(window.history.state, '', url);
  }
}
