import type { PersonKind, Via } from '@sw/shared';
import { Types } from 'mongoose';

/**
 * Everything the seed writes is fixed here: ids, names, addresses, times.
 * Nothing is random and nothing depends on when the seed runs, so every run
 * produces the same web, and the walk in the recording can be walked again.
 */

/** A fixed ObjectId from a small number: id(1) -> 000000000000000000000001. */
export const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'));

/** The seeded hour of browsing starts here; every visit falls in [BASE, BASE + 60 min). */
export const BASE = new Date('2026-11-02T09:00:00.000Z');
const DAY = 24 * 60 * 60_000;
const MINUTE = 60_000;

// ---- People: ids 0x01.. -------------------------------------------------------

export interface SeedPerson {
  _id: Types.ObjectId;
  name: string;
  kind: PersonKind;
}

export const PEOPLE = [
  { _id: id(0x01), name: 'Ada', kind: 'author' },
  { _id: id(0x02), name: 'Ben', kind: 'author' },
  { _id: id(0x03), name: 'Cleo', kind: 'both' },
  { _id: id(0x04), name: 'Dev', kind: 'reader' }, // has been nearly everywhere
  { _id: id(0x05), name: 'Eli', kind: 'both' },
] as const satisfies readonly SeedPerson[];

type PersonName = (typeof PEOPLE)[number]['name'];
const person = (name: PersonName) => PEOPLE.find((p) => p.name === name)!._id;

// ---- Sites: ids 0x100.., revisions 0x200.. ----------------------------------

export interface SeedSite {
  _id: Types.ObjectId;
  address: string;
  authorId: Types.ObjectId;
  /** Oldest first; the last one is current. Each is a file in seed-data/. */
  revisions: { _id: Types.ObjectId; file: string; createdAt: Date }[];
}

/** One site: published `daysBefore` BASE, optionally revised later (breadoven.zz). */
function site(n: number, address: string, author: PersonName, daysBefore: number, olderVersion?: { daysBefore: number }): SeedSite {
  const revisions = [];
  if (olderVersion) {
    revisions.push({ _id: id(0x200 + n * 2), file: `${address}.v1.html`, createdAt: new Date(BASE.getTime() - olderVersion.daysBefore * DAY) });
  }
  revisions.push({ _id: id(0x200 + n * 2 + 1), file: `${address}.html`, createdAt: new Date(BASE.getTime() - daysBefore * DAY) });
  return { _id: id(0x100 + n), address, authorId: person(author), revisions };
}

export const SITES: SeedSite[] = [
  site(1, 'tidepool.zz', 'Ada', 30),
  site(2, 'saltmarsh.zz', 'Ada', 28),
  site(3, 'gardenwall.zz', 'Ada', 25),
  site(4, 'harbourlights.zz', 'Ben', 27),
  site(5, 'lanternmakers.zz', 'Ben', 26),
  site(6, 'nightmarket.zz', 'Ben', 20),
  site(7, 'breadoven.zz', 'Ben', 3, { daysBefore: 24 }), // two revisions
  site(8, 'ferryman.zz', 'Cleo', 22),
  site(9, 'islandpost.zz', 'Cleo', 21),
  site(10, 'starcharts.zz', 'Cleo', 18),
  site(11, 'rainjournal.zz', 'Cleo', 15),
  site(12, 'trapdoor.zz', 'Eli', 10), // hostile: every payload from the sanitiser tests
];

/** Linked to from seeded pages, but nobody ever published them. */
export const DEAD_ADDRESSES = ['oldmill.zz', 'lighthouse.zz'];

// ---- Visits: ids 0x1000.. ----------------------------------------------------

/** One step of a trail: where the person arrived and how. fromAddress is the step before. */
export type Step = readonly [address: string, via: Via, from?: string];

export interface Trail {
  person: PersonName;
  /** Minutes after BASE of the first step. */
  start: number;
  /** Minutes between steps. */
  gap: number;
  steps: Step[];
}

