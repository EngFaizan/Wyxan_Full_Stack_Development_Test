import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from '../src/app.module.js';
import { Person } from '../src/people/person.schema.js';
import { BASE, DEAD_ADDRESSES, PEOPLE, SITES, TRAILS } from '../src/seed/seed.data.js';
import { seed, type SeedModels } from '../src/seed/seed.js';
import { Revision } from '../src/sites/revision.schema.js';
import { Site } from '../src/sites/site.schema.js';
import { Visit } from '../src/visits/visit.schema.js';
import { indexesReady, TEST_DB_PREFIX, testDatabaseUrl } from './test-db.js';

let app: INestApplicationContext;
let db: Connection;
let models: SeedModels;

beforeAll(async () => {
  process.env.MONGO_URL = await testDatabaseUrl();
  app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  db = app.get<Connection>(getConnectionToken());
  if (!db.name.startsWith(TEST_DB_PREFIX)) throw new Error(`refusing to test against database "${db.name}"`);
  await indexesReady(db);
  models = {
    people: app.get(getModelToken(Person.name)),
    sites: app.get(getModelToken(Site.name)),
    revisions: app.get(getModelToken(Revision.name)),
    visits: app.get(getModelToken(Visit.name)),
  };
}, 60_000);

afterAll(async () => {
  if (db?.name.startsWith(TEST_DB_PREFIX)) await db.dropDatabase();
  await app?.close();
});

/** Everything in the database, ids included, minus nothing: two snapshots must be identical. */
async function snapshot() {
  const all = (c: string) => db.collection(c).find().sort({ _id: 1 }).toArray();
  return { people: await all('people'), sites: await all('sites'), revisions: await all('revisions'), visits: await all('visits') };
}

describe('pnpm seed', () => {
  let first: Awaited<ReturnType<typeof snapshot>>;

  it('writes the web', async () => {
    const summary = await seed(models);
    first = await snapshot();
    expect(summary).toEqual({
      people: 5,
      sites: 12,
      revisions: 13,
      visits: first.visits.length,
      notFoundVisits: first.visits.filter((v) => !v.found).length,
    });
    expect(first.people).toHaveLength(5);
    expect(first.sites).toHaveLength(12);
    expect(first.revisions).toHaveLength(13);
  });

  it('running it again gives the same counts, ids and documents', async () => {
    await seed(models);
    expect(await snapshot()).toEqual(first);
  });

  it('gives the same result after someone publishes over a seeded address or revises a seeded site', async () => {
    const strangerSite = await models.sites.create({ address: 'ferryman.zz.tmp.zz', authorId: PEOPLE[0]._id });
    await db.collection('sites').deleteOne({ address: 'starcharts.zz' }); // someone else then takes the address
    await db.collection('sites').insertOne({ address: 'starcharts.zz', authorId: PEOPLE[1]._id, currentRevisionId: null });
    const tide = SITES.find((s) => s.address === 'tidepool.zz')!;
    await db.collection('revisions').insertOne({ siteId: tide._id, title: 'later edit', rawHtml: 'x', safeHtml: 'x', createdAt: new Date() });
    await db.collection('visits').insertOne({ personId: PEOPLE[3]._id, address: 'tidepool.zz', found: true, via: 'typed', at: new Date(), seeded: false });

    await seed(models);
    const after = await snapshot();
    // Seeded content is back exactly as it was; the real visit and the unrelated site are kept.
    expect(after.revisions).toEqual(first.revisions);
    expect(after.people).toEqual(first.people);
    expect(after.sites.filter((s) => s.address !== strangerSite.address)).toEqual(first.sites);
    expect(after.visits.filter((v) => v.seeded)).toEqual(first.visits);
    expect(after.visits.filter((v) => !v.seeded)).toHaveLength(1);
    await db.collection('sites').deleteOne({ _id: strangerSite._id });
    await db.collection('visits').deleteMany({ seeded: false });
  });

  it('puts every visit inside one hour of BASE', () => {
    const end = BASE.getTime() + 60 * 60_000;
    for (const v of first.visits) {
      expect(v.at.getTime()).toBeGreaterThanOrEqual(BASE.getTime());
      expect(v.at.getTime()).toBeLessThan(end);
    }
    const span = Math.max(...first.visits.map((v) => v.at.getTime())) - BASE.getTime();
    expect(span).toBeGreaterThan(50 * 60_000); // and it really is about an hour
  });
});

