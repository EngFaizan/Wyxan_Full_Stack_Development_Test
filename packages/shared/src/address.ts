/**
 * What an address is, decided once and used by the API, the seed, links inside
 * pages and the address bar, so every part of the system agrees.
 *
 * A site address is one or more dot-separated labels ending in `.zz`
 * (tidepool.zz, notes.tidepool.zz). Labels are lowercase letters, digits and
 * inner hyphens, at most 63 characters; the whole address at most 253.
 */
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ADDRESS_RE = new RegExp(`^(?:${LABEL}\\.)*${LABEL}\\.zz$`);
const MAX_ADDRESS_LENGTH = 253;

/** Returns the canonical form of a site address, or null if it is not one. */
export function normalizeAddress(input: string): string | null {
  let a = input.trim().toLowerCase();
  a = a.replace(/^(?:small|https?):\/\//, ''); // tolerate a scheme
  a = a.replace(/\/+$/, ''); // tolerate a trailing slash
  if (a.length > MAX_ADDRESS_LENGTH || !ADDRESS_RE.test(a)) return null;
  return a;
}

export const isValidAddress = (s: string): boolean => normalizeAddress(s) !== null;

/**
 * Internal pages live in the same back/forward stack as sites, under about:.
 * Only these exist; any other about: address leads nowhere.
 */
export const INTERNAL_PAGES = ['about:blank', 'about:history', 'about:publish', 'about:search'] as const;
export type InternalPage = (typeof INTERNAL_PAGES)[number];

export const isInternalAddress = (s: string): boolean => s.trim().toLowerCase().startsWith('about:');

/** The address of the search results page for a query. */
export function searchAddress(q: string): string {
  const t = q.trim();
  return t ? `about:search?q=${encodeURIComponent(t)}` : 'about:search';
}

/** The address of the publish page, prefilled with a site address when it is a valid one. */
export function publishAddress(address?: string): string {
  const a = address ? normalizeAddress(address) : null;
  return a ? `about:publish?address=${a}` : 'about:publish';
}

/** Reads one parameter of a query string ("q=a+b" -> "a b"); '' when absent. */
function readQuery(query: string, name: string): string {
  for (const pair of query.split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key !== name) continue;
    const spaced = value.replace(/\+/g, ' ');
    try {
      return decodeURIComponent(spaced).trim();
    } catch {
      return spaced.trim(); // malformed %-escape: take it as typed
    }
  }
  return '';
}

/** What the address bar does with what was typed into it. */
export type Intent =
  | { kind: 'address'; address: string } // a site, or a known internal page
  | { kind: 'search'; q: string } // not an address: search for it
  | { kind: 'not-found'; address: string }; // an about: page that does not exist

/**
 * The value of one parameter of an internal address:
 * internalParam('about:search?q=tide%20pools', 'q') === 'tide pools'.
 */
export function internalParam(address: string, name: string): string {
  const i = address.indexOf('?');
  return i < 0 ? '' : readQuery(address.slice(i + 1), name);
}

export function interpret(input: string): Intent {
  const raw = input.trim();

  if (isInternalAddress(raw)) {
    const [page, ...rest] = raw.split('?');
    const name = page.toLowerCase();
    const query = rest.join('?');
    if (name === 'about:search') {
      return { kind: 'address', address: searchAddress(readQuery(query, 'q')) };
    }
    if (name === 'about:publish') {
      return { kind: 'address', address: publishAddress(readQuery(query, 'address')) };
    }
    if ((INTERNAL_PAGES as readonly string[]).includes(name) && query === '') {
      return { kind: 'address', address: name };
    }
    return { kind: 'not-found', address: raw };
  }

  const a = normalizeAddress(raw);
  return a ? { kind: 'address', address: a } : { kind: 'search', q: raw };
}
