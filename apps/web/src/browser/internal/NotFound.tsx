'use client';

import { isInternalAddress, publishAddress, searchAddress } from '@sw/shared';

type Props = { address: string; onGo: (address: string) => void };

/** "No such address", with the two useful ways out. */
export function NotFound({ address, onGo }: Props) {
  const internal = isInternalAddress(address);
  const words = address.replace(/\.zz$/, '').replace(/[.-]+/g, ' ');

  return (
    <section className="mx-auto max-w-xl p-10">
      <h1 className="text-2xl font-semibold text-zinc-800">No such address</h1>
      <p className="mt-3 text-zinc-600">
        Nothing is published at <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-800">{address}</code>
        {internal ? ', and it is not one of the browser’s own pages.' : ' yet.'}
      </p>
      <div className="mt-6 flex gap-2">
        <button
          type="button"
          onClick={() => onGo(searchAddress(words))}
          className="h-9 rounded-md border border-zinc-300 bg-white px-4 text-sm hover:bg-zinc-50"
        >
          Search for it
        </button>
        {!internal && (
          <button
            type="button"
            onClick={() => onGo(publishAddress(address))}
            className="h-9 rounded-md bg-sky-700 px-4 text-sm text-white hover:bg-sky-800"
          >
            Publish here
          </button>
        )}
      </div>
    </section>
  );
}
