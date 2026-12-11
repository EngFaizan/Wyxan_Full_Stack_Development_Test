import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { makeSnippet, MAX_QUERY_LENGTH, type SearchResultsDto } from '@sw/shared';
import { Model } from 'mongoose';
import { Site } from '../sites/site.schema.js';

export const PAGE_SIZE = 20;
const MAX_PAGE = 49;

type Hit = { address: string; title: string; text: string; score: number };

@Injectable()
export class SearchService {
  constructor(@InjectModel(Site.name) private readonly sites: Model<Site>) {}

  /**
   * Full-text search over every site's current title and text, using the
   * site_text index (title words weigh 10, body words 1, English stemming).
   * MongoDB's query syntax applies: "a phrase" in quotes, -word to exclude.
   */
  async search(qInput: string | undefined, pageInput?: string): Promise<SearchResultsDto> {
    const q = (qInput ?? '').trim();
    if (q.length > MAX_QUERY_LENGTH) throw new BadRequestException(`q is longer than ${MAX_QUERY_LENGTH} characters`);
    const page = pageInput === undefined ? 0 : Number(pageInput);
    if (!Number.isInteger(page) || page < 0 || page > MAX_PAGE) {
      throw new BadRequestException(`page must be a whole number from 0 to ${MAX_PAGE}`);
    }
    if (!q) return { q, page, hits: [], hasMore: false };

    const rows = (await this.sites
      .find(
        { $text: { $search: q }, currentRevisionId: { $ne: null } },
        { score: { $meta: 'textScore' }, address: 1, title: 1, text: 1 },
      )
      .sort({ score: { $meta: 'textScore' }, address: 1 }) // address: a stable order for equal scores
      .skip(page * PAGE_SIZE)
      .limit(PAGE_SIZE + 1) // one extra tells us whether there is another page
      .lean()) as unknown as Hit[];

    return {
      q,
      page,
      hits: rows.slice(0, PAGE_SIZE).map((h) => ({
        address: h.address,
        title: h.title,
        score: Math.round(h.score * 1000) / 1000,
        snippet: makeSnippet(h.text, q),
      })),
      hasMore: rows.length > PAGE_SIZE,
    };
  }
}
