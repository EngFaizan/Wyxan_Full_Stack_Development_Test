'use client';

import { useEffect, useState } from 'react';
import type { PersonDto } from '@sw/shared';
import { fetchPeople } from './api';
import { setPersonId, usePersonId } from './personStore';

type PeopleState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; people: PersonDto[] };

/** Who is browsing. Loads GET /people; the choice is remembered in localStorage. */
export function PersonPicker() {
  const personId = usePersonId();
  const [state, setState] = useState<PeopleState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchPeople(ctrl.signal)
      .then((people) => setState({ status: 'ready', people }))
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error' });
      });
    return () => ctrl.abort();
  }, [attempt]);

  // Nobody chosen yet, or the remembered person no longer exists: pick the first.
  const people = state.status === 'ready' ? state.people : [];
  const known = people.some((p) => p.id === personId);
  const fallback = !known && people.length > 0 ? people[0].id : null;
  useEffect(() => {
    if (fallback) setPersonId(fallback);
  }, [fallback]);

  if (state.status === 'error') {
    return (
      <button
        type="button"
        onClick={() => {
          setState({ status: 'loading' });
          setAttempt((n) => n + 1);
        }}
        className="h-8 rounded-md border border-red-300 bg-red-50 px-2 text-sm text-red-700"
        title="Could not load people. Is the API running on port 4000?"
      >
        People unavailable · retry
      </button>
    );
  }

  return (
    <label className="flex items-center gap-1.5 text-sm">
      <span className="sr-only">Browsing as</span>
      <span aria-hidden className="text-zinc-500">
        As
      </span>
      <select
        aria-label="Browsing as"
        value={known ? personId! : ''}
        disabled={state.status === 'loading'}
        onChange={(e) => setPersonId(e.target.value)}
        className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm disabled:text-zinc-400"
      >
        {state.status === 'loading' && <option value="">Loading…</option>}
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.kind})
          </option>
        ))}
      </select>
    </label>
  );
}
