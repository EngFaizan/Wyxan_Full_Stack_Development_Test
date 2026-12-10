import { describe, expect, it } from 'vitest';
import { sanitizePage } from './html-sanitizer.js';

const safe = (raw: string) => sanitizePage(raw).safeHtml;

/**
 * Nothing that can run code, load anything or navigate may survive, whatever the payload.
 * Checks the markup only: text inside <style> (where sanitize-html escapes "<" as \3c) and
 * inside quoted attribute values (escaped as &lt;) is inert, so it is removed before matching.
 */
function expectInert(output: string) {
  expect(output).not.toMatch(/<\/style\s*>[\s\S]*<\/style/i); // nothing escaped a style block
  expect(output).not.toMatch(/="[^"]*</); // attribute values never hold a raw "<"
  const html = output.replace(/(<style\b[^>]*>)[\s\S]*?(<\/style\s*>)/gi, '$1$2').replace(/="[^"]*"/g, '=""');
  expect(html).not.toMatch(/<\s*(script|iframe|object|embed|form|input|button|base|meta|link|img|svg|math|frame|frameset|template|noscript|textarea|select|video|audio|source|portal)\b/i);
  expect(html).not.toMatch(/\son\w+\s*=/i); // event handlers
  expect(html).not.toMatch(/javascript:|vbscript:|data:/i);
  expect(html).not.toMatch(/\s(src|action|formaction|srcdoc|target|xlink:href|http-equiv)\s*=/i);
  expect(output).not.toMatch(/href=(?!"#")/); // the only href left is "#"
}

describe('sanitizePage: the guide\'s hostile payloads', () => {
  it('removes <script>', () => {
    const out = safe('<p>hi</p><script>alert(1)</script>');
    expect(out).toBe('<p>hi</p>');
  });

  it('removes <img> with onerror', () => {
    expect(safe('<img src=x onerror=alert(1)>')).toBe('');
  });

  it('turns a javascript: link into inert text', () => {
    expect(safe('<a href="javascript:alert(1)">x</a>')).toBe('<span class="dead-link">x</span>');
  });

  it('removes <base>', () => {
    expect(safe('<base href="http://evil"><p>a</p>')).toBe('<p>a</p>');
  });

  it('removes <meta http-equiv=refresh>', () => {
    expect(safe('<meta http-equiv=refresh content=0;url=http://evil><p>a</p>')).toBe('<p>a</p>');
  });

  it('removes <form> and its inputs', () => {
    expect(safe('<form action=//evil><input></form>')).toBe('');
  });

  it('removes <iframe>', () => {
    expect(safe('<iframe src=//evil></iframe>')).toBe('');
  });

  it('rewrites a small-web link to data-addr with href="#" and drops target', () => {
    expect(safe('<a href="TidePool.zz" target=_top>tides</a>')).toBe(
      '<a data-addr="tidepool.zz" href="#">tides</a>',
    );
  });

  it('removes <svg onload>', () => {
    expect(safe('<svg onload=alert(1)>')).toBe('');
  });
});

