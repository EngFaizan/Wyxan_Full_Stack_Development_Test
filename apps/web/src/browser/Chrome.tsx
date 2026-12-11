'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { interpret, searchAddress } from '@sw/shared';
import { PersonPicker } from './PersonPicker';

export type ChromeProps = {
  address: string; // the current entry's address
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onGo: (address: string) => void; // already interpreted: a site, an about: page, or a search
};

/** The browser's top row: person, back/forward/reload, address bar, History, Publish. */
export function Chrome(props: ChromeProps) {
  const { canBack, canForward, onBack, onForward } = props;

  // Alt+Left / Alt+Right. preventDefault stops the real tab from navigating too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (canBack) onBack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (canForward) onForward();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canBack, canForward, onBack, onForward]);

  return (
    // Sticky, like any browser's toolbar: it never scrolls away with the page.
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-100 px-3 py-2">
      <PersonPicker />
      <div className="flex items-center gap-1">
        <NavButton label="Back (Alt+Left)" disabled={!canBack} onClick={onBack}>
          ←
        </NavButton>
        <NavButton label="Forward (Alt+Right)" disabled={!canForward} onClick={onForward}>
          →
        </NavButton>
        <NavButton label="Reload" onClick={props.onReload}>
          ↻
        </NavButton>
      </div>
      {/* key: a new entry resets whatever was half-typed */}
      <AddressBar key={props.address} address={props.address} loading={props.loading} onGo={props.onGo} />
      <div className="flex items-center gap-1">
        <TextButton onClick={() => props.onGo('about:history')}>History</TextButton>
        <TextButton onClick={() => props.onGo('about:publish')}>Publish</TextButton>
      </div>
    </header>
  );
}

function AddressBar({ address, loading, onGo }: Pick<ChromeProps, 'address' | 'loading' | 'onGo'>) {
  const [draft, setDraft] = useState(address === 'about:blank' ? '' : address);

  const submit = () => {
    if (draft.trim() === '') return;
    const intent = interpret(draft);
    onGo(intent.kind === 'search' ? searchAddress(intent.q) : intent.address);
  };

  return (
    <form
      role="search"
      className="flex min-w-[16rem] flex-1 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="relative flex-1">
        <input
          aria-label="Address"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          placeholder="Type an address like tidepool.zz, or words to search"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          className="h-8 w-full rounded-full border border-zinc-300 bg-white pl-3 pr-8 font-mono text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
        />
        {loading && (
          <span
            role="status"
            aria-label="Loading"
            className="absolute right-2.5 top-2 h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-sky-600"
          />
        )}
      </div>
      <TextButton type="submit">Go</TextButton>
    </form>
  );
}

function NavButton(props: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="h-8 w-8 rounded-md text-lg leading-none hover:bg-zinc-200 disabled:cursor-default disabled:text-zinc-300 disabled:hover:bg-transparent"
    >
      {props.children}
    </button>
  );
}

function TextButton(props: { type?: 'button' | 'submit'; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      type={props.type ?? 'button'}
      onClick={props.onClick}
      className="h-8 rounded-md border border-zinc-300 bg-white px-3 text-sm hover:bg-zinc-50"
    >
      {props.children}
    </button>
  );
}
