import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Revision, RevisionSchema } from './revision.schema.js';
import { Site, SiteSchema } from './site.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Site.name, schema: SiteSchema },
      { name: Revision.name, schema: RevisionSchema },
    ]),
  ],
  exports: [MongooseModule],
})
export class SitesModule {}
