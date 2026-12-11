'use client';

import { internalParam, interpret } from '@sw/shared';
import { HistoryPage, type SavedHistory } from './HistoryPage';
import { NotFound } from './NotFound';

type Props = {
  address: string;
  personId: string | null;
  onGo: (address: string) => void; // as if typed
  onOpenFromHistory: (address: string) => void;
  /** This entry's own saved state, if it has any. */
  saved: unknown;
  onSave: (state: unknown) => void;
};

const START_POINTS = ['tidepool.zz', 'nightmarket.zz', 'starcharts.zz', 'trapdoor.zz'];

/** The browser's own pages, all under about:. They live in back/forward like any site. */
export function InternalPage({ address, personId, onGo, onOpenFromHistory, saved, onSave }: Props) {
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
          onOpen={onOpenFromHistory}
          saved={saved as SavedHistory | undefined}
          onSave={onSave}
        />
      );
    case 'about:search':
      return (
        <Placeholder
          title="Search"
          note={`Results for “${internalParam(address, 'q')}” arrive in step 15.`}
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
