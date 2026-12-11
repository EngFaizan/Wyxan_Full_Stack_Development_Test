import type {
  HistoryPageDto,
  NotFoundDto,
  PersonDto,
  PublishRequestDto,
  PublishResultDto,
  RevisionSourceDto,
  SearchResultsDto,
  SiteDto,
  VisitRequestDto,
} from '@sw/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { signal });
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

export const fetchPeople = (signal?: AbortSignal) => getJson<PersonDto[]>('/people', signal);

/** A site, or "no such address". A 404 is an answer, not an error; anything else throws. */
export async function fetchSite(
  address: string,
  revisionId?: string,
  signal?: AbortSignal,
): Promise<SiteDto | NotFoundDto> {
  const query = revisionId ? `?rev=${encodeURIComponent(revisionId)}` : '';
  const res = await fetch(`${API_URL}/sites/${encodeURIComponent(address)}${query}`, { signal });
  if (res.status === 404) return { found: false, address };
  if (!res.ok) throw new Error(`site ${address} failed: ${res.status}`);
  return (await res.json()) as SiteDto;
}

/** Records an arrival. Fire and forget: a lost visit must never break browsing. */
export function recordVisit(visit: VisitRequestDto): void {
  fetch(`${API_URL}/visits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(visit),
    keepalive: true, // still sent if the tab is closing
  }).catch(() => {});
}

export function fetchHistory(personId: string, before: string | null, limit: number, signal?: AbortSignal) {
  const q = new URLSearchParams({ limit: String(limit), ...(before ? { before } : {}) });
  return getJson<HistoryPageDto>(`/people/${encodeURIComponent(personId)}/history?${q}`, signal);
}

export function fetchSearch(q: string, page: number, signal?: AbortSignal) {
  return getJson<SearchResultsDto>(`/search?${new URLSearchParams({ q, page: String(page) })}`, signal);
}

export type PublishOutcome =
  | { ok: true; result: PublishResultDto }
  | { ok: false; status: number; message: string };

/** POST /sites. Refusals (400, 403, 409) come back as outcomes with the server's reason, not as throws. */
export async function publishSite(body: PublishRequestDto): Promise<PublishOutcome> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/sites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, message: 'Could not reach the small web. Is the API running?' };
  }
  const data = (await res.json().catch(() => null)) as { message?: string | string[] } | PublishResultDto | null;
  if (res.ok) return { ok: true, result: data as PublishResultDto };
  const m = (data as { message?: string | string[] } | null)?.message;
  return { ok: false, status: res.status, message: Array.isArray(m) ? m.join('; ') : (m ?? `Publishing failed (${res.status})`) };
}

/** The HTML an author sent for one revision, to start a new version from. */
export const fetchRawSource = (address: string, revisionId: string, signal?: AbortSignal) =>
  getJson<RevisionSourceDto>(`/sites/${encodeURIComponent(address)}/revisions/${encodeURIComponent(revisionId)}/raw`, signal);
