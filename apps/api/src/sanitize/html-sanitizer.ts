/**
 * Containment line #1 (server): every page anyone publishes goes through
 * sanitizePage() before it is stored as safeHtml, and only safeHtml is ever
 * served. Line #2 is the sandboxed iframe with a CSP in the browser (step 11);
 * either line alone should hold.
 *
 * It is an allow-list: anything not named below is dropped.
 *
 * What it costs authors:
 *  - No scripts, event handlers (on*), forms, embeds, frames, images, SVG,
 *    <base>, <meta> or <link>: pages are text, structure and CSS only.
 *  - Links only reach small-web addresses (name.zz). Any other href
 *    (http:, javascript:, data:, mailto:, #anchors, about:) becomes inert text.
 *    href is always rewritten to "#" and the target lives in data-addr, so a
 *    link cannot navigate anything by itself; the browser follows data-addr.
 *  - target, rel and every other link attribute is dropped.
 *  - CSS stays (<style> and style=""), because it cannot run code. Any
 *    network it could cause (url(), @import) is blocked by the CSP in line #2.
 */
import sanitizeHtml from 'sanitize-html';
import { normalizeAddress } from '@sw/shared';

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
  'em', 'strong', 'b', 'i', 'u', 's', 'small', 'mark', 'sub', 'sup',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'div', 'span', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside',
  'hr', 'br', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'style',
];

/** Tags that start a new line of text, so their words never run together in `text`. */
const BLOCK_TAG_RE =
  /<\/?(?:h[1-6]|p|ul|ol|li|blockquote|pre|table|thead|tbody|tfoot|tr|th|td|caption|div|section|article|header|footer|nav|main|aside|hr|br|dl|dt|dd|figure|figcaption)\b[^>]*>/gi;

const MAX_TITLE_LENGTH = 200;

export interface SanitizedPage {
  /** The only HTML that is ever served. */
  safeHtml: string;
  /** Plain text of the page, for search and previews. */
  text: string;
  /** Distinct normalised addresses the page links to, in order, including ones that do not exist. */
  links: string[];
  /** From <title>, else the first heading; null if the page has neither. */
  title: string | null;
}

export function sanitizePage(raw: string): SanitizedPage {
  const links: string[] = [];

  const safeHtml = sanitizeHtml(raw, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': ['style', 'class', 'id', 'title'],
      a: ['href', 'data-addr'], // href is only ever "#" (see transformTags)
    },
    // Only to permit <style>. sanitize-html warns because CSS is not inert in
    // a normal page; here it only ever renders inside the sandboxed iframe.
    allowVulnerableTags: true,
    // Dropped tags normally leave their text behind; these leave nothing.
    // <title> is read separately (extractTitle) and must not repeat as body text.
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'title'],
    transformTags: {
      a: (_tagName, attribs): sanitizeHtml.Tag => {
        const addr = attribs.href ? normalizeAddress(attribs.href) : null;
        if (!addr) return { tagName: 'span', attribs: { class: 'dead-link' } };
        links.push(addr);
        return { tagName: 'a', attribs: { 'data-addr': addr, href: '#' } };
      },
    },
    // on* handlers are never in allowedAttributes, so they are always dropped.
  });

  return {
    safeHtml,
    text: toText(safeHtml),
    links: [...new Set(links)],
    title: extractTitle(raw) ?? firstHeading(safeHtml),
  };
}

/** Plain text of some HTML: tags and CSS removed, entities decoded, whitespace collapsed. */
function toText(html: string): string {
  const spaced = html.replace(BLOCK_TAG_RE, ' $& ');
  const stripped = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} }); // drops <style> contents too
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim();
}

function extractTitle(raw: string): string | null {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(raw);
  return m ? cleanTitle(m[1]) : null;
}

function firstHeading(safeHtml: string): string | null {
  const m = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/i.exec(safeHtml);
  return m ? cleanTitle(m[2]) : null;
}

function cleanTitle(html: string): string | null {
  const t = toText(html).slice(0, MAX_TITLE_LENGTH).trim();
  return t || null;
}

/** sanitize-html escapes text as &amp; &lt; &gt; &quot;; turn those (and numeric forms) back into characters. */
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_m, d: string) => safeCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => safeCodePoint(parseInt(h, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function safeCodePoint(n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}
