import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * One published version of a site. Revisions are never updated, only added,
 * so a history entry can pin the exact version it showed. rawHtml is what the
 * author sent; safeHtml is what the sanitiser let through and the only HTML
 * that is ever served to the browser.
 */
@Schema({ collection: 'revisions' })
export class Revision {
  @Prop({ type: Types.ObjectId, ref: 'Site', required: true })
  siteId: Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  rawHtml: string;

  @Prop({ required: true })
  safeHtml: string;

  @Prop({ default: '' })
  text: string;

  /** Normalised addresses this page links to, including ones that do not exist. */
  @Prop({ type: [String], default: [] })
  links: string[];

  @Prop({ type: Date, default: () => new Date(), immutable: true })
  createdAt: Date;
}

export type RevisionDocument = HydratedDocument<Revision>;
export const RevisionSchema = SchemaFactory.createForClass(Revision);

// A site's revisions, newest first.
RevisionSchema.index({ siteId: 1, createdAt: -1 });
