import { MAX_HTML_LENGTH, type PublishRequestDto } from '@sw/shared';
import { IsMongoId, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class PublishDto implements PublishRequestDto {
  /** Normalised by the service; anything that is not a .zz address is a 400. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @IsMongoId()
  authorId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_HTML_LENGTH)
  html: string;
}
