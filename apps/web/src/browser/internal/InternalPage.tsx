'use client';

import { internalParam, interpret } from '@sw/shared';
import { NotFound } from './NotFound';

type Props = { address: string; onGo: (address: string) => void };

const START_POINTS = ['tidepool.zz', 'nightmarket.zz', 'starcharts.zz', 'trapdoor.zz'];

/** The browser's own pages, all under about:. They live in back/forward like any site. */
export function InternalPage({ address, onGo }: Props) {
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
      return <Placeholder title="History" note="Your visits, newest first, arrive in step 13." />;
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
