import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { SearchResultsDto } from '@sw/shared';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { TEST_DB_PREFIX, testDatabaseUrl } from './test-db.js';

let app: INestApplication;
let db: Connection;
const ADA = '000000000000000000000001';

const http = () => request(app.getHttpServer());
const publish = (address: string, html: string) => http().post('/sites').send({ address, authorId: ADA, html }).expect(201);
const search = async (q: string, page?: number) =>
  (await http().get('/search').query({ q, ...(page === undefined ? {} : { page }) }).expect(200)).body as SearchResultsDto;
const addresses = (r: SearchResultsDto) => r.hits.map((h) => h.address);

beforeAll(async () => {
  process.env.MONGO_URL = await testDatabaseUrl();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app as NestExpressApplication);
  await app.init();
  db = app.get<Connection>(getConnectionToken());
  if (!db.name.startsWith(TEST_DB_PREFIX)) throw new Error(`refusing to test against database "${db.name}"`);
  await db.collection('people').insertOne({ _id: new db.base.Types.ObjectId(ADA), name: 'Ada', kind: 'author' } as never);
  await db.model('Site').syncIndexes(); // the text index must exist before $text can run

  // "kelp" only ever in body text, more often on some pages than others.
  await publish('reef.zz', '<title>The Reef</title><p>Kelp sways. The kelp is thick here, and kelp feeds the urchins.</p>');
  await publish('cove.zz', '<title>The Cove</title><p>A quiet cove. Some kelp washed up once.</p>');
  await publish('dunes.zz', '<title>The Dunes</title><p>Sand and marram grass, nothing from the sea.</p>');
  // "kelp" in the title only
  await publish('forest.zz', '<title>Kelp Forest</title><p>Tall underwater trees of brown algae.</p>');
  // words that must never be searchable: script/style contents are not text
  await publish('sneaky.zz', '<title>Sneaky</title><p>Ordinary words.</p><script>hiddenscriptword</script><style>.x{content:"hiddenstyleword"}</style>');
}, 120_000);

afterAll(async () => {
  if (db?.name.startsWith(TEST_DB_PREFIX)) await db.dropDatabase();
  await app?.close();
});

describe('GET /search', () => {
  it('a word only in body text finds the right pages, ranked by how much they use it', async () => {
    const r = await search('urchins');
    expect(addresses(r)).toEqual(['reef.zz']);
    const kelp = await search('kelp');
    expect(addresses(kelp)).toEqual(['forest.zz', 'reef.zz', 'cove.zz']); // title x10 first, then 3 uses, then 1
    const scores = kelp.hits.map((h) => h.score);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
    expect(addresses(kelp)).not.toContain('dunes.zz');
  });

  it('gives each hit a title and a plain-text snippet around the match', async () => {
    const [hit] = (await search('urchins')).hits;
    expect(hit).toMatchObject({ address: 'reef.zz', title: 'The Reef' });
    expect(hit.snippet).toContain('feeds the urchins');
    expect(hit.snippet).not.toMatch(/[<>]/);
  });

  it('stems English words, so plural and singular find each other', async () => {
    expect(addresses(await search('urchin'))).toEqual(['reef.zz']);
    expect(addresses(await search('kelps'))).toContain('reef.zz');
  });

  it('supports MongoDB phrases and exclusions', async () => {
    expect(addresses(await search('"kelp forest"'))).toEqual(['forest.zz']); // only its title has the phrase
    expect(addresses(await search('"kelp feeds"'))).toEqual(['reef.zz']);
    expect(addresses(await search('kelp -urchins'))).toEqual(['forest.zz', 'cove.zz']);
  });

  it('does not index script or style contents', async () => {
    expect(addresses(await search('hiddenscriptword'))).toEqual([]);
    expect(addresses(await search('hiddenstyleword'))).toEqual([]);
    expect(addresses(await search('ordinary'))).toEqual(['sneaky.zz']);
  });

  it('follows re-publishing: old words go, new words come', async () => {
    await publish('cove.zz', '<title>The Cove</title><p>Now it is all about seals.</p>');
    expect(addresses(await search('seals'))).toEqual(['cove.zz']);
    expect(addresses(await search('kelp'))).not.toContain('cove.zz');
  });

  it('pages 20 at a time without overlap', async () => {
    for (let i = 0; i < 25; i++) await publish(`zephyr${String(i).padStart(2, '0')}.zz`, `<p>zephyr page ${i}</p>`);
    const first = await search('zephyr');
    const second = await search('zephyr', 1);
    expect(first.hits).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(second.hits).toHaveLength(5);
    expect(second.hasMore).toBe(false);
    const all = [...addresses(first), ...addresses(second)];
    expect(new Set(all).size).toBe(25);
  });

  it('returns nothing, not an error, for no matches, stop words or an empty query', async () => {
    for (const q of ['nonexistentword', 'the', '', '   ']) {
      expect((await search(q)).hits).toEqual([]);
    }
  });

  it('treats operators and regex characters as plain text', async () => {
    for (const q of ['$where', '{"$gt": ""}', '.*', 'kelp)(', '\\']) {
      const r = await search(q);
      expect(Array.isArray(r.hits)).toBe(true);
    }
    expect((await http().get('/search').query({ 'q[$ne]': 'x' }).expect(200)).body.hits).toEqual([]);
  });

  it.each([
    ['a query that is too long', { q: 'x'.repeat(201) }],
    ['a negative page', { q: 'kelp', page: -1 }],
    ['a page that is not a number', { q: 'kelp', page: 'two' }],
    ['a page too far', { q: 'kelp', page: 50 }],
  ])('rejects %s', async (_, query) => {
    await http().get('/search').query(query).expect(400);
  });
});
