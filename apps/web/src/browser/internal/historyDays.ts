import type { HistoryItemDto } from '@sw/shared';

export type HistoryDay = { day: string; label: string; items: HistoryItemDto[] };

/**
 * Groups newest-first history into days, in the viewer's time zone (or the one
 * given). Items keep their order; days appear in the order first seen, which
 * for newest-first input is newest day first.
 */
export function groupByDay(items: readonly HistoryItemDto[], timeZone?: string): HistoryDay[] {
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const days: HistoryDay[] = [];
  for (const item of items) {
    const at = new Date(item.at);
    const day = dayKey.format(at); // 2026-11-02
    const last = days.at(-1);
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, label: dayLabel.format(at), items: [item] });
  }
  return days;
}

export function timeOf(at: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(at));
}
