/** Who someone is in the small web: picked from a list, never signed in. */
export const PERSON_KINDS = ['reader', 'author', 'both'] as const;
export type PersonKind = (typeof PERSON_KINDS)[number];

/** Kinds of person allowed to publish. */
export const PUBLISHER_KINDS: readonly PersonKind[] = ['author', 'both'];

/** How a person arrived at an address. Every arrival is a visit, tagged with one of these. */
export const VIA = ['typed', 'link', 'back', 'forward', 'history', 'search', 'reload'] as const;
export type Via = (typeof VIA)[number];

/** Largest page of HTML that can be published, in characters. */
export const MAX_HTML_LENGTH = 200_000;

// ---- API shapes (JSON over REST), shared by apps/api and apps/web ----

/** GET /people */
export interface PersonDto {
  id: string;
  name: string;
  kind: PersonKind;
}

/** GET /sites/:address[?rev=]: a site as one exact revision of it. */
export interface SiteDto {
  found: true;
  address: string;
  title: string;
  /** Sanitised on the server; still only ever rendered inside the sandboxed frame. */
  safeHtml: string;
  revisionId: string;
  /** False when ?rev= asked for an older revision than the site's current one. */
  isCurrent: boolean;
  author: { id: string; name: string } | null;
  publishedAt: string;
}

/** 404 body of GET /sites/:address: nothing lives at that address (or that revision). */
export interface NotFoundDto {
  found: false;
  address: string;
}

/** POST /sites */
export interface PublishRequestDto {
  address: string;
  authorId: string;
  html: string;
}

/** 201 body of POST /sites */
export interface PublishResultDto {
  address: string;
  revisionId: string;
  title: string;
  /** True when this publish created the site; false when it added a revision. */
  created: boolean;
}

/** GET /sites/:address/revisions/:id/raw: what the author sent next to what is served. */
export interface RevisionSourceDto {
  address: string;
  revisionId: string;
  rawHtml: string;
  safeHtml: string;
}

/** POST /visits: "this person just arrived here, this way". The server adds the rest. */
export interface VisitRequestDto {
  personId: string;
  address: string;
  via: Via;
  /** Where they came from: the previous page in the tab, if any. */
  fromAddress?: string | null;
  /** The revision the browser showed (a pinned one when going back). */
  revisionId?: string | null;
}

/** 201 body of POST /visits */
export interface VisitResultDto {
  id: string;
  address: string;
  found: boolean;
  at: string;
}

/** One line of GET /people/:id/history */
export interface HistoryItemDto {
  id: string;
  address: string;
  /** The title of the revision that was shown; null when nothing was there. */
  title: string | null;
  via: Via;
  at: string;
  found: boolean;
}

/** GET /people/:id/history?before=&limit=: newest first; pass nextBefore to get the next page. */
export interface HistoryPageDto {
  items: HistoryItemDto[];
  nextBefore: string | null;
}

/** One result of GET /search */
export interface SearchHitDto {
  address: string;
  title: string;
  /** MongoDB text score: title words count ten times body words. */
  score: number;
  /** Plain text around the first match; the browser highlights the query words in it. */
  snippet: string;
}

/** GET /search?q=&page= : best match first, 20 a page. */
export interface SearchResultsDto {
  q: string;
  page: number;
  hits: SearchHitDto[];
  hasMore: boolean;
}
