import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PersonDto, PublishResultDto, SiteDto } from '@sw/shared';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { indexesReady, TEST_DB_PREFIX, testDatabaseUrl } from './test-db.js';

let app: INestApplication;
let db: Connection;
let http: ReturnType<typeof request>;

const ADA = '000000000000000000000001'; // author
const BEN = '000000000000000000000002'; // author
const CY = '000000000000000000000003'; // reader

beforeAll(async () => {
  process.env.MONGO_URL = await testDatabaseUrl();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app as NestExpressApplication);
  await app.init();

  db = app.get<Connection>(getConnectionToken());
  // Never touch a real database: only a throwaway one made for this run.
  if (!db.name.startsWith(TEST_DB_PREFIX)) throw new Error(`refusing to test against database "${db.name}"`);
  await indexesReady(db);
  await db.collection('people').insertMany([
    { _id: oid(ADA), name: 'Ada', kind: 'author' },
    { _id: oid(BEN), name: 'Ben', kind: 'both' },
    { _id: oid(CY), name: 'Cy', kind: 'reader' },
  ] as never[]);
  http = request(app.getHttpServer());
}, 120_000);

afterAll(async () => {
  if (db?.name.startsWith(TEST_DB_PREFIX)) await db.dropDatabase();
  await app?.close();
});

function oid(hex: string) {
  return new db.base.Types.ObjectId(hex);
}

const publish = (body: object) => request(app.getHttpServer()).post('/sites').send(body);

describe('GET /people', () => {
  it('lists everyone for the picker, by name', async () => {
    const res = await http.get('/people').expect(200);
    expect((res.body as PersonDto[]).map((p) => [p.name, p.kind])).toEqual([
      ['Ada', 'author'],
      ['Ben', 'both'],
      ['Cy', 'reader'],
    ]);
    expect(res.body[0]).toEqual({ id: ADA, name: 'Ada', kind: 'author' });
  });
});

describe('GET /sites/:address', () => {
  it('404s with found:false for an address nobody has published', async () => {
    const res = await request(app.getHttpServer()).get('/sites/lighthouse.zz').expect(404);
    expect(res.body).toEqual({ found: false, address: 'lighthouse.zz' });
  });

  it('404s for something that is not an address at all', async () => {
    const res = await request(app.getHttpServer()).get('/sites/javascript:alert(1)').expect(404);
    expect(res.body.found).toBe(false);
  });
});

