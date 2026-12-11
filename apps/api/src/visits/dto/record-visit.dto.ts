import { VIA, type Via, type VisitRequestDto } from '@sw/shared';
import { IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class RecordVisitDto implements VisitRequestDto {
  @IsMongoId()
  personId: string;

  /** Normalised by the service; anything that is not a .zz address is a 400. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @IsIn(VIA)
  via: Via;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  fromAddress?: string | null;

  @IsOptional()
  @IsMongoId()
  revisionId?: string | null;
}
