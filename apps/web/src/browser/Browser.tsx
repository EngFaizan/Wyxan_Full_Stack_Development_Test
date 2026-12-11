'use client';

import { Chrome } from './Chrome';
import { InternalPage } from './internal/InternalPage';
import { NotFound } from './internal/NotFound';
import { PageFrame } from './PageFrame';
import { useBrowser } from './useBrowser';

/** The browser: chrome row on top, the current entry below. */
export function Browser() {
  const b = useBrowser();
  const { entry, view } = b;
  const typed = (address: string) => b.go(address, 'typed');

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Chrome
        address={entry.address}
        loading={view.status === 'loading'}
        canBack={b.canBack}
        canForward={b.canForward}
        onBack={b.back}
        onForward={b.forward}
        onReload={b.reload}
        onGo={typed}
      />
      <main className="flex-1 bg-white" aria-busy={view.status === 'loading'}>
        {view.status === 'internal' && (
          <InternalPage
            key={b.renderKey}
            address={view.address}
            personId={b.personId}
            onGo={typed}
            onOpenFromHistory={(address) => b.go(address, 'history')}
            saved={b.pageState.get(entry.key)}
            onSave={(state) => b.pageState.set(entry.key, state)}
          />
        )}
        {view.status === 'shown' && !view.site.isCurrent && (
          <p role="note" className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            <span>This is the version you left. The author has published a newer one since.</span>
            <button type="button" onClick={b.reload} className="underline">
              Show the latest
            </button>
          </p>
        )}
        {view.status === 'shown' && (
          <PageFrame
            key={entry.key}
            html={view.site.safeHtml}
            title={view.site.title}
            onNavigate={(address) => b.go(address, 'link')}
            onKey={(d) => (d === 'back' ? b.back() : b.forward())}
          />
        )}
        {view.status === 'not-found' && <NotFound address={view.address} onGo={typed} />}
        {view.status === 'error' && (
          <section className="mx-auto max-w-xl p-10">
            <h1 className="text-2xl font-semibold text-zinc-800">Could not reach the small web</h1>
            <p className="mt-3 text-zinc-600">
              Loading <code className="font-mono">{view.address}</code> failed. Is the API running?
            </p>
            <button
              type="button"
              onClick={b.reload}
              className="mt-6 h-9 rounded-md border border-zinc-300 bg-white px-4 text-sm hover:bg-zinc-50"
            >
              Try again
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