describe('POST /sites and reading it back', () => {
  let first: PublishResultDto;
  let second: PublishResultDto;

  it('creates the site and its first revision', async () => {
    const res = await publish({
      address: 'TidePool.zz',
      authorId: ADA,
      html: '<title>Tide pools</title><p>Low tide. <a href="saltmarsh.zz">marsh</a></p><script>alert(1)</script>',
    }).expect(201);
    first = res.body;
    expect(first).toMatchObject({ address: 'tidepool.zz', title: 'Tide pools', created: true });
  });

  it('serves only the sanitised HTML, with author and address normalised', async () => {
    const res = await request(app.getHttpServer()).get('/sites/TIDEPOOL.zz').expect(200);
    const site = res.body as SiteDto;
    expect(site).toMatchObject({
      found: true,
      address: 'tidepool.zz',
      title: 'Tide pools',
      revisionId: first.revisionId,
      isCurrent: true,
      author: { id: ADA, name: 'Ada' },
    });
    expect(site.safeHtml).toBe('<p>Low tide. <a data-addr="saltmarsh.zz" href="#">marsh</a></p>');
    expect(Date.parse(site.publishedAt)).not.toBeNaN();
  });

  it('publishing twice to the same address makes 2 revisions and 1 site', async () => {
    const res = await publish({ address: 'tidepool.zz', authorId: ADA, html: '<h1>Tide pools, revised</h1>' }).expect(201);
    second = res.body;
    expect(second).toMatchObject({ address: 'tidepool.zz', title: 'Tide pools, revised', created: false });
    expect(second.revisionId).not.toBe(first.revisionId);

    expect(await db.collection('sites').countDocuments({ address: 'tidepool.zz' })).toBe(1);
    const site = await db.collection('sites').findOne({ address: 'tidepool.zz' });
    expect(await db.collection('revisions').countDocuments({ siteId: site!._id })).toBe(2);
    // The site's searchable copy follows the current revision.
    expect(site).toMatchObject({ title: 'Tide pools, revised', text: 'Tide pools, revised' });
  });

  it('serves the newest revision by default and the exact old one with ?rev=', async () => {
    const now = (await request(app.getHttpServer()).get('/sites/tidepool.zz').expect(200)).body as SiteDto;
    expect(now).toMatchObject({ revisionId: second.revisionId, isCurrent: true, title: 'Tide pools, revised' });

    const then = (await request(app.getHttpServer()).get(`/sites/tidepool.zz?rev=${first.revisionId}`).expect(200)).body as SiteDto;
    expect(then).toMatchObject({ revisionId: first.revisionId, isCurrent: false, title: 'Tide pools' });
    expect(then.safeHtml).toContain('Low tide.');
  });

  it('404s for a revision that does not exist or belongs to another site', async () => {
    await publish({ address: 'saltmarsh.zz', authorId: ADA, html: '<p>reeds</p>' }).expect(201);
    const other = (await request(app.getHttpServer()).get('/sites/saltmarsh.zz').expect(200)).body as SiteDto;

    for (const rev of [other.revisionId, '000000000000000000000000', 'not-an-id', '']) {
      const res = await request(app.getHttpServer()).get(`/sites/tidepool.zz?rev=${rev}`);
      if (rev === '') continue; // empty rev means "current"
      expect(res.status, `rev=${rev}`).toBe(404);
      expect(res.body).toEqual({ found: false, address: 'tidepool.zz' });
    }
  });

  it('shows the raw HTML next to the safe HTML for a revision', async () => {
    const res = await request(app.getHttpServer()).get(`/sites/tidepool.zz/revisions/${first.revisionId}/raw`).expect(200);
    expect(res.body.rawHtml).toContain('<script>alert(1)</script>');
    expect(res.body.safeHtml).not.toContain('<script');
  });
});

describe('POST /sites refusals', () => {
  it('409s when the address belongs to another author, and changes nothing', async () => {
    const before = await db.collection('revisions').countDocuments();
    const res = await publish({ address: 'tidepool.zz', authorId: BEN, html: '<p>mine now</p>' }).expect(409);
    expect(res.body.message).toMatch(/another author/);
    expect(await db.collection('revisions').countDocuments()).toBe(before);
  });

  it('403s for a reader', async () => {
    await publish({ address: 'cy.zz', authorId: CY, html: '<p>hi</p>' }).expect(403);
    expect(await db.collection('sites').countDocuments({ address: 'cy.zz' })).toBe(0);
  });

  it.each([
    ['not a .zz address', { address: 'tidepool.com', authorId: ADA, html: '<p>x</p>' }],
    ['unknown author', { address: 'new.zz', authorId: '0000000000000000000000ff', html: '<p>x</p>' }],
    ['author id that is not an id', { address: 'new.zz', authorId: 'ada', html: '<p>x</p>' }],
    ['missing html', { address: 'new.zz', authorId: ADA }],
    ['empty html', { address: 'new.zz', authorId: ADA, html: '' }],
    ['html that sanitises to nothing', { address: 'new.zz', authorId: ADA, html: '<script>alert(1)</script>' }],
    ['html that is not a string', { address: 'new.zz', authorId: ADA, html: { $gt: '' } }],
  ])('400s for %s', async (_name, body) => {
    await publish(body).expect(400);
    expect(await db.collection('sites').countDocuments({ address: 'new.zz' })).toBe(0);
  });

  it('413s for a body over 256kb', async () => {
    await publish({ address: 'big.zz', authorId: ADA, html: `<p>${'x'.repeat(300_000)}</p>` }).expect(413);
  });

  it('lets only one of two racing first publishes own a new address', async () => {
    const [a, b] = await Promise.all([
      publish({ address: 'race.zz', authorId: ADA, html: '<p>ada</p>' }),
      publish({ address: 'race.zz', authorId: BEN, html: '<p>ben</p>' }),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
    expect(await db.collection('sites').countDocuments({ address: 'race.zz' })).toBe(1);
    expect(await db.collection('revisions').countDocuments({ title: 'race.zz' })).toBe(1);
  });
});
