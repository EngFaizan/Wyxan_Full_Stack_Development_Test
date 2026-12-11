import { describe, expect, it } from 'vitest';
import type { HistoryItemDto } from '@sw/shared';
import { groupByDay, timeOf } from './historyDays';

const item = (id: string, at: string): HistoryItemDto => ({ id, address: 'a.zz', title: 'A', via: 'link', at, found: true });

describe('groupByDay', () => {
  const items = [
    item('1', '2026-11-03T00:30:00Z'),
    item('2', '2026-11-02T23:50:00Z'),
    item('3', '2026-11-02T09:00:00Z'),
  ];

  it('groups newest-first items by calendar day, keeping order', () => {
    const days = groupByDay(items, 'UTC');
    expect(days.map((d) => [d.day, d.items.map((i) => i.id)])).toEqual([
      ['2026-11-03', ['1']],
      ['2026-11-02', ['2', '3']],
    ]);
    expect(days[1].label).toBe('Monday, 2 November 2026');
  });

  it('uses the viewer’s time zone for where a day starts', () => {
    // In Karachi (UTC+5) 23:50 UTC on the 2nd is already the 3rd.
    const days = groupByDay(items, 'Asia/Karachi');
    expect(days.map((d) => [d.day, d.items.map((i) => i.id)])).toEqual([
      ['2026-11-03', ['1', '2']],
      ['2026-11-02', ['3']],
    ]);
  });

  it('handles nothing', () => {
    expect(groupByDay([], 'UTC')).toEqual([]);
  });

  it('formats times as HH:MM in the zone', () => {
    expect(timeOf('2026-11-02T09:05:00Z', 'UTC')).toBe('09:05');
    expect(timeOf('2026-11-02T09:05:00Z', 'Asia/Karachi')).toBe('14:05');
  });
});
