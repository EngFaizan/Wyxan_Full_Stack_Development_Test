import { Controller, Get, Query } from '@nestjs/common';
import type { SearchResultsDto } from '@sw/shared';
import { SearchService } from './search.service.js';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** 200 SearchResultsDto (empty for an empty q); 400 for an over-long q or a bad page. */
  @Get()
  find(@Query('q') q?: string, @Query('page') page?: string): Promise<SearchResultsDto> {
    return this.search.search(typeof q === 'string' ? q : undefined, typeof page === 'string' ? page : undefined);
  }
}
