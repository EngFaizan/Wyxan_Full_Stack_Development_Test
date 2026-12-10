import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { isValidAddress } from '@sw/shared';
import { type HydratedDocument, Types } from 'mongoose';

/**
 * A site: one address, one author, and a pointer to its current revision.
 * title and text are copied from the current revision so search can use one
 * text index without a join. Edits never change a revision: they add a new one
 * and move currentRevisionId.
 */
@Schema({ collection: 'sites', timestamps: true })
export class Site {
  @Prop({
    required: true,
    unique: true,
    validate: { validator: isValidAddress, message: 'not a valid .zz address' },
  })
  address: string;

  @Prop({ type: Types.ObjectId, ref: 'Person', required: true })
  authorId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Revision', default: null })
  currentRevisionId: Types.ObjectId | null;

  @Prop({ default: '' })
  title: string;

  @Prop({ default: '' })
  text: string;

  createdAt: Date;
  updatedAt: Date;
}

export type SiteDocument = HydratedDocument<Site>;
export const SiteSchema = SchemaFactory.createForClass(Site);

// Search: title matches count ten times as much as body text.
SiteSchema.index({ title: 'text', text: 'text' }, { weights: { title: 10, text: 1 }, name: 'site_text' });
