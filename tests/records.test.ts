import { describe, expect, it } from 'vitest';
import { fmtTime, rankInto, type RecordEntry } from '../src/game/store';

const e = (craftId: string, time: number): RecordEntry => ({ craftId, name: craftId, color: '', time, at: 0, bot: false });

describe('top 10', () => {
  it('keeps the ten fastest, sorted, and reports the rank', () => {
    let list: RecordEntry[] = [];
    for (let i = 0; i < 12; i++) list = rankInto(list, e(`c${i}`, 60 - i)).list;
    expect(list).toHaveLength(10);
    expect(list[0].time).toBe(49);
    expect(rankInto(list, e('x', 49.5)).rank).toBe(2);
    expect(rankInto(list, e('slow', 99)).rank).toBeNull();
  });

  it('does not list the same run twice, but does list an improved one', () => {
    const { list } = rankInto([], e('a', 50));
    expect(rankInto(list, e('a', 50.001)).list).toHaveLength(1);
    expect(rankInto(list, e('a', 48)).list).toHaveLength(2);
  });

  it('formats times', () => {
    expect(fmtTime(64.4)).toBe('1:04.40');
    expect(fmtTime(8.6)).toBe('0:08.60');
  });
});
