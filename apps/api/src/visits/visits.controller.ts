import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { HistoryPageDto, VisitResultDto } from '@sw/shared';
import { RecordVisitDto } from './dto/record-visit.dto.js';
import { VisitsService } from './visits.service.js';

@Controller()
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  /** 201 VisitResultDto; 400 bad input, 404 unknown person. */
  @Post('visits')
  record(@Body() dto: RecordVisitDto): Promise<VisitResultDto> {
    return this.visits.record(dto);
  }

  /** Newest first, `limit` (default 50) at a time; `before` is the previous page's nextBefore. */
  @Get('people/:id/history')
  history(
    @Param('id') id: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ): Promise<HistoryPageDto> {
    return this.visits.history(id, before, limit);
  }
}
