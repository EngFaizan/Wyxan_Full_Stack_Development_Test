'use client';

import { internalParam, interpret, type Via } from '@sw/shared';
import { HistoryPage, type SavedHistory } from './HistoryPage';
import { SearchPage, type SavedSearch } from './SearchPage';
import { NotFound } from './NotFound';

type Props = {
  address: string;
  personId: string | null;
  onGo: (address: string) => void; // as if typed
  /** Opening a site from one of these pages; via says which (history, search). */
  onOpen: (address: string, via: Via) => void;
  /** This entry's own saved state, if it has any. */
  saved: unknown;
  onSave: (state: unknown) => void;
};

const START_POINTS = ['tidepool.zz', 'nightmarket.zz', 'starcharts.zz', 'trapdoor.zz'];

/** The browser's own pages, all under about:. They live in back/forward like any site. */
export function InternalPage({ address, personId, onGo, onOpen, saved, onSave }: Props) {
  if (interpret(address).kind === 'not-found') return <NotFound address={address} onGo={onGo} />;
  const page = address.split('?')[0];

  switch (page) {
    case 'about:blank':
      return (
        <section className="mx-auto max-w-xl p-10 text-zinc-700">
          <h1 className="text-2xl font-semibold text-zinc-800">The Small Web</h1>
          <p className="mt-3">Type an address ending in .zz, or a few words to search. Some places to start:</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {START_POINTS.map((a) => (
              <li key={a}>
                <button
                  type="button"
                  onClick={() => onGo(a)}
                  className="h-8 rounded-full border border-zinc-300 bg-white px-3 font-mono text-sm hover:bg-zinc-50"
                >
                  {a}
                </button>
              </li>
            ))}
          </ul>
        </section>
      );
    case 'about:history':
      return (
        <HistoryPage
          personId={personId}
          onOpen={(a) => onOpen(a, 'history')}
          saved={saved as SavedHistory | undefined}
          onSave={onSave}
        />
      );
    case 'about:search':
      return (
        <SearchPage
          q={internalParam(address, 'q')}
          onOpen={(a) => onOpen(a, 'search')}
          onPublish={() => onGo('about:publish')}
          saved={saved as SavedSearch | undefined}
          onSave={onSave}
        />
      );
    case 'about:publish':
      return (
        <Placeholder
          title="Publish"
          note={`The publish form${internalParam(address, 'address') ? ` for ${internalParam(address, 'address')}` : ''} arrives in step 16.`}
        />
      );
    default:
      return <NotFound address={address} onGo={onGo} />;
  }
}

function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <section className="mx-auto max-w-xl p-10">
      <h1 className="text-2xl font-semibold text-zinc-800">{title}</h1>
      <p className="mt-3 text-zinc-500">{note}</p>
    </section>
  );
}
