import type { HistoryPageDto, NotFoundDto, PersonDto, SearchResultsDto, SiteDto, VisitRequestDto } from '@sw/shared';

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
