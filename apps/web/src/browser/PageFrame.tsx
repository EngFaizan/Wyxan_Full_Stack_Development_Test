'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeAddress } from '@sw/shared';

/*
 * Containment line #2 (client). Line #1 is the server's allow-list sanitiser;
 * this frame assumes line #1 failed and still keeps the page in its box.
 *
 *   sandbox="allow-scripts", no allow-same-origin
 *       The page gets an opaque origin: it cannot read or change our DOM,
 *       cookies or storage, or call our API as the viewer.
 *   no allow-top-navigation / allow-popups / allow-forms / allow-modals
 *       It cannot redirect the tab, open windows, submit forms, or alert().
 *   CSP meta, script-src 'nonce-…'
 *       Only our bridge script runs, even if a <script> got past line #1.
 *   CSP default-src 'none'
 *       No network: no external CSS, fonts, images, frames or beacons.
 *   parent checks event.source, and re-validates every address
 *       Other frames or windows cannot fake navigation; the page cannot
 *       send us anywhere that is not a .zz address.
 *   a second load of the frame = the page navigated itself
 *       Our document loads once. Anything after that (a meta refresh or link
 *       that slipped past line #1) means the frame left our document, so we
 *       take the frame down instead of showing whatever it reached.
 *   auto height, no inner scrolling
 *       Scroll belongs to the browser page, so it can be saved and restored,
 *       and author overlays (position:fixed) stay inside the box.
 *
 * Cost to authors: no JavaScript, no forms, no images or external CSS/fonts,
 * links only to .zz addresses, and their CSS styles only their own box.
 */

const MIN_HEIGHT = 200;
const MAX_HEIGHT = 50_000;

// Runs inside the frame. Kept tiny: it only reports clicks on links, Alt+arrows and height.
const BRIDGE = `(() => {
  const post = (m) => parent.postMessage(m, '*');
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    const address = a.getAttribute('data-addr');
    if (address) post({ type: 'navigate', address });
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    post({ type: 'key', key: e.key });
  });
  // Measure the body, not documentElement.scrollHeight: that is never less than
  // the frame's own height, so the frame could grow but never shrink back.
  const send = () => {
    const b = document.body;
    const bottom = b.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(b).marginBottom) || 0);
    post({ type: 'height', h: Math.ceil(bottom) });
  };
  const ro = new ResizeObserver(send);
  ro.observe(document.documentElement);
  ro.observe(document.body);
  addEventListener('load', send);
  send();
})();`;

export function buildSrcDoc(safeHtml: string, nonce: string): string {
  const csp =
    `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; ` +
    `form-action 'none'; base-uri 'none'`;
  // The CSP meta comes first in <head>, before any author content can appear.
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>html,body{overflow:hidden}html body{height:auto!important;min-height:0!important}body{margin:0;padding:24px 32px;font-family:Georgia,serif;line-height:1.6;color:#1f2937}a{color:#0369a1}.dead-link{color:#9ca3af;text-decoration:line-through}</style>
</head><body>${safeHtml}<script nonce="${nonce}">${BRIDGE}</script></body></html>`;
}

const newNonce = () => crypto.randomUUID().replace(/-/g, '');

type Props = {
  html: string; // sanitised by the server (line #1)
  title: string;
  onNavigate: (address: string) => void;
  onHeight?: (h: number) => void;
  onKey?: (direction: 'back' | 'forward') => void;
};

export function PageFrame({ html, title, onNavigate, onHeight, onKey }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(MIN_HEIGHT);
  // A fresh nonce for every document, so a page can never learn one in advance.
  const srcDoc = useMemo(() => buildSrcDoc(html, newNonce()), [html]);
  const loads = useRef<{ doc: string; n: number }>({ doc: '', n: 0 });
  const [escaped, setEscaped] = useState<string | null>(null); // the srcDoc that navigated away

  const onLoad = () => {
    const seen = loads.current;
    loads.current = seen.doc === srcDoc ? { doc: srcDoc, n: seen.n + 1 } : { doc: srcDoc, n: 1 };
    if (loads.current.n > 1) setEscaped(srcDoc);
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return; // only OUR frame
      const d: unknown = e.data;
      if (!d || typeof d !== 'object') return;
      const m = d as { type?: unknown; address?: unknown; h?: unknown; key?: unknown };
      if (m.type === 'navigate' && typeof m.address === 'string') {
        const address = normalizeAddress(m.address); // re-validate, never trust
        if (address) onNavigate(address);
      } else if (m.type === 'height' && typeof m.h === 'number' && Number.isFinite(m.h)) {
        const h = Math.min(Math.max(Math.ceil(m.h), MIN_HEIGHT), MAX_HEIGHT); // clamp
        setHeight(h);
        onHeight?.(h);
      } else if (m.type === 'key') {
        if (m.key === 'ArrowLeft') onKey?.('back');
        else if (m.key === 'ArrowRight') onKey?.('forward');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onNavigate, onHeight, onKey]);

  if (escaped === srcDoc) {
    return (
      <p role="alert" className="m-8 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-900">
        This page tried to navigate away inside its frame, so it was stopped.
      </p>
    );
  }

  return (
    <iframe
      ref={ref}
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={srcDoc}
      onLoad={onLoad}
      style={{ width: '100%', height, border: 0, display: 'block' }}
    />
  );
}
