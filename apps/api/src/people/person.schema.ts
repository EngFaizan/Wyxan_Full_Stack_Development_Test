import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PERSON_KINDS, type PersonKind } from '@sw/shared';
import type { HydratedDocument } from 'mongoose';

/** Someone to browse or publish as, picked from a list. History belongs to a person. */
@Schema({ collection: 'people' })
export class Person {
  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ type: String, enum: PERSON_KINDS, required: true })
  kind: PersonKind;
}

export type PersonDocument = HydratedDocument<Person>;
export const PersonSchema = SchemaFactory.createForClass(Person);
