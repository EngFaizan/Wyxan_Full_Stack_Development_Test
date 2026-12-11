'use client';

import { useCallback, useState } from 'react';
import { Chrome } from './Chrome';

/**
 * The browser: chrome row on top, the current page below.
 *
 * Step 9 holds only the current address. The session reducer (step 10) and
 * the useBrowser hook (step 12) replace this state with a real back/forward
 * stack, loading states and the sandboxed page frame.
 */
export function Browser() {
  const [address, setAddress] = useState('about:blank');
  const noop = useCallback(() => {}, []);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Chrome
        address={address}
        loading={false}
        canBack={false}
        canForward={false}
        onBack={noop}
        onForward={noop}
        onReload={noop}
        onGo={setAddress}
      />
      <main className="flex-1 bg-white p-8">
        {address === 'about:blank' ? (
          <p className="text-zinc-500">Type an address above, or try tidepool.zz.</p>
        ) : (
          <p className="text-zinc-500">
            Would open <code className="font-mono text-zinc-800">{address}</code>
          </p>
        )}
      </main>
    </div>
  );
}
