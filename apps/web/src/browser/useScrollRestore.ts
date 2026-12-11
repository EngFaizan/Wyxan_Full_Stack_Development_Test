'use client';

import { useEffect, useRef, type RefObject } from 'react';

const GIVE_UP_AFTER_MS = 5000;

/**
 * Puts the window back at `y` when an entry is shown again.
 *
 * The page is not tall enough at first: the frame starts small and grows when
 * its height message arrives, and internal pages may still be loading. A
 * scrollTo before then clamps short. So we watch the document grow and scroll
 * as far as it allows each time, until `y` is reachable. We stop as soon as
 * the person scrolls or types themselves, and after a few seconds at most.
 *
 * Returns whether a restore is still under way: until it finishes, the
 * window is not yet where the page was left, so leaving now (a link, Back, a
 * reload) must keep the saved spot rather than save wherever the window is.
 */
export function useScrollRestore(entryKey: string, y: number): RefObject<boolean> {
  const pending = useRef(false);
  useEffect(() => {
    // We restore scroll ourselves; the real browser's own restoring would fight us.
    window.history.scrollRestoration = 'manual';
  }, []);

  useEffect(() => {
    if (y <= 0) {
      pending.current = false;
      window.scrollTo(0, 0);
      return;
    }
    let done = false;
    pending.current = true;
    const attempt = () => {
      if (done) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.min(y, Math.max(0, max)));
      if (max >= y) finish();
    };
    const ro = new ResizeObserver(attempt);
    const takeOver = () => finish(); // the person is scrolling: leave them be
    const timer = window.setTimeout(() => finish(), GIVE_UP_AFTER_MS);
    function finish() {
      if (done) return;
      done = true;
      pending.current = false;
      ro.disconnect();
      window.clearTimeout(timer);
      for (const ev of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(ev, takeOver);
    }
    ro.observe(document.body);
    for (const ev of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(ev, takeOver, { passive: true });
    attempt();
    return finish;
    // y is where this entry was left; it only changes when we leave it again.
  }, [entryKey, y]);

  return pending;
}
