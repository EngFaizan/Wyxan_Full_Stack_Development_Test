/**
 * Session history for one tab: a pure reducer. No React, no fetch, no storage,
 * so every back/forward rule can be tested on its own.
 *
 * The rules, as real browsers do it:
 * - navigate drops everything after the current entry (forward is lost) and
 *   pushes the new entry; navigating to the current address adds nothing.
 * - back/forward move the index and never change the entries.
 * - each entry pins the revision it first showed, so going back shows the
 *   page that was left, even if the author has published since.
 * - reload is the one way to let go of a pin: it unpins the entry, the page is
 *   fetched fresh, and the entry pins whatever that shows.
 */

export type Entry = {
  key: string; // unique per entry, e.g. crypto.randomUUID()
  address: string; // 'tidepool.zz' | 'about:search?q=tide' | 'about:history' | 'about:publish'
  revisionId?: string; // pinned on first load
  scrollY: number;
};

export type Session = { entries: Entry[]; index: number };

export type Action =
  | { type: 'navigate'; address: string; key: string }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'go'; delta: number }
  | { type: 'saveScroll'; y: number }
  | { type: 'pinRevision'; key: string; revisionId: string }
  | { type: 'unpin'; key: string };

export function initialSession(key: string, address = 'about:blank'): Session {
  return { entries: [{ key, address, scrollY: 0 }], index: 0 };
}

export function reduce(s: Session, a: Action): Session {
  switch (a.type) {
    case 'navigate': {
      const cur = s.entries[s.index];
      if (cur && cur.address === a.address) return s; // same address = reload, not a new entry
      const kept = s.entries.slice(0, s.index + 1); // FORWARD IS LOST HERE
      return {
        entries: [...kept, { key: a.key, address: a.address, scrollY: 0 }],
        index: kept.length,
      };
    }
    case 'back':
      return reduce(s, { type: 'go', delta: -1 });
    case 'forward':
      return reduce(s, { type: 'go', delta: +1 });
    case 'go': {
      if (s.entries.length === 0 || !Number.isFinite(a.delta)) return s;
      const i = Math.min(Math.max(s.index + Math.trunc(a.delta), 0), s.entries.length - 1);
      return i === s.index ? s : { ...s, index: i };
    }
    case 'saveScroll': {
      const cur = s.entries[s.index];
      if (!cur || cur.scrollY === a.y) return s;
      return { ...s, entries: s.entries.map((e, i) => (i === s.index ? { ...e, scrollY: a.y } : e)) };
    }
    case 'pinRevision': {
      // Never overwrite: the first revision shown is the one we come back to.
      if (!s.entries.some((e) => e.key === a.key && !e.revisionId)) return s;
      return {
        ...s,
        entries: s.entries.map((e) => (e.key === a.key && !e.revisionId ? { ...e, revisionId: a.revisionId } : e)),
      };
    }
    case 'unpin': {
      if (!s.entries.some((e) => e.key === a.key && e.revisionId)) return s;
      return {
        ...s,
        entries: s.entries.map((e) => {
          if (e.key !== a.key) return e;
          const unpinned = { ...e };
          delete unpinned.revisionId;
          return unpinned;
        }),
      };
    }
  }
}

export const current = (s: Session): Entry | undefined => s.entries[s.index];
export const canBack = (s: Session) => s.index > 0;
export const canForward = (s: Session) => s.index < s.entries.length - 1;
