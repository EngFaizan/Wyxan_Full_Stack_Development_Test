import { describe, expect, it } from 'vitest';
import { addressFor, parseSession, startSession, trimSession } from './storage';
import { current, initialSession, reduce, type Session } from './session';

let n = 0;
const key = () => `k${++n}`;
const REV = '0123456789abcdef01234567';

function visited(...addresses: string[]): Session {
  return addresses.reduce<Session>((s, address) => reduce(s, { type: 'navigate', address, key: key() }), initialSession('start'));
}

describe('addressFor', () => {
  it('canonicalises what the address bar or URL holds', () => {
    expect(addressFor(' TidePool.zz/ ')).toBe('tidepool.zz');
    expect(addressFor('tide pools')).toBe('about:search?q=tide%20pools');
    expect(addressFor('about:History')).toBe('about:history');
    expect(addressFor('about:nope')).toBe('about:nope');
  });
});

describe('parseSession', () => {
  const good = visited('a.zz', 'b.zz');

  it('round-trips a real session', () => {
    expect(parseSession(JSON.stringify(good))).toEqual(good);
  });

  it('keeps pins and scroll', () => {
    const s = reduce(reduce(good, { type: 'saveScroll', y: 300 }), { type: 'pinRevision', key: current(good)!.key, revisionId: REV });
    expect(parseSession(JSON.stringify(s))).toEqual(s);
  });

  it.each([
    ['nothing', null],
    ['not JSON', '{oops'],
    ['wrong shape', '{"entries":"x","index":0}'],
    ['no entries', '{"entries":[],"index":0}'],
    ['index out of range', JSON.stringify({ ...good, index: 9 })],
    ['index not an integer', JSON.stringify({ ...good, index: 0.5 })],
    ['duplicate keys', JSON.stringify({ entries: [good.entries[0], good.entries[0]], index: 0 })],
    ['non-canonical address', JSON.stringify({ entries: [{ key: 'x', address: 'TidePool.zz', scrollY: 0 }], index: 0 })],
    ['not an address at all', JSON.stringify({ entries: [{ key: 'x', address: 'javascript:alert(1)', scrollY: 0 }], index: 0 })],
    ['negative scroll', JSON.stringify({ entries: [{ key: 'x', address: 'a.zz', scrollY: -1 }], index: 0 })],
    ['bad revision id', JSON.stringify({ entries: [{ key: 'x', address: 'a.zz', scrollY: 0, revisionId: '../x' }], index: 0 })],
  ])('rejects %s', (_, json) => {
    expect(parseSession(json)).toBeNull();
  });
});

describe('startSession', () => {
  it('a blank tab with nothing stored and no ?at=', () => {
    const s = startSession(null, null, key);
    expect(s.entries.map((e) => e.address)).toEqual(['about:blank']);
  });

  it('reload: stored session whose current page matches ?at= is restored as is', () => {
    const stored = reduce(visited('a.zz', 'b.zz', 'c.zz'), { type: 'back' });
    expect(startSession(stored, 'b.zz', key)).toBe(stored);
  });

  it('stored session without ?at= is restored as is', () => {
    const stored = visited('a.zz');
    expect(startSession(stored, null, key)).toBe(stored);
  });

  it('stored session and a different ?at=: history kept, new entry pushed', () => {
    const stored = visited('a.zz', 'b.zz');
    const s = startSession(stored, 'c.zz', key);
    expect(s.entries.map((e) => e.address)).toEqual(['about:blank', 'a.zz', 'b.zz', 'c.zz']);
    expect(current(s)!.address).toBe('c.zz');
  });

  it('a shared link in a fresh tab opens on that address', () => {
    const s = startSession(null, 'Harbourlights.ZZ', key);
    expect(s.entries.map((e) => e.address)).toEqual(['harbourlights.zz']);
  });

  it('?at= is interpreted like the address bar', () => {
    expect(current(startSession(null, 'tide', key))!.address).toBe('about:search?q=tide');
    expect(current(startSession(null, 'about:search?q=tide%20pools', key))!.address).toBe('about:search?q=tide%20pools');
  });
});

describe('trimSession', () => {
  it('leaves short sessions alone', () => {
    const s = visited('a.zz', 'b.zz');
    expect(trimSession(s)).toBe(s);
  });

  it('drops the oldest entries past 200, keeping the current one and what is ahead of it', () => {
    const addresses = Array.from({ length: 250 }, (_, i) => `p${i}.zz`);
    let s = visited(...addresses); // 251 entries, at the end
    s = reduce(s, { type: 'go', delta: -10 });
    const cur = current(s)!;
    const t = trimSession(s);
    expect(t.entries.length).toBe(200);
    expect(current(t)).toBe(cur);
    expect(t.entries.at(-1)).toBe(s.entries.at(-1));
  });
});
