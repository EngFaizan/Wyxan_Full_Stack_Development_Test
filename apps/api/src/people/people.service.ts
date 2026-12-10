import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { PersonDto } from '@sw/shared';
import { Model } from 'mongoose';
import { Person } from './person.schema.js';

@Injectable()
export class PeopleService {
  constructor(@InjectModel(Person.name) private readonly people: Model<Person>) {}

  /** Everyone, for the person picker, in name order. */
  async list(): Promise<PersonDto[]> {
    const people = await this.people.find().sort({ name: 1 }).lean();
    return people.map((p) => ({ id: String(p._id), name: p.name, kind: p.kind }));
  }
}
