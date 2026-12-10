import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  normalizeAddress,
  PUBLISHER_KINDS,
  type NotFoundDto,
  type PublishResultDto,
  type RevisionSourceDto,
  type SiteDto,
} from '@sw/shared';
import { Model, Types } from 'mongoose';
import { Person } from '../people/person.schema.js';
import { sanitizePage } from '../sanitize/html-sanitizer.js';
import type { PublishDto } from './dto/publish.dto.js';
import { Revision } from './revision.schema.js';
import { Site, type SiteDocument } from './site.schema.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

/** 404 with a body the browser can show as "No such address". */
function nothingAt(address: string): NotFoundException {
  const body: NotFoundDto = { found: false, address };
  return new NotFoundException(body);
}

@Injectable()
export class SitesService {
  constructor(
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    @InjectModel(Revision.name) private readonly revisions: Model<Revision>,
    @InjectModel(Person.name) private readonly people: Model<Person>,
  ) {}

  /**
   * The page at an address: its current revision, or with rev the exact
   * revision asked for (how restore-on-return shows the page that was left).
   */
  async get(addressInput: string, rev?: string): Promise<SiteDto> {
    const address = normalizeAddress(addressInput);
    if (!address) throw nothingAt(addressInput);

    const site = await this.sites.findOne({ address }).lean();
    if (!site?.currentRevisionId) throw nothingAt(address);

    if (rev !== undefined && !OBJECT_ID_RE.test(rev)) throw nothingAt(address);
    const revisionId = rev ? new Types.ObjectId(rev) : site.currentRevisionId;
    // siteId in the filter: a revision of another site is not found here.
    const revision = await this.revisions.findOne({ _id: revisionId, siteId: site._id }).lean();
    if (!revision) throw nothingAt(address);

    const author = await this.people.findById(site.authorId, { name: 1 }).lean();
    return {
      found: true,
      address,
      title: revision.title,
      safeHtml: revision.safeHtml,
      revisionId: String(revision._id),
      isCurrent: revision._id.equals(site.currentRevisionId),
      author: author ? { id: String(author._id), name: author.name } : null,
      publishedAt: revision.createdAt.toISOString(),
    };
  }

  /**
   * Publish a page of HTML at an address. A new address creates the site; the
   * same author publishing again adds a revision (never overwrites one);
   * another author gets 409.
   */
  async publish(dto: PublishDto): Promise<PublishResultDto> {
    const address = normalizeAddress(dto.address);
    if (!address) throw new BadRequestException(`"${dto.address}" is not a .zz address`);

    const author = await this.people.findById(dto.authorId).lean();
    if (!author) throw new BadRequestException('No such author');
    if (!PUBLISHER_KINDS.includes(author.kind)) throw new ForbiddenException(`${author.name} is a reader, not an author`);

    const page = sanitizePage(dto.html);
    if (!page.safeHtml.trim()) throw new BadRequestException('Nothing is left of this page once scripts and other disallowed markup are removed');

    const { site, created } = await this.claim(address, author._id);
    if (!site.authorId.equals(author._id)) throw new ConflictException(`${address} belongs to another author`);

    const revision = await this.revisions.create({
      siteId: site._id,
      title: page.title ?? address,
      rawHtml: dto.html,
      safeHtml: page.safeHtml,
      text: page.text,
      links: page.links,
    });
    await this.sites.updateOne(
      { _id: site._id },
      { $set: { currentRevisionId: revision._id, title: revision.title, text: revision.text } },
    );
    return { address, revisionId: String(revision._id), title: revision.title, created };
  }

  /** Author's raw HTML next to what was served, for one revision. */
  async source(addressInput: string, revisionId: string): Promise<RevisionSourceDto> {
    const address = normalizeAddress(addressInput);
    if (!address || !OBJECT_ID_RE.test(revisionId)) throw nothingAt(addressInput);
    const site = await this.sites.findOne({ address }, { _id: 1 }).lean();
    if (!site) throw nothingAt(address);
    const revision = await this.revisions.findOne({ _id: revisionId, siteId: site._id }).lean();
    if (!revision) throw nothingAt(address);
    return { address, revisionId, rawHtml: revision.rawHtml, safeHtml: revision.safeHtml };
  }

  /**
   * The site at an address, creating it for this author if nobody has it yet.
   * One atomic upsert, so two first publishes racing for the same address
   * cannot both create it; the unique index turns the loser into a retry.
   */
  private async claim(address: string, authorId: Types.ObjectId): Promise<{ site: SiteDocument; created: boolean }> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await this.sites.findOneAndUpdate(
          { address },
          { $setOnInsert: { address, authorId } },
          { upsert: true, returnDocument: 'after', includeResultMetadata: true, runValidators: true },
        );
        return { site: res.value!, created: !res.lastErrorObject?.updatedExisting };
      } catch (err) {
        if (attempt === 0 && (err as { code?: number }).code === 11000) continue;
        throw err;
      }
    }
  }
}
