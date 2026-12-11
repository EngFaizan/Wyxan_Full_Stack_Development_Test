import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { HistoryItemDto, HistoryPageDto, PublishResultDto, VisitResultDto } from '@sw/shared';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { indexesReady, TEST_DB_PREFIX, testDatabaseUrl } from './test-db.js';

let app: INestApplication;
let db: Connection;

const ADA = '000000000000000000000001'; // author
const DEV = '000000000000000000000004'; // reader who wanders
const EVE = '000000000000000000000005'; // someone else
const NOBODY = '0000000000000000000000ff';

let v1: PublishResultDto; // pond.zz, first revision
let v2: PublishResultDto; // pond.zz, second revision
let other: PublishResultDto; // reeds.zz

const http = () => request(app.getHttpServer());
const visit = (body: object) => http().post('/visits').send(body);
const history = (person: string, query = '') => http().get(`/people/${person}/history${query}`);

beforeAll(async () => {
  process.env.MONGO_URL = await testDatabaseUrl();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app as NestExpressApplication);
  await app.init();

  db = app.get<Connection>(getConnectionToken());
  if (!db.name.startsWith(TEST_DB_PREFIX)) throw new Error(`refusing to test against database "${db.name}"`);
  await indexesReady(db);
  const oid = (hex: string) => new db.base.Types.ObjectId(hex);
  await db.collection('people').insertMany([
    { _id: oid(ADA), name: 'Ada', kind: 'author' },
    { _id: oid(DEV), name: 'Dev', kind: 'reader' },
    { _id: oid(EVE), name: 'Eve', kind: 'reader' },
  ] as never[]);

  const publish = async (address: string, html: string) =>
    (await http().post('/sites').send({ address, authorId: ADA, html }).expect(201)).body as PublishResultDto;
  v1 = await publish('pond.zz', '<title>The Pond, first</title><p>ducks</p>');
  v2 = await publish('pond.zz', '<title>The Pond, second</title><p>more ducks</p>');
  other = await publish('reeds.zz', '<title>Reeds</title><p>reeds</p>');
}, 120_000);

afterAll(async () => {
  if (db?.name.startsWith(TEST_DB_PREFIX)) await db.dropDatabase();
  await app?.close();
});

describe('POST /visits', () => {
  it('records an arrival at a site, with the current revision and the server time', async () => {
    const before = Date.now();
    const res = await visit({ personId: DEV, address: 'Pond.ZZ', via: 'typed' }).expect(201);
    const body = res.body as VisitResultDto;
    expect(body).toMatchObject({ address: 'pond.zz', found: true });
    expect(Date.parse(body.at)).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(body.at)).toBeLessThanOrEqual(Date.now() + 1000);

    const stored = await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(body.id) });
    expect(String(stored?.revisionId)).toBe(v2.revisionId);
    expect(stored).toMatchObject({ found: true, via: 'typed', fromAddress: null, seeded: false });
  });

  it('records the pinned revision the browser actually showed (going back to an older page)', async () => {
    const res = await visit({ personId: DEV, address: 'pond.zz', via: 'back', revisionId: v1.revisionId }).expect(201);
    const stored = await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(res.body.id) });
    expect(String(stored?.revisionId)).toBe(v1.revisionId);
  });

  it('ignores a revision id that belongs to another site', async () => {
    const res = await visit({ personId: DEV, address: 'pond.zz', via: 'link', revisionId: other.revisionId }).expect(201);
    const stored = await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(res.body.id) });
    expect(String(stored?.revisionId)).toBe(v2.revisionId);
  });

  it('records an arrival where nothing is published as not found', async () => {
    const res = await visit({ personId: DEV, address: 'oldmill.zz', via: 'link', fromAddress: 'pond.zz' }).expect(201);
    expect(res.body).toMatchObject({ address: 'oldmill.zz', found: false });
    const stored = await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(res.body.id) });
    expect(stored).toMatchObject({ siteId: null, revisionId: null, found: false, fromAddress: 'pond.zz' });
  });

  it('keeps fromAddress canonical: addresses and browser pages kept, anything else dropped', async () => {
    const from = async (fromAddress: unknown) => {
      const res = await visit({ personId: DEV, address: 'reeds.zz', via: 'search', fromAddress }).expect(201);
      return (await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(res.body.id) }))?.fromAddress;
    };
    expect(await from('Pond.zz/')).toBe('pond.zz');
    expect(await from('about:search?q=reeds')).toBe('about:search?q=reeds');
    expect(await from('just some words')).toBeNull();
    expect(await from(null)).toBeNull();
  });

  it.each([
    ['an address that is not .zz', { personId: DEV, address: 'example.com', via: 'typed' }, 400],
    ['an internal page (only sites are visits)', { personId: DEV, address: 'about:history', via: 'typed' }, 400],
    ['an unknown via', { personId: DEV, address: 'pond.zz', via: 'teleport' }, 400],
    ['a malformed person id', { personId: 'dev', address: 'pond.zz', via: 'typed' }, 400],
    ['a malformed revision id', { personId: DEV, address: 'pond.zz', via: 'typed', revisionId: 'x' }, 400],
    ['an over-long address', { personId: DEV, address: 'a'.repeat(301) + '.zz', via: 'typed' }, 400],
    ['a person who does not exist', { personId: NOBODY, address: 'pond.zz', via: 'typed' }, 404],
  ])('rejects %s', async (_, body, status) => {
    const count = await db.collection('visits').countDocuments();
    await visit(body).expect(status);
    expect(await db.collection('visits').countDocuments()).toBe(count);
  });

  it('cannot set found, at, siteId or seeded from outside', async () => {
    const res = await visit({
      personId: DEV, address: 'oldmill.zz', via: 'typed',
      found: true, at: '2000-01-01T00:00:00Z', siteId: v1.revisionId, seeded: true,
    }).expect(201);
    const stored = await db.collection('visits').findOne({ _id: new db.base.Types.ObjectId(res.body.id) });
    expect(stored).toMatchObject({ found: false, siteId: null, seeded: false });
    expect(stored!.at.getFullYear()).toBeGreaterThan(2000);
  });
});

