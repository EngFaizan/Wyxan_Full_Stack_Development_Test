import { describe, expect, it } from 'vitest';
import { buildSrcDoc } from './PageFrame';

const NONCE = 'abc123';
const doc = buildSrcDoc('<p>hello</p>', NONCE);
const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(doc)?.[1] ?? '';

describe('buildSrcDoc', () => {
  it('puts the CSP meta in <head> before the author content', () => {
    expect(doc.indexOf('Content-Security-Policy')).toBeGreaterThan(-1);
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('<body>'));
    expect(doc.indexOf('<body><p>hello</p>')).toBeGreaterThan(doc.indexOf('</head>'));
  });

  it('blocks all network and every script but the nonced bridge', () => {
    const directives = Object.fromEntries(
      csp.split(';').map((d) => {
        const [name, ...values] = d.trim().split(/\s+/);
        return [name, values.join(' ')];
      }),
    );
    expect(directives['default-src']).toBe("'none'");
    expect(directives['script-src']).toBe(`'nonce-${NONCE}'`);
    expect(directives['style-src']).toBe("'unsafe-inline'"); // inline only: no external CSS
    expect(directives['form-action']).toBe("'none'");
    expect(directives['base-uri']).toBe("'none'");
    expect(csp).not.toMatch(/unsafe-eval|\*|https?:/);
  });

  it('only the bridge script carries the nonce', () => {
    expect(doc.match(/<script\b/g)).toHaveLength(1);
    expect(doc).toContain(`<script nonce="${NONCE}">`);
    expect(doc.lastIndexOf('<script')).toBeGreaterThan(doc.indexOf('<p>hello</p>'));
  });

  it('a script that slipped past the sanitiser gets no nonce', () => {
    const leaked = buildSrcDoc('<script>alert(1)</script>', NONCE);
    expect(leaked).toContain('<script>alert(1)</script>'); // present, but CSP will refuse it
    expect(leaked.match(/<script nonce=/g)).toHaveLength(1);
  });
});