describe('the seeded web has what the brief asks for', () => {
  const site = (address: string) => first().sites.find((s) => s.address === address)!;
  const revisionOf = (address: string) => first().revisions.find((r) => r._id.equals(site(address).currentRevisionId))!;
  let snap: Awaited<ReturnType<typeof snapshot>>;
  const first = () => snap;
  beforeAll(async () => {
    snap = await snapshot();
  });

  it('has about 10 sites of real prose', () => {
    expect(snap.sites.length).toBeGreaterThanOrEqual(10);
    for (const s of snap.sites.filter((x) => x.address !== 'trapdoor.zz')) {
      expect(s.text.split(' ').length, s.address).toBeGreaterThan(80);
      expect(s.title, s.address).not.toBe(s.address); // every page has a real title
    }
  });

  it('links enough to wander at least 4 steps without turning back, including to addresses that never existed', () => {
    const links = new Map(snap.sites.map((s) => [s.address, revisionOf(s.address).links as string[]]));
    // Longest path that never revisits a page.
    const longest = (from: string, seen: Set<string>): number =>
      Math.max(0, ...(links.get(from) ?? []).filter((a) => links.has(a) && !seen.has(a)).map((a) => 1 + longest(a, new Set([...seen, a]))));
    expect(longest('tidepool.zz', new Set(['tidepool.zz']))).toBeGreaterThanOrEqual(4);

    const linked = new Set([...links.values()].flat());
    for (const dead of DEAD_ADDRESSES) {
      expect(linked.has(dead), dead).toBe(true);
      expect(links.has(dead), dead).toBe(false);
    }
  });

  it('has a handful of people and a couple of authors with more than one site', () => {
    expect(snap.people.length).toBeGreaterThanOrEqual(4);
    const sitesBy = new Map<string, number>();
    for (const s of snap.sites) sitesBy.set(String(s.authorId), (sitesBy.get(String(s.authorId)) ?? 0) + 1);
    expect([...sitesBy.values()].filter((n) => n > 1).length).toBeGreaterThanOrEqual(2);
  });

  it('has one site with two revisions, the newer one current', () => {
    const bread = site('breadoven.zz');
    const revs = snap.revisions.filter((r) => r.siteId.equals(bread._id)).sort((a, b) => a.createdAt - b.createdAt);
    expect(revs).toHaveLength(2);
    expect(bread.currentRevisionId.equals(revs[1]._id)).toBe(true);
    expect(revs[0].text).not.toBe(revs[1].text);
  });

  it('shares words across pages so search has to rank, not just match titles', () => {
    for (const word of ['tide', 'lantern', 'bread']) {
      const pages = snap.sites.filter((s) => s.text.toLowerCase().includes(word));
      expect(pages.length, word).toBeGreaterThanOrEqual(4);
    }
  });

  it('stores trapdoor.zz raw for the demo, and only sanitised HTML to serve', () => {
    const rev = revisionOf('trapdoor.zz');
    expect(rev.rawHtml).toContain('<script>');
    // Markup only: the page's own prose talks about "a javascript: link", which is fine as text.
    expect(rev.safeHtml).not.toMatch(/<\s*(script|iframe|form|input|button|base|meta|svg|img)\b/i);
    expect(rev.safeHtml).not.toMatch(/<[^>]*\son\w+\s*=/i); // no event handler attributes
    expect(rev.safeHtml).not.toMatch(/href=(?!"#")/); // no link can navigate by itself
    expect(rev.safeHtml).toContain('<span class="dead-link">A javascript: link</span>');
  });

  it('has an hour of history: repeat visits, long trails, someone nearly everywhere, and not-found visits', () => {
    const byPerson = new Map<string, typeof snap.visits>();
    for (const v of snap.visits) byPerson.set(String(v.personId), [...(byPerson.get(String(v.personId)) ?? []), v]);
    expect(byPerson.size).toBe(snap.people.length); // everyone has history

    const dev = byPerson.get(String(PEOPLE.find((p) => p.name === 'Dev')!._id))!;
    const devSites = new Set(dev.filter((v) => v.found).map((v) => v.address));
    expect(devSites.size).toBeGreaterThanOrEqual(snap.sites.length - 1); // nearly everywhere

    const addresses = snap.visits.map((v) => `${v.personId}:${v.address}`);
    expect(new Set(addresses).size).toBeLessThan(addresses.length); // repeat visits
    expect(Math.max(...TRAILS.map((t) => t.steps.length))).toBeGreaterThanOrEqual(8); // a long trail
    expect(snap.visits.filter((v) => !v.found).length).toBeGreaterThanOrEqual(3);
    expect(new Set(snap.visits.map((v) => v.via))).toEqual(new Set(['typed', 'link', 'back', 'forward', 'history', 'search', 'reload']));
  });

  it('only follows links that are really on the page, and records found/revision correctly', () => {
    for (const v of snap.visits) {
      if (v.found) {
        expect(v.revisionId.equals(site(v.address).currentRevisionId), v.address).toBe(true);
      } else {
        expect(v.siteId).toBeNull();
        expect(DEAD_ADDRESSES).toContain(v.address);
      }
      if (v.via === 'link') expect(revisionOf(v.fromAddress).links, `${v.fromAddress} -> ${v.address}`).toContain(v.address);
    }
  });
});
