/**
 * What a search query means for showing results: its words, and where they
 * occur in a page's text. MongoDB's $text does the finding and ranking (with
 * English stemming); these helpers only point at the words so the server can
 * cut a snippet around them and the browser can highlight them, the same way.
 */

/** Longest query, in characters. */
export const MAX_QUERY_LENGTH = 200;

/** Common words $text ignores; highlighting them would be noise. */
const STOP_WORDS = new Set(
  'a an and are as at be but by for from has have in into is it its of on or that the their this to was were will with'.split(' '),
);

/** The words of a query worth pointing at: lowercased, no duplicates, no -excluded words or stop words. */
export function searchTerms(q: string): string[] {
  const out = new Set<string>();
  for (const raw of q.toLowerCase().split(/\s+/)) {
    if (raw.startsWith('-')) continue; // "-word" excludes; it will not be in the results to point at
    for (const w of raw.split(/[^\p{L}\p{N}]+/u)) {
      if (w.length >= 2 && !STOP_WORDS.has(w)) out.add(w);
    }
  }
  return [...out];
}

/** A rough English stem, so "lanterns" also finds "lantern" and "lanternmaker" (as $text would match). */
function stem(w: string): string {
  for (const suffix of ['ing', 'ed', 'es', 's']) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3) return w.slice(0, -suffix.length);
  }
  return w;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches any query word at the start of a word, through to the end of that word. */
export function termPattern(q: string): RegExp | null {
  const stems = [...new Set(searchTerms(q).map(stem))].sort((a, b) => b.length - a.length);
  if (stems.length === 0) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${stems.map(escapeRegExp).join('|')})[\\p{L}\\p{N}]*`, 'giu');
}

/**
 * About `radius` characters either side of the first place a query word
 * occurs, cut at word boundaries, with … where text was left out. A page that
 * matched on its title only gets its opening instead.
 */
export function makeSnippet(text: string, q: string, radius = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const re = termPattern(q);
  const m = re ? re.exec(flat) : null;
  let start = 0;
  let end = Math.min(flat.length, radius * 2);
  if (m) {
    start = Math.max(0, m.index - radius);
    end = Math.min(flat.length, m.index + m[0].length + radius);
  }
  if (start > 0) {
    const space = flat.indexOf(' ', start);
    start = space >= 0 && (!m || space < m.index) ? space + 1 : start;
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end);
    end = space > (m ? m.index + m[0].length : start) ? space : end;
  }
  return (start > 0 ? '…' : '') + flat.slice(start, end).trim() + (end < flat.length ? '…' : '');
}

/** Splits text into plain and matching parts, for highlighting without building HTML. */
export function highlightParts(text: string, q: string): { text: string; match: boolean }[] {
  const re = termPattern(q);
  if (!re) return text ? [{ text, match: false }] : [];
  const parts: { text: string; match: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), match: false });
    parts.push({ text: m[0], match: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}
