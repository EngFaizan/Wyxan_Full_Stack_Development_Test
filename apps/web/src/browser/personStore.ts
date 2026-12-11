import { useSyncExternalStore } from 'react';

/**
 * The chosen viewer, kept in localStorage: a per-viewer convenience, not
 * authentication. useSyncExternalStore keeps the server render (no storage)
 * and the first client render in agreement, and follows other tabs.
 */
const KEY = 'sw.personId';
const listeners = new Set<() => void>();
let memory: string | null = null; // fallback when storage is unavailable

function read(): string | null {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory; // storage disabled (private mode, policy)
  }
}

export function setPersonId(id: string): void {
  memory = id;
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // ignore: the choice still applies until the page is closed
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function usePersonId(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