describe('GET /people/:id/history', () => {
  /** Inserts visits for a person at given minutes past a fixed hour; returns them newest first. */
  const T0 = Date.parse('2026-11-02T09:00:00Z');
  async function seedVisits(person: string, minutes: number[]) {
    const docs = minutes.map((m, i) => ({
      personId: new db.base.Types.ObjectId(person),
      address: i % 3 === 2 ? 'oldmill.zz' : 'pond.zz',
      siteId: null,
      revisionId: i % 3 === 2 ? null : new db.base.Types.ObjectId(v1.revisionId),
      found: i % 3 !== 2,
      via: 'link',
      fromAddress: null,
      at: new Date(T0 + m * 60_000),
      seeded: false,
    }));
    await db.collection('visits').insertMany(docs);
  }

  async function allPages(person: string, limit: number) {
    const seen: HistoryItemDto[] = [];
    let before: string | null = null;
    let pages = 0;
    do {
      const q: string = `?limit=${limit}` + (before ? `&before=${encodeURIComponent(before)}` : '');
      const page = (await history(person, q).expect(200)).body as HistoryPageDto;
      expect(page.items.length).toBeLessThanOrEqual(limit);
      seen.push(...page.items);
      before = page.nextBefore;
      pages++;
    } while (before && pages < 50);
    return { seen, pages };
  }

  beforeAll(async () => {
    await db.collection('visits').deleteMany({ personId: new db.base.Types.ObjectId(EVE) });
    // 12 visits across an hour, with three in the very same minute (ties on `at`).
    await seedVisits(EVE, [0, 5, 10, 15, 20, 20, 20, 30, 40, 45, 50, 58]);
  });

  it('lists newest first, with titles of the revision shown and found flags', async () => {
    const page = (await history(EVE).expect(200)).body as HistoryPageDto;
    expect(page.items).toHaveLength(12);
    expect(page.nextBefore).toBeNull();
    const times = page.items.map((i) => Date.parse(i.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(page.items[0].at).toBe('2026-11-02T09:58:00.000Z');
    const found = page.items.find((i) => i.found)!;
    expect(found.title).toBe('The Pond, first'); // the revision that was shown, not the current one
    const missing = page.items.find((i) => !i.found)!;
    expect(missing).toMatchObject({ address: 'oldmill.zz', title: null });
  });

  it.each([1, 2, 3, 5, 11, 12, 13])('pages of %i cover every visit exactly once, in order', async (limit) => {
    const { seen, pages } = await allPages(EVE, limit);
    expect(seen.map((i) => i.id)).toEqual(((await history(EVE).expect(200)).body as HistoryPageDto).items.map((i) => i.id));
    expect(new Set(seen.map((i) => i.id)).size).toBe(12);
    expect(pages).toBe(Math.max(1, Math.ceil(12 / limit)));
  });

  it('only shows that person’s visits', async () => {
    const { seen } = await allPages(EVE, 50);
    const eveIds = new Set(seen.map((i) => i.id));
    const devPage = (await history(DEV).expect(200)).body as HistoryPageDto;
    expect(devPage.items.length).toBeGreaterThan(0);
    expect(devPage.items.some((i) => eveIds.has(i.id))).toBe(false);
  });

  it('a visit recorded now shows at the top', async () => {
    await visit({ personId: DEV, address: 'reeds.zz', via: 'history' }).expect(201);
    const top = ((await history(DEV, '?limit=1').expect(200)).body as HistoryPageDto).items[0];
    expect(top).toMatchObject({ address: 'reeds.zz', title: 'Reeds', via: 'history', found: true });
  });

  it('a person with no visits has an empty history', async () => {
    expect((await history(ADA).expect(200)).body).toEqual({ items: [], nextBefore: null });
  });

  it.each([
    ['an unknown person', NOBODY, '', 404],
    ['a malformed person id', 'dev', '', 404],
    ['limit 0', EVE, '?limit=0', 400],
    ['limit too large', EVE, '?limit=101', 400],
    ['limit not a number', EVE, '?limit=ten', 400],
    ['a made-up cursor', EVE, '?before=yesterday', 400],
  ])('rejects %s', async (_, person, query, status) => {
    await history(person, query).expect(status);
  });
});
