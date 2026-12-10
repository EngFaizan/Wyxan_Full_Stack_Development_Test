/**
 * pnpm seed: writes the seeded web into the database in MONGO_URL.
 * Safe to run again at any time; see seed().
 */
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { AppModule } from '../app.module.js';
import { Person } from '../people/person.schema.js';
import { Revision } from '../sites/revision.schema.js';
import { Site } from '../sites/site.schema.js';
import { Visit } from '../visits/visit.schema.js';
import { seed } from './seed.js';
import { BASE } from './seed.data.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  const summary = await seed({
    people: app.get(getModelToken(Person.name)),
    sites: app.get(getModelToken(Site.name)),
    revisions: app.get(getModelToken(Revision.name)),
    visits: app.get(getModelToken(Visit.name)),
  });
  const totals = {
    people: await app.get(getModelToken(Person.name)).countDocuments(),
    sites: await app.get(getModelToken(Site.name)).countDocuments(),
    revisions: await app.get(getModelToken(Revision.name)).countDocuments(),
    visits: await app.get(getModelToken(Visit.name)).countDocuments(),
  };
  console.log(`Seeded: ${summary.people} people, ${summary.sites} sites, ${summary.revisions} revisions, ` +
    `${summary.visits} visits (${summary.notFoundVisits} to addresses that do not exist), ` +
    `browsing between ${BASE.toISOString()} and ${new Date(BASE.getTime() + 60 * 60_000).toISOString()}.`);
  console.log(`In the database now: ${totals.people} people, ${totals.sites} sites, ${totals.revisions} revisions, ${totals.visits} visits.`);
} finally {
  await app.close();
}
