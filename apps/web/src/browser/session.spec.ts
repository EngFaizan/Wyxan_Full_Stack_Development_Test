import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canBack, canForward, current, initialSession, reduce, type Action, type Session } from './session';

let n = 0;
const nav = (address: string): Action => ({ type: 'navigate', address, key: `k${++n}` });
const run = (s: Session, ...actions: Action[]) => actions.reduce(reduce, s);
const addresses = (s: Session) => s.entries.map((e) => e.address);
const at = (s: Session) => current(s)!.address;
const BACK: Action = { type: 'back' };
const FORWARD: Action = { type: 'forward' };

/** A, B, C, D on top of a blank tab, sitting at D. */
function abcd(): Session {
  return run(initialSession('start'), nav('a.zz'), nav('b.zz'), nav('c.zz'), nav('d.zz'));
}

describe('session reducer', () => {
  it('starts on one blank entry with nowhere to go', () => {
    const s = initialSession('start');
    expect(addresses(s)).toEqual(['about:blank']);
    expect(canBack(s)).toBe(false);
    expect(canForward(s)).toBe(false);
  });

  it('navigate A, B, C, D; back 3 times gives A; forward 2 gives C', () => {
    let s = abcd();
    expect(at(s)).toBe('d.zz');
    s = run(s, BACK, BACK, BACK);
    expect(at(s)).toBe('a.zz');
    s = run(s, FORWARD, FORWARD);
    expect(at(s)).toBe('c.zz');
  });

  it('back and forward never change the entries', () => {
    const s = abcd();
    const moved = run(s, BACK, BACK, FORWARD, BACK, FORWARD, FORWARD);
    expect(moved.entries).toBe(s.entries);
  });

  it('at C, navigate E: entries are A, B, C, E and forward is disabled (forward lost)', () => {
    let s = run(abcd(), BACK); // at C, D is forward
    expect(canForward(s)).toBe(true);
    s = reduce(s, nav('e.zz'));
    expect(addresses(s)).toEqual(['about:blank', 'a.zz', 'b.zz', 'c.zz', 'e.zz']);
    expect(at(s)).toBe('e.zz');
    expect(canForward(s)).toBe(false);
    expect(run(s, FORWARD)).toBe(s);
  });

  it('back at index 0 and forward at the end do nothing (same object)', () => {
    const start = run(abcd(), BACK, BACK, BACK, BACK);
    expect(start.index).toBe(0);
    expect(canBack(start)).toBe(false);
    expect(reduce(start, BACK)).toBe(start);

    const end = abcd();
    expect(canForward(end)).toBe(false);
    expect(reduce(end, FORWARD)).toBe(end);
  });

  it('go clamps to the ends and ignores nonsense deltas', () => {
    const s = abcd();
    expect(at(reduce(s, { type: 'go', delta: -99 }))).toBe('about:blank');
    expect(reduce(s, { type: 'go', delta: 99 })).toBe(s);
    expect(at(reduce(s, { type: 'go', delta: -2 }))).toBe('b.zz');
    expect(reduce(s, { type: 'go', delta: Number.NaN })).toBe(s);
    expect(reduce(s, { type: 'go', delta: 0 })).toBe(s);
  });

  it('navigating to the current address does not add an entry (it is a reload)', () => {
    const s = abcd();
    expect(reduce(s, nav('d.zz'))).toBe(s);
  });

  it('navigating to the current address keeps forward entries', () => {
    const s = run(abcd(), BACK); // at C
    expect(reduce(s, nav('c.zz'))).toBe(s);
    expect(canForward(s)).toBe(true);
  });

  it('the same address can appear twice when it is not the current one', () => {
    const s = run(abcd(), nav('a.zz'));
    expect(addresses(s)).toEqual(['about:blank', 'a.zz', 'b.zz', 'c.zz', 'd.zz', 'a.zz']);
    expect(s.entries[1].key).not.toBe(s.entries[5].key);
  });

  it('a new entry starts at the top of the page with no pinned revision', () => {
    const e = current(abcd())!;
    expect(e.scrollY).toBe(0);
    expect(e.revisionId).toBeUndefined();
  });

  it('saveScroll only touches the current entry', () => {
    const s = run(abcd(), BACK); // at C
    const saved = reduce(s, { type: 'saveScroll', y: 420 });
    saved.entries.forEach((e, i) => {
      expect(e.scrollY).toBe(i === saved.index ? 420 : 0);
      if (i !== saved.index) expect(e).toBe(s.entries[i]);
    });
  });

  it('scroll is remembered per entry across back and forward', () => {
    let s = abcd();
    s = reduce(s, { type: 'saveScroll', y: 900 }); // leaving D at 900
    s = reduce(s, BACK);
    s = reduce(s, { type: 'saveScroll', y: 150 }); // leaving C at 150
    s = reduce(s, FORWARD);
    expect(current(s)!.scrollY).toBe(900);
    expect(current(reduce(s, BACK))!.scrollY).toBe(150);
  });

  it('pinRevision pins by key, even for an entry that is not current', () => {
    const s = abcd();
    const b = s.entries[2];
    const pinned = reduce(s, { type: 'pinRevision', key: b.key, revisionId: 'r1' });
    expect(pinned.entries[2].revisionId).toBe('r1');
    expect(pinned.index).toBe(s.index);
  });

  it('pinRevision never overwrites an existing pin', () => {
    const s = abcd();
    const key = current(s)!.key;
    const once = reduce(s, { type: 'pinRevision', key, revisionId: 'r1' });
    const twice = reduce(once, { type: 'pinRevision', key, revisionId: 'r2' });
    expect(current(twice)!.revisionId).toBe('r1');
    expect(twice).toBe(once);
  });

  it('pinRevision for an unknown key (a stale response) does nothing', () => {
    const s = abcd();
    expect(reduce(s, { type: 'pinRevision', key: 'gone', revisionId: 'r1' })).toBe(s);
  });

  it('a pin survives going back and forward, and is lost with the entry when forward is dropped', () => {
    let s = abcd();
    const dKey = current(s)!.key;
    s = reduce(s, { type: 'pinRevision', key: dKey, revisionId: 'r-d' });
    s = run(s, BACK, FORWARD);
    expect(current(s)!.revisionId).toBe('r-d');
    s = run(s, BACK, nav('e.zz'));
    expect(s.entries.some((e) => e.key === dKey)).toBe(false);
  });

  it('unpin (reload) clears only that entry, after which a new pin is taken', () => {
    let s = abcd();
    const [c, d] = [s.entries[3].key, s.entries[4].key];
    s = run(s, { type: 'pinRevision', key: c, revisionId: 'c1' }, { type: 'pinRevision', key: d, revisionId: 'd1' });
    s = reduce(s, { type: 'unpin', key: d });
    expect(s.entries[4].revisionId).toBeUndefined();
    expect('revisionId' in s.entries[4]).toBe(false);
    expect(s.entries[3].revisionId).toBe('c1');
    s = reduce(s, { type: 'pinRevision', key: d, revisionId: 'd2' });
    expect(s.entries[4].revisionId).toBe('d2');
  });

  it('unpin of an unpinned or unknown entry does nothing', () => {
    const s = abcd();
    expect(reduce(s, { type: 'unpin', key: current(s)!.key })).toBe(s);
    expect(reduce(s, { type: 'unpin', key: 'gone' })).toBe(s);
  });

  it('does not mutate the session it is given', () => {
    const s = abcd();
    const snapshot = structuredClone(s);
    run(s, BACK, nav('x.zz'), { type: 'saveScroll', y: 5 }, { type: 'pinRevision', key: s.entries[1].key, revisionId: 'r' });
    expect(s).toEqual(snapshot);
  });
});

