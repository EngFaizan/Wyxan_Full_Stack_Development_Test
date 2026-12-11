import type { NotFoundDto, PersonDto, SiteDto } from '@sw/shared';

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