describe('sanitizePage: other ways out', () => {
  it.each([
    ['uppercase script', '<SCRIPT>alert(1)</SCRIPT>'],
    ['script inside svg', '<svg><script>alert(1)</script></svg>'],
    ['handler on an allowed tag', '<p onclick="alert(1)" onmouseover=alert(2)>x</p>'],
    ['style breakout', '<style>p{}</style><script>alert(1)</script></style>'],
    ['script hidden in a style close', '<style></style ><script>alert(1)</script>'],
    ['tab inside javascript:', '<a href="jav&#x09;ascript:alert(1)">x</a>'],
    ['entity-encoded javascript:', '<a href="&#106;avascript:alert(1)">x</a>'],
    ['leading space javascript:', '<a href=" javascript:alert(1)">x</a>'],
    ['data: URL link', '<a href="data:text/html,<script>alert(1)</script>">x</a>'],
    ['object/embed', '<object data="x"></object><embed src="x">'],
    ['stylesheet link', '<link rel="stylesheet" href="http://evil/x.css">'],
    ['math/mXSS', '<math><mi><style><img src=x onerror=alert(1)></style></mi></math>'],
    ['template', '<template><script>alert(1)</script></template>'],
    ['noscript', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>'],
    ['button formaction', '<button formaction="javascript:alert(1)">x</button>'],
    ['srcdoc iframe', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ['comment trick', '<!--<script>alert(1)</script>--><p>a</p>'],
    ['attribute on data-addr span', '<span data-addr="evil.zz" onclick="x()">x</span>'],
    ['forged data-addr on a link', '<a href="javascript:x()" data-addr="tidepool.zz">x</a>'],
  ])('contains %s', (_name, payload) => {
    expectInert(safe(payload));
  });

  it('the inertness check itself catches unsanitised payloads', () => {
    for (const bad of [
      '<script>alert(1)</script>',
      '<p onclick="x()">x</p>',
      '<a href="javascript:x()">x</a>',
      '<a href="http://evil">x</a>',
      '<style></style><img src=x>',
      '<p title="a<b">x</p>',
    ]) {
      expect(() => expectInert(bad)).toThrow();
    }
  });

  it('never lets an author set data-addr directly', () => {
    expect(safe('<a href="javascript:x()" data-addr="tidepool.zz">x</a>')).toBe('<span class="dead-link">x</span>');
    expect(safe('<span data-addr="tidepool.zz">x</span>')).toBe('<span>x</span>');
  });

  it('makes non small-web links inert: http, mailto, anchors, about:', () => {
    for (const href of ['http://evil.com', 'mailto:a@b.c', '#top', 'about:history', '', 'tidepool.com']) {
      expect(safe(`<a href="${href}">x</a>`)).toBe('<span class="dead-link">x</span>');
    }
    expect(safe('<a>no href</a>')).toBe('<span class="dead-link">no href</span>');
  });
});

describe('sanitizePage: what authors keep', () => {
  it('keeps structure, classes, inline style and <style>', () => {
    const raw = '<style>h1{color:teal}</style><article class="x" id="top"><h1 style="font-size:2em">T</h1><p><em>a</em> <strong>b</strong></p><ul><li>c</li></ul></article>';
    expect(safe(raw)).toBe(raw);
  });

  it('keeps links to addresses that do not exist (they lead to "No such address")', () => {
    expect(sanitizePage('<a href="lighthouse.zz">lost</a>').links).toEqual(['lighthouse.zz']);
  });
});

describe('sanitizePage: outputs', () => {
  it('returns safeHtml, text, links and title', () => {
    const page = sanitizePage(
      '<title>Tide &amp; Pool</title><h1>Rock pools</h1><p>Low tide at <a href="small://Harbourlights.zz/">the harbour</a>.</p>',
    );
    expect(Object.keys(page).sort()).toEqual(['links', 'safeHtml', 'text', 'title']);
    expect(page.title).toBe('Tide & Pool');
    expect(page.links).toEqual(['harbourlights.zz']);
    expect(page.text).toBe('Rock pools Low tide at the harbour.');
    expect(page.safeHtml).not.toContain('<title');
  });

  it('keeps words in separate blocks apart and leaves CSS out of the text', () => {
    const { text } = sanitizePage('<style>p{color:red}</style><h2>Bread</h2><p>Oven</p><ul><li>salt</li><li>flour</li></ul>x<br>y');
    expect(text).toBe('Bread Oven salt flour x y');
  });

  it('decodes entities in the text', () => {
    expect(sanitizePage('<p>fish &amp; chips &lt;3 &quot;yes&quot; caf&eacute;</p>').text).toBe('fish & chips <3 "yes" café');
  });

  it('dedupes links but keeps their order', () => {
    const { links } = sanitizePage('<a href="b.zz">1</a><a href="a.zz">2</a><a href="B.zz/">3</a><a href="http://x">4</a>');
    expect(links).toEqual(['b.zz', 'a.zz']);
  });

  it('takes the title from <title>, else the first heading, else null', () => {
    expect(sanitizePage('<h2>Second <em>level</em></h2><h1>First</h1>').title).toBe('Second level');
    expect(sanitizePage('<p>no heading</p>').title).toBeNull();
    expect(sanitizePage('<title>  </title><h1>Fallback</h1>').title).toBe('Fallback');
    expect(sanitizePage(`<title>${'x'.repeat(500)}</title>`).title).toHaveLength(200);
  });

  it('never puts markup in the title', () => {
    expect(sanitizePage('<title><script>alert(1)</script>Hi</title>').title).toBe('Hi');
  });
});