// ---------------------------------------------------------------- properties

const address = fc.constantFrom('a.zz', 'b.zz', 'c.zz', 'about:history', 'about:search?q=tide');
let keySeq = 0;
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 4, arbitrary: address.map((a): Action => ({ type: 'navigate', address: a, key: `p${++keySeq}` })) },
  { weight: 3, arbitrary: fc.constant<Action>({ type: 'back' }) },
  { weight: 2, arbitrary: fc.constant<Action>({ type: 'forward' }) },
  { weight: 1, arbitrary: fc.integer({ min: -6, max: 6 }).map((delta): Action => ({ type: 'go', delta })) },
  { weight: 1, arbitrary: fc.nat(5000).map((y): Action => ({ type: 'saveScroll', y })) },
  {
    weight: 1,
    arbitrary: fc.tuple(fc.nat(20), fc.string({ minLength: 1, maxLength: 4 })).map(
      ([i, r]): Action => ({ type: 'pinRevision', key: `#${i}`, revisionId: r }), // '#i' = entry i, resolved below
    ),
  },
);
const actions = fc.array(action, { maxLength: 40 });

/** Point '#i' pins at a real entry (i modulo length), so pins actually land. */
function resolve(s: Session, a: Action): Action {
  if (a.type !== 'pinRevision' || !a.key.startsWith('#')) return a;
  return { ...a, key: s.entries[Number(a.key.slice(1)) % s.entries.length].key };
}
const navigations = fc.array(
  address.map((a): Action => ({ type: 'navigate', address: a, key: `n${++keySeq}` })),
  { minLength: 1, maxLength: 30 },
);