/**
 * About an hour of browsing across everyone: Dev's long wander covers nearly
 * every site, Cleo's trail runs 9 links deep, people return to pages they
 * have seen, and several trails end at addresses that never existed.
 * `from` overrides fromAddress for arrivals from internal pages (search results, history).
 */
export const TRAILS: Trail[] = [
  {
    person: 'Dev', start: 0, gap: 3,
    steps: [
      ['tidepool.zz', 'typed'], ['harbourlights.zz', 'link'], ['lanternmakers.zz', 'link'], ['nightmarket.zz', 'link'],
      ['breadoven.zz', 'link'], ['gardenwall.zz', 'link'], ['saltmarsh.zz', 'link'], ['rainjournal.zz', 'link'],
      ['starcharts.zz', 'link'], ['islandpost.zz', 'link'], ['lighthouse.zz', 'link'], ['islandpost.zz', 'back'],
      ['ferryman.zz', 'link'], ['harbourlights.zz', 'link'],
    ],
  },
  {
    person: 'Dev', start: 42, gap: 4,
    steps: [
      ['oldmill.zz', 'typed'], ['lanternmakers.zz', 'search', 'about:search?q=lantern'], ['nightmarket.zz', 'link'],
      ['tidepool.zz', 'history', 'about:history'], ['saltmarsh.zz', 'link'],
    ],
  },
  {
    person: 'Ada', start: 5, gap: 5,
    steps: [
      ['tidepool.zz', 'typed'], ['saltmarsh.zz', 'link'], ['gardenwall.zz', 'link'], ['breadoven.zz', 'link'],
      ['gardenwall.zz', 'back'], ['breadoven.zz', 'forward'], ['nightmarket.zz', 'link'],
    ],
  },
  { person: 'Ada', start: 44, gap: 6, steps: [['tidepool.zz', 'typed'], ['tidepool.zz', 'reload'], ['harbourlights.zz', 'link']] },
  {
    person: 'Ben', start: 10, gap: 4,
    steps: [
      ['lanternmakers.zz', 'typed'], ['nightmarket.zz', 'link'], ['trapdoor.zz', 'link'], ['nightmarket.zz', 'back'],
      ['breadoven.zz', 'link'], ['oldmill.zz', 'link'],
    ],
  },
  { person: 'Ben', start: 48, gap: 5, steps: [['harbourlights.zz', 'typed'], ['ferryman.zz', 'link']] },
  {
    person: 'Cleo', start: 2, gap: 6,
    steps: [
      ['starcharts.zz', 'typed'], ['islandpost.zz', 'link'], ['rainjournal.zz', 'link'], ['saltmarsh.zz', 'link'],
      ['tidepool.zz', 'link'], ['harbourlights.zz', 'link'], ['ferryman.zz', 'link'], ['islandpost.zz', 'link'],
      ['lighthouse.zz', 'link'],
    ],
  },
  {
    person: 'Eli', start: 20, gap: 7,
    steps: [
      ['tidepool.zz', 'search', 'about:search?q=tide'], ['harbourlights.zz', 'link'], ['tidepool.zz', 'back'],
      ['saltmarsh.zz', 'link'], ['trapdoor.zz', 'typed'],
    ],
  },
];

export interface SeedVisit {
  _id: Types.ObjectId;
  personId: Types.ObjectId;
  address: string;
  via: Via;
  fromAddress: string | null;
  at: Date;
}

/** The trails as visits, in a fixed order with fixed ids. found/siteId/revisionId are filled in by the seed. */
export function trailVisits(): SeedVisit[] {
  let n = 0;
  return TRAILS.flatMap((t) =>
    t.steps.map(([address, via, from], i) => ({
      _id: id(0x1000 + n++),
      personId: person(t.person),
      address,
      via,
      fromAddress: from ?? (i > 0 ? t.steps[i - 1][0] : null),
      at: new Date(BASE.getTime() + (t.start + i * t.gap) * MINUTE),
    })),
  );
}
