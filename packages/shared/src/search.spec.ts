import { describe, expect, it } from 'vitest';
import { highlightParts, makeSnippet, searchTerms, termPattern } from './search.js';

describe('searchTerms', () => {
  it('lowercases, splits on punctuation, drops duplicates, stop words and -excluded words', () => {
    expect(searchTerms('Tide POOLS, tide-pool and the -crabs')).toEqual(['tide', 'pools', 'pool']);
  });
  it('keeps letters from any language and numbers', () => {
    expect(searchTerms('Café 1999')).toEqual(['café', '1999']);
  });
  it('has nothing to point at for empty or stop-word-only queries', () => {
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms('the and of')).toEqual([]);
  });
});

describe('termPattern', () => {
  const words = (q: string, text: string) => [...text.matchAll(termPattern(q)!)].map((m) => m[0]);

  it('matches at word starts through the end of the word, any case', () => {
    expect(words('lantern', 'Lanterns, lanternmakers and a lantern. Not: kerosenelantern')).toEqual([
      'Lanterns',
      'lanternmakers',
      'lantern',
    ]);
  });
  it('stems simply, so a plural query finds the singular', () => {
    expect(words('pools', 'one pool, two pools')).toEqual(['pool', 'pools']);
  });
  it('treats regex characters in the query as text', () => {
    expect(termPattern('(.*)')).toBeNull(); // no words in it at all
    expect(words('tide.* c++ [x]', 'tide tidex t.de c')).toEqual(['tide', 'tidex']); // only "tide" is a word worth matching
  });
  it('is null when there is nothing to match', () => {
    expect(termPattern('')).toBeNull();
    expect(termPattern('the')).toBeNull();
  });
});

describe('makeSnippet', () => {
  const long =
    'Start of the page. ' +
    'Filler words go here to push things along. '.repeat(6) +
    'The anemones are the colour of plums. ' +
    'More filler words after the match keep going for a while. '.repeat(6);

  it('cuts about 80 characters either side of the first match, at word boundaries, with ellipses', () => {
    const s = makeSnippet(long, 'anemone');
    expect(s.startsWith('…')).toBe(true);
    expect(s.endsWith('…')).toBe(true);
    expect(s).toContain('anemones are the colour of plums');
    expect(s.length).toBeLessThanOrEqual(80 * 2 + 'anemones'.length + 4);
    expect(s).toMatch(/^…\S/); // starts on a whole word, not mid-space
  });
  it('gives the opening when only the title matched', () => {
    const s = makeSnippet(long, 'zebra');
    expect(s.startsWith('Start of the page.')).toBe(true);
    expect(s.endsWith('…')).toBe(true);
  });
  it('returns short text whole', () => {
    expect(makeSnippet('  A short   page about tide pools. ', 'tide')).toBe('A short page about tide pools.');
  });
  it('handles a match at the very start or end', () => {
    expect(makeSnippet('Tides ' + 'x '.repeat(100), 'tide').startsWith('Tides')).toBe(true);
    expect(makeSnippet('y '.repeat(100) + 'tides', 'tide').endsWith('tides')).toBe(true);
  });
});

describe('highlightParts', () => {
  it('splits text into plain and matching parts that join back to the original', () => {
    const text = 'Lanterns by the harbour; a lantern-maker’s shop.';
    const parts = highlightParts(text, 'lantern harbour');
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Lanterns', 'harbour', 'lantern']);
  });
  it('never turns text into markup: matches are just text', () => {
    const parts = highlightParts('<b>tide</b> & <script>', 'tide');
    expect(parts).toEqual([
      { text: '<b>', match: false },
      { text: 'tide', match: true },
      { text: '</b> & <script>', match: false },
    ]);
  });
  it('returns the text unmarked when the query has no words', () => {
    expect(highlightParts('tide', 'the')).toEqual([{ text: 'tide', match: false }]);
    expect(highlightParts('', 'tide')).toEqual([]);
  });
});
