import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Model } from 'mongoose';
import type { Person } from '../people/person.schema.js';
import { sanitizePage } from '../sanitize/html-sanitizer.js';
import type { Revision } from '../sites/revision.schema.js';
import type { Site } from '../sites/site.schema.js';
import type { Visit } from '../visits/visit.schema.js';
import { PEOPLE, SITES, trailVisits } from './seed.data.js';

export interface SeedModels {
  people: Model<Person>;
  sites: Model<Site>;
  revisions: Model<Revision>;
  visits: Model<Visit>;
}

export interface SeedSummary {
  people: number;
  sites: number;
  revisions: number;
  visits: number;
  notFoundVisits: number;
}

export const SEED_DATA_DIR = join(import.meta.dirname, 'seed-data');

/**
 * Writes the seeded web. Idempotent: everything is upserted by fixed _id, and
 * seeded visits are replaced wholesale, so running it twice changes nothing.
 * It owns the seeded addresses: a site someone else published at one of them,
 * or a later revision of a seeded site, is removed so every run ends in the
 * same state. Sites at other addresses and real (unseeded) visits are kept.
 *
 * Sites and revisions are written with the driver, not Mongoose, so their
 * fixed createdAt/updatedAt are stored as given (Mongoose would stamp "now").
 */
export async function seed(m: SeedModels, dataDir = SEED_DATA_DIR): Promise<SeedSummary> {
  // Wait for Mongoose's own index build (started when the app booted) rather than
  // starting a second one: on a fresh database the two would race.
  await Promise.all([m.people.init(), m.sites.init(), m.revisions.init(), m.visits.init()]);

  // 1. People
  await m.people.bulkWrite(
    PEOPLE.map((p) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { name: p.name, kind: p.kind } }, upsert: true } })),
  );

  // 2. Sites and their revisions
  const siteIds = SITES.map((s) => s._id);
  const revisionIds = SITES.flatMap((s) => s.revisions.map((r) => r._id));
  const strangers = await m.sites.collection
    .find({ address: { $in: SITES.map((s) => s.address) }, _id: { $nin: siteIds } }, { projection: { _id: 1 } })
    .toArray();
  if (strangers.length) {
    const ids = strangers.map((s) => s._id);
    await m.revisions.collection.deleteMany({ siteId: { $in: ids } });
    await m.sites.collection.deleteMany({ _id: { $in: ids } });
  }
  await m.revisions.collection.deleteMany({ siteId: { $in: siteIds }, _id: { $nin: revisionIds } });

  const currentRevision = new Map<string, { siteId: (typeof siteIds)[number]; revisionId: (typeof revisionIds)[number] }>();
  for (const s of SITES) {
    let current: { title: string; text: string } | undefined;
    for (const r of s.revisions) {
      const rawHtml = readFileSync(join(dataDir, r.file), 'utf8');
      const page = sanitizePage(rawHtml);
      current = { title: page.title ?? s.address, text: page.text };
      await m.revisions.collection.updateOne(
        { _id: r._id },
        {
          $set: {
            siteId: s._id,
            title: current.title,
            rawHtml,
            safeHtml: page.safeHtml,
            text: page.text,
            links: page.links,
            createdAt: r.createdAt,
          },
        },
        { upsert: true },
      );
    }
    const first = s.revisions[0];
    const last = s.revisions[s.revisions.length - 1];
    await m.sites.collection.updateOne(
      { _id: s._id },
      {
        $set: {
          address: s.address,
          authorId: s.authorId,
          currentRevisionId: last._id,
          title: current!.title,
          text: current!.text,
          createdAt: first.createdAt,
          updatedAt: last.createdAt,
        },
      },
      { upsert: true },
    );
    currentRevision.set(s.address, { siteId: s._id, revisionId: last._id });
  }

  // 3. Visits: replace every seeded visit with the fixed trails
  await m.visits.deleteMany({ seeded: true });
  const visits = trailVisits().map((v) => {
    const hit = currentRevision.get(v.address);
    return { ...v, found: !!hit, siteId: hit?.siteId ?? null, revisionId: hit?.revisionId ?? null, seeded: true };
  });
  await m.visits.insertMany(visits);

  return {
    people: PEOPLE.length,
    sites: SITES.length,
    revisions: revisionIds.length,
    visits: visits.length,
    notFoundVisits: visits.filter((v) => !v.found).length,
  };
}
