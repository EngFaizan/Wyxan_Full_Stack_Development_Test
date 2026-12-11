import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { VIA, type Via } from '@sw/shared';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * A recorded fact: this person arrived at this address at this time, this way.
 * History is derived from visits; there is no separate history collection.
 * A visit to an address with no site is kept too (found: false).
 */
@Schema({ collection: 'visits' })
export class Visit {
  @Prop({ type: Types.ObjectId, ref: 'Person', required: true })
  personId: Types.ObjectId;

  @Prop({ required: true })
  address: string;

  @Prop({ type: Types.ObjectId, ref: 'Site', default: null })
  siteId: Types.ObjectId | null;

  /** The exact version shown, so history can say what was read. */
  @Prop({ type: Types.ObjectId, ref: 'Revision', default: null })
  revisionId: Types.ObjectId | null;

  @Prop({ required: true })
  found: boolean;

  @Prop({ type: String, enum: VIA, required: true })
  via: Via;

  @Prop({ type: String, default: null })
  fromAddress: string | null;

  @Prop({ type: Date, required: true })
  at: Date;

  /** Written by the seed; the seed replaces only these, never real visits. */
  @Prop({ default: false })
  seeded: boolean;
}

export type VisitDocument = HydratedDocument<Visit>;
export const VisitSchema = SchemaFactory.createForClass(Visit);

// One person's history, newest first, ties broken by _id (the history cursor);
// also serves lookups by personId alone.
VisitSchema.index({ personId: 1, at: -1, _id: -1 });
