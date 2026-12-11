import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  interpret,
  normalizeAddress,
  type HistoryItemDto,
  type HistoryPageDto,
  type VisitResultDto,
} from '@sw/shared';
import { Model, Types } from 'mongoose';
import { Person } from '../people/person.schema.js';
import { Revision } from '../sites/revision.schema.js';
import { Site } from '../sites/site.schema.js';
import type { RecordVisitDto } from './dto/record-visit.dto.js';
import { Visit } from './visit.schema.js';

export const DEFAULT_HISTORY_LIMIT = 50;
export const MAX_HISTORY_LIMIT = 100;

/**
 * The history cursor: "<at in ms>.<visit id>". Two visits can share a
 * millisecond, so the id breaks ties and no visit is skipped or repeated
 * between pages.
 */
const CURSOR_RE = /^(\d{1,15})\.([a-f0-9]{24})$/;
const cursorOf = (at: Date, id: Types.ObjectId) => `${at.getTime()}.${String(id)}`;

function parseCursor(before: string): { at: Date; id: Types.ObjectId } {
  const m = CURSOR_RE.exec(before);
  if (!m) throw new BadRequestException('before must be a cursor from nextBefore');
  return { at: new Date(Number(m[1])), id: new Types.ObjectId(m[2]) };
}

/** Where someone came from, in canonical form; null when it is not an address at all. */
function fromAddressOf(input: string | null | undefined): string | null {
  if (!input) return null;
  const intent = interpret(input);
  return intent.kind === 'search' ? null : intent.address;
}

@Injectable()
export class VisitsService {
  constructor(
    @InjectModel(Visit.name) private readonly visits: Model<Visit>,
    @InjectModel(Person.name) private readonly people: Model<Person>,
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    @InjectModel(Revision.name) private readonly revisions: Model<Revision>,
  ) {}

  /**
   * Records an arrival. The server decides what was there (found, site,
   * revision) and when (now); the browser only says who, where, how.
   */
  async record(dto: RecordVisitDto): Promise<VisitResultDto> {
    const address = normalizeAddress(dto.address);
    if (!address) throw new BadRequestException('address must be a .zz address');
    if (!(await this.people.exists({ _id: dto.personId }))) throw new NotFoundException('no such person');

    const site = await this.sites.findOne({ address }, { _id: 1, currentRevisionId: 1 }).lean();
    const found = !!site?.currentRevisionId;
    let revisionId = site?.currentRevisionId ?? null;
    if (found && dto.revisionId) {
      // The browser may have shown a pinned, older revision: record that one, if it is really this site's.
      const shown = await this.revisions.exists({ _id: dto.revisionId, siteId: site._id });
      if (shown) revisionId = new Types.ObjectId(dto.revisionId);
    }

    const visit = await this.visits.create({
      personId: new Types.ObjectId(dto.personId),
      address,
      siteId: found ? site._id : null,
      revisionId: found ? revisionId : null,
      found,
      via: dto.via,
      fromAddress: fromAddressOf(dto.fromAddress),
      at: new Date(),
    });
    return { id: String(visit._id), address, found, at: visit.at.toISOString() };
  }

  /** One page of a person's history, newest first. */
  async history(personId: string, before?: string, limitInput?: string): Promise<HistoryPageDto> {
    if (!Types.ObjectId.isValid(personId) || !/^[a-f0-9]{24}$/i.test(personId)) {
      throw new NotFoundException('no such person');
    }
    if (!(await this.people.exists({ _id: personId }))) throw new NotFoundException('no such person');

    const limit = limitInput === undefined ? DEFAULT_HISTORY_LIMIT : Number(limitInput);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_HISTORY_LIMIT) {
      throw new BadRequestException(`limit must be a whole number from 1 to ${MAX_HISTORY_LIMIT}`);
    }

    const filter: Record<string, unknown> = { personId: new Types.ObjectId(personId) };
    if (before) {
      const c = parseCursor(before);
      filter.$or = [{ at: { $lt: c.at } }, { at: c.at, _id: { $lt: c.id } }];
    }
    const rows = await this.visits
      .find(filter, { address: 1, via: 1, at: 1, found: 1, siteId: 1, revisionId: 1 })
      .sort({ at: -1, _id: -1 })
      .limit(limit + 1) // one extra tells us whether there is a next page
      .lean();
    const page = rows.slice(0, limit);

    // Title of the revision that was shown; the site's current title if that revision is gone.
    const revisionIds = page.flatMap((v) => (v.revisionId ? [v.revisionId] : []));
    const siteIds = page.flatMap((v) => (v.siteId ? [v.siteId] : []));
    const [revs, sites] = await Promise.all([
      this.revisions.find({ _id: { $in: revisionIds } }, { title: 1 }).lean(),
      this.sites.find({ _id: { $in: siteIds } }, { title: 1 }).lean(),
    ]);
    const revTitle = new Map(revs.map((r) => [String(r._id), r.title]));
    const siteTitle = new Map(sites.map((s) => [String(s._id), s.title]));

    const items: HistoryItemDto[] = page.map((v) => ({
      id: String(v._id),
      address: v.address,
      title: v.found
        ? (revTitle.get(String(v.revisionId)) ?? siteTitle.get(String(v.siteId)) ?? null)
        : null,
      via: v.via,
      at: v.at.toISOString(),
      found: v.found,
    }));
    const last = page.at(-1);
    return { items, nextBefore: rows.length > limit && last ? cursorOf(last.at, last._id) : null };
  }
}
