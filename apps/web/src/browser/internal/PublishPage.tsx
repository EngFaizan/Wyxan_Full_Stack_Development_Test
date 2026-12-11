'use client';

import { useEffect, useRef, useState } from 'react';
import { MAX_HTML_LENGTH, normalizeAddress, PUBLISHER_KINDS, type PersonDto, type SiteDto } from '@sw/shared';
import { fetchPeople, fetchRawSource, fetchSite, publishSite } from '../api';
import { PageFrame } from '../PageFrame';

/** The form as left, kept per entry so Back returns to the same draft. */
export type SavedPublish = { address: string; authorId: string; html: string };

type Props = {
  initialAddress: string; // from about:publish?address=…
  personId: string | null; // who is browsing: the default author
  onPublished: (address: string) => void;
  saved?: SavedPublish;
  onSave?: (s: SavedPublish) => void;
};

type Owner = { address: string; site: SiteDto | null }; // what lives at a checked address now
type Submit = { status: 'idle' } | { status: 'sending' } | { status: 'error'; code: number; message: string };

const STARTER = `<title>My page</title>
<h1>Hello, small web</h1>
<p>Write anything here. Link to other pages like <a href="tidepool.zz">the tide pool</a>.</p>`;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** about:publish: address, author, HTML, and a live preview in the same sandboxed frame pages use. */
export function PublishPage({ initialAddress, personId, onPublished, saved, onSave }: Props) {
  const [draft, setDraft] = useState<SavedPublish>(
    saved ?? { address: initialAddress, authorId: '', html: '' },
  );
  const [people, setPeople] = useState<PersonDto[] | null>(null);
  const [owner, setOwner] = useState<Owner | null>(null);
  const [submit, setSubmit] = useState<Submit>({ status: 'idle' });
  const [loadingSource, setLoadingSource] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchPeople(ctrl.signal).then(setPeople).catch(() => {});
    return () => ctrl.abort();
  }, []);

  // Keep the draft for this entry.
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  useEffect(() => {
    save.current?.(draft);
  }, [draft]);

  const publishers = (people ?? []).filter((p) => PUBLISHER_KINDS.includes(p.kind));
  // The author: chosen here, else whoever is browsing if they may publish, else the first author.
  const authorId =
    draft.authorId ||
    (publishers.some((p) => p.id === personId) ? personId! : (publishers[0]?.id ?? ''));
  const author = people?.find((p) => p.id === authorId);
  const browsingAs = people?.find((p) => p.id === personId);

  // Validate the address with the same normaliser the server uses, then look at what is there now.
  const address = normalizeAddress(draft.address);
  const checkAddress = useDebounced(address, 350);
  useEffect(() => {
    if (!checkAddress) return;
    const ctrl = new AbortController();
    fetchSite(checkAddress, undefined, ctrl.signal)
      .then((r) => setOwner({ address: checkAddress, site: r.found ? r : null }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [checkAddress]);
  const here = owner && owner.address === address ? owner : null;
  const ownedByOther = !!here?.site?.author && here.site.author.id !== authorId;
  const ownedByAuthor = !!here?.site?.author && here.site.author.id === authorId;

  const preview = useDebounced(draft.html, 300);
  const tooLong = draft.html.length > MAX_HTML_LENGTH;
  const canSend = !!address && !!authorId && draft.html.trim() !== '' && !tooLong && !ownedByOther && submit.status !== 'sending';

  const startFromCurrent = async () => {
    if (!here?.site) return;
    setLoadingSource(true);
    try {
      const src = await fetchRawSource(here.site.address, here.site.revisionId);
      setDraft((d) => ({ ...d, html: src.rawHtml }));
    } catch {
      setSubmit({ status: 'error', code: 0, message: 'Could not load the current version.' });
    } finally {
      setLoadingSource(false);
    }
  };

  const send = async () => {
    if (!canSend || !address) return;
    setSubmit({ status: 'sending' });
    const outcome = await publishSite({ address, authorId, html: draft.html });
    if (outcome.ok) {
      setSubmit({ status: 'idle' });
      onPublished(outcome.result.address);
    } else {
      setSubmit({ status: 'error', code: outcome.status, message: outcome.message });
    }
  };

  return (
    <section className="mx-auto max-w-5xl p-8">
      <h1 className="text-2xl font-semibold text-zinc-800">Publish</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Put a page at a .zz address. Publishing again at your own address adds a new version; earlier visitors keep the
        one they saw.
      </p>

      <form
        className="mt-6 grid gap-6 lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-zinc-700">Address</span>
            <input
              name="address"
              value={draft.address}
              onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
              placeholder="mypage.zz"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={draft.address !== '' && !address}
              aria-describedby="address-help"
              className="mt-1 h-9 w-full rounded-md border border-zinc-300 px-3 font-mono text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 aria-[invalid=true]:border-red-400"
            />
            <span id="address-help" className="mt-1 block text-xs" data-testid="address-help">
              {draft.address === '' ? (
                <span className="text-zinc-500">Letters, digits and hyphens, ending in .zz</span>
              ) : !address ? (
                <span className="text-red-700">That is not a .zz address.</span>
              ) : ownedByOther ? (
                <span className="text-red-700">
                  {address} belongs to {here!.site!.author!.name}. Only they can publish there.
                </span>
              ) : ownedByAuthor ? (
                <span className="text-zinc-600">
                  {address} is {author?.name}’s: publishing adds a new version.{' '}
                  <button type="button" className="text-sky-700 underline" onClick={startFromCurrent} disabled={loadingSource}>
                    {loadingSource ? 'Loading…' : 'Start from the current version'}
                  </button>
                </span>
              ) : here && !here.site ? (
                <span className="text-emerald-700">{address} is free.</span>
              ) : (
                <span className="text-zinc-500">{address}</span>
              )}
            </span>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-zinc-700">Author</span>
            <select
              name="author"
              value={authorId}
              onChange={(e) => setDraft((d) => ({ ...d, authorId: e.target.value }))}
              disabled={!people}
              className="mt-1 h-9 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm"
            >
              {!people && <option value="">Loading…</option>}
              {(people ?? []).map((p) => (
                <option key={p.id} value={p.id} disabled={!PUBLISHER_KINDS.includes(p.kind)}>
                  {p.name}
                  {PUBLISHER_KINDS.includes(p.kind) ? '' : ' (reader, cannot publish)'}
                </option>
              ))}
            </select>
            {browsingAs && !PUBLISHER_KINDS.includes(browsingAs.kind) && (
              <span className="mt-1 block text-xs text-zinc-500">
                You are browsing as {browsingAs.name}, a reader, so pick an author to publish as.
              </span>
            )}
          </label>

          <label className="block">
            <span className="flex justify-between text-sm font-medium text-zinc-700">
              HTML
              <span className={`font-normal ${tooLong ? 'text-red-700' : 'text-zinc-400'}`}>
                {draft.html.length.toLocaleString()} / {MAX_HTML_LENGTH.toLocaleString()}
              </span>
            </span>
            <textarea
              name="html"
              value={draft.html}
              onChange={(e) => setDraft((d) => ({ ...d, html: e.target.value }))}
              placeholder={STARTER}
              spellCheck={false}
              rows={16}
              className="mt-1 w-full rounded-md border border-zinc-300 p-3 font-mono text-xs leading-relaxed outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </label>
          {draft.html === '' && (
            <button
              type="button"
              className="text-sm text-sky-700 underline"
              onClick={() => setDraft((d) => ({ ...d, html: STARTER }))}
            >
              Use a starter page
            </button>
          )}

          {submit.status === 'error' && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {submit.code === 409 ? <strong>Not yours: </strong> : submit.code === 403 ? <strong>Not an author: </strong> : null}
              {submit.message}
            </p>
          )}

          <button
            type="submit"
            disabled={!canSend}
            className="h-10 rounded-md bg-sky-700 px-5 text-sm font-medium text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-zinc-300"
          >
            {submit.status === 'sending' ? 'Publishing…' : ownedByAuthor ? 'Publish new version' : 'Publish'}
          </button>
        </div>

        <div>
          <p className="text-sm font-medium text-zinc-700">Preview</p>
          <p className="text-xs text-zinc-500">
            Shown in the same sandbox as real pages. Scripts, forms and outside images never run; the server also
            removes them when you publish.
          </p>
          <div className="mt-2 overflow-hidden rounded-md border border-zinc-200">
            {preview.trim() ? (
              <PageFrame html={preview} title="Preview" onNavigate={() => {}} />
            ) : (
              <p className="p-6 text-sm text-zinc-400">Your page will appear here as you type.</p>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}
