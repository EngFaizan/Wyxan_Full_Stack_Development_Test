import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { PublishResultDto, RevisionSourceDto, SiteDto } from '@sw/shared';
import { PublishDto } from './dto/publish.dto.js';
import { SitesService } from './sites.service.js';

@Controller('sites')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  /** 200 SiteDto, or 404 { found: false, address }. */
  @Get(':address')
  get(@Param('address') address: string, @Query('rev') rev?: string): Promise<SiteDto> {
    return this.sites.get(address, rev);
  }

  /** 201 PublishResultDto; 400 bad input, 403 a reader, 409 someone else's address. */
  @Post()
  publish(@Body() dto: PublishDto): Promise<PublishResultDto> {
    return this.sites.publish(dto);
  }

  /** Raw HTML as the author wrote it, next to the safe HTML that is served. */
  @Get(':address/revisions/:id/raw')
  source(@Param('address') address: string, @Param('id') id: string): Promise<RevisionSourceDto> {
    return this.sites.source(address, id);
  }
}