describe('session reducer properties', () => {
  it('for any navigations, back n then forward n returns the same entry key', () => {
    fc.assert(
      fc.property(navigations, fc.nat(40), (navs, raw) => {
        const s = run(initialSession('start'), ...navs);
        const steps = raw % (s.index + 1); // back at most to the first entry
        const there = run(s, ...Array<Action>(steps).fill(BACK), ...Array<Action>(steps).fill(FORWARD));
        expect(current(there)!.key).toBe(current(s)!.key);
        expect(there.entries).toBe(s.entries);
      }),
    );
  });

  it('after any actions: index in range, keys unique, never two equal neighbours from one navigate', () => {
    fc.assert(
      fc.property(actions, (as) => {
        let s = initialSession('start');
        for (const raw of as) {
          const a = resolve(s, raw);
          const next = reduce(s, a);
          expect(next.entries.length).toBeGreaterThan(0);
          expect(next.index).toBeGreaterThanOrEqual(0);
          expect(next.index).toBeLessThan(next.entries.length);
          expect(new Set(next.entries.map((e) => e.key)).size).toBe(next.entries.length);
          expect(canBack(next)).toBe(next.index > 0);
          expect(canForward(next)).toBe(next.index < next.entries.length - 1);
          if (a.type === 'navigate' && next !== s) {
            // forward dropped, new entry on top, previous entries untouched
            expect(next.index).toBe(next.entries.length - 1);
            expect(next.entries.slice(0, -1)).toEqual(s.entries.slice(0, s.index + 1));
            expect(current(next)!.address).toBe(a.address);
            expect(current(next)!.address).not.toBe(current(s)!.address);
          }
          if (a.type === 'back' || a.type === 'forward' || a.type === 'go') {
            expect(next.entries).toBe(s.entries); // moving never edits history
          }
          s = next;
        }
      }),
    );
  });

  it('a pinned revision never changes once set', () => {
    fc.assert(
      fc.property(actions, (as) => {
        let s = initialSession('start');
        const pins = new Map<string, string>();
        for (const a of as) {
          s = reduce(s, resolve(s, a));
          for (const e of s.entries) {
            if (!e.revisionId) continue;
            if (!pins.has(e.key)) pins.set(e.key, e.revisionId);
            expect(e.revisionId).toBe(pins.get(e.key));
          }
        }
      }),
    );
  });
});
