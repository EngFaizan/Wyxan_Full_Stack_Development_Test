import { Controller, Get } from '@nestjs/common';
import type { PersonDto } from '@sw/shared';
import { PeopleService } from './people.service.js';

@Controller('people')
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  list(): Promise<PersonDto[]> {
    return this.people.list();
  }
}
