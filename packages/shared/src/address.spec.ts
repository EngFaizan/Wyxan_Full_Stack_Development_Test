import { describe, expect, it } from 'vitest';
import { interpret, isValidAddress, normalizeAddress, searchAddress } from './address.js';

describe('normalizeAddress', () => {
  it('trims, lowercases and drops a trailing slash', () => {
    expect(normalizeAddress(' TidePool.zz/ ')).toBe('tidepool.zz');
  });

  it('strips a small://, http:// or https:// scheme', () => {
    expect(normalizeAddress('small://a.b.zz')).toBe('a.b.zz');
    expect(normalizeAddress('SMALL://tidepool.zz')).toBe('tidepool.zz');
    expect(normalizeAddress('https://tidepool.zz/')).toBe('tidepool.zz');
  });

  it('accepts multi-label addresses and inner hyphens', () => {
    expect(normalizeAddress('notes.tide-pool.zz')).toBe('notes.tide-pool.zz');
    expect(normalizeAddress('404.zz')).toBe('404.zz');
  });

  it.each([
    'javascript:alert(1)',
    'tide pool.zz',
    'tidepool.com',
    'tidepool',
    '.zz',
    'zz',
    '-tide.zz',
    'tide-.zz',
    'tide..pool.zz',
    'tidepool.zz/page',
    'ftp://tidepool.zz',
    'tidé.zz',
    '',
    '   ',
  ])('rejects %j', (input) => {
    expect(normalizeAddress(input)).toBeNull();
    expect(isValidAddress(input)).toBe(false);
  });

  it('limits labels to 63 characters and the address to 253', () => {
    expect(normalizeAddress(`${'a'.repeat(63)}.zz`)).not.toBeNull();
    expect(normalizeAddress(`${'a'.repeat(64)}.zz`)).toBeNull();
    const long = `${Array(63).fill('abc').join('.')}.zz`; // 254 characters
    expect(long.length).toBe(254);
    expect(normalizeAddress(long)).toBeNull();
  });

  it('is idempotent', () => {
    const once = normalizeAddress(' Small://Notes.TidePool.ZZ// ')!;
    expect(normalizeAddress(once)).toBe(once);
  });
});

describe('interpret', () => {
  it('goes to an address when the input is one', () => {
    expect(interpret(' TidePool.zz/ ')).toEqual({ kind: 'address', address: 'tidepool.zz' });
  });

  it('searches for anything that is not an address', () => {
    expect(interpret('tides')).toEqual({ kind: 'search', q: 'tides' });
    expect(interpret('  low tide pools ')).toEqual({ kind: 'search', q: 'low tide pools' });
    expect(interpret('tidepool.com')).toEqual({ kind: 'search', q: 'tidepool.com' });
  });

  it('never treats a script URL as an address', () => {
    expect(interpret('javascript:alert(1)')).toEqual({ kind: 'search', q: 'javascript:alert(1)' });
  });

  it('opens the known internal pages', () => {
    for (const page of ['about:blank', 'about:history', 'about:publish', 'about:search']) {
      expect(interpret(page)).toEqual({ kind: 'address', address: page });
    }
    expect(interpret(' ABOUT:History ')).toEqual({ kind: 'address', address: 'about:history' });
  });

  it('keeps and canonicalises the query of about:search', () => {
    expect(interpret('about:search?q=tide+pools')).toEqual({
      kind: 'address',
      address: 'about:search?q=tide%20pools',
    });
    expect(interpret('about:search?q=Caf%C3%A9')).toEqual({
      kind: 'address',
      address: 'about:search?q=Caf%C3%A9',
    });
    expect(interpret('about:search?q=')).toEqual({ kind: 'address', address: 'about:search' });
    expect(interpret('about:search?q=%E0%A4%A')).toEqual({
      kind: 'address',
      address: searchAddress('%E0%A4%A'),
    });
  });

  it('sends any other about: address to not-found', () => {
    expect(interpret('about:config')).toEqual({ kind: 'not-found', address: 'about:config' });
    expect(interpret('about:')).toEqual({ kind: 'not-found', address: 'about:' });
    expect(interpret('about:history?x=1')).toEqual({ kind: 'not-found', address: 'about:history?x=1' });
  });
});

describe('searchAddress', () => {
  it('encodes the query and drops an empty one', () => {
    expect(searchAddress(' a&b ')).toBe('about:search?q=a%26b');
    expect(searchAddress('  ')).toBe('about:search');
  });

  it('round-trips through interpret', () => {
    const q = 'rock pools & 100% kelp?';
    expect(interpret(searchAddress(q))).toEqual({ kind: 'address', address: searchAddress(q) });
  });
});
