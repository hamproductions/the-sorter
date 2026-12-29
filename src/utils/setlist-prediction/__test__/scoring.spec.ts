import { describe, expect, it } from 'vitest';
import { calculateScore } from '../scoring';
import type { PerformanceSetlist, SetlistItem } from '~/types/setlist-prediction';
import setlists from '../../../../data/performance-setlists.json';

const setlist = (items: SetlistItem[], sections: PerformanceSetlist['sections'] = []) =>
  ({ id: 'setlist', performanceId: 'performance', items, sections }) as PerformanceSetlist;
const song = (songId: string, position: number, prefix = 'p') =>
  ({ id: `${prefix}-${position}`, type: 'song', songId, position }) as SetlistItem;
const talk = (position: number) =>
  ({ id: `mc-${position}`, type: 'mc', title: 'MC', position }) as SetlistItem;
const songsOf = (actual: PerformanceSetlist) =>
  actual.items
    .filter((item) => item.type === 'song')
    .map((item) => (item as { songId: string }).songId);

describe('calculateScore', () => {
  it('counts a song as exact when only talks stand between the songs', () => {
    const actual = setlist([
      song('1', 0, 'a'),
      talk(1),
      talk(2),
      song('2', 3, 'a'),
      talk(4),
      song('3', 5, 'a')
    ]);
    const score = calculateScore(setlist(['1', '2', '3'].map((id, i) => song(id, i))), actual);
    expect(score.breakdown.exactMatches).toBe(3);
    expect(score.accuracy).toBe(100);
  });

  it('does the same when the prediction has the talks', () => {
    const actual = setlist([song('1', 0, 'a'), song('2', 1, 'a')]);
    const score = calculateScore(setlist([song('1', 0), talk(1), song('2', 2)]), actual);
    expect(score.breakdown.exactMatches).toBe(2);
  });

  it('still tells a wrong place from the right one', () => {
    const actual = setlist(['1', '2', '3', '4', '5'].map((id, i) => song(id, i, 'a')));
    const score = calculateScore(
      setlist(['1', '3', '2', '4', '9'].map((id, i) => song(id, i))),
      actual
    );
    expect(score.breakdown).toMatchObject({ exactMatches: 2, closeMatches: 2, presentMatches: 0 });
  });

  it('counts an encore line as the encore part', () => {
    const actual = setlist(
      [song('1', 0, 'a'), song('2', 1, 'a')],
      [{ name: 'Encore', type: 'encore', startIndex: 1, endIndex: 1 }]
    );
    const line = { id: 'line', type: 'other', title: '━━ ENCORE ━━', position: 1 } as SetlistItem;
    const plain = calculateScore(setlist([song('1', 0), song('2', 1)]), actual);
    const withLine = calculateScore(setlist([song('1', 0), line, song('2', 2)]), actual);
    expect(plain.accuracy).toBeLessThan(100);
    expect(withLine.accuracy).toBe(100);
  });

  it('finds every song of every real setlist in its place when the prediction is perfect', () => {
    const real = Object.values(setlists as unknown as Record<string, PerformanceSetlist>);
    const missed = real.filter((actual) => {
      const ids = songsOf(actual);
      const score = calculateScore(setlist(ids.map((id, i) => song(id, i))), actual);
      return score.breakdown.exactMatches !== ids.length;
    });
    expect(real.length).toBeGreaterThan(500);
    expect(missed).toHaveLength(0);
  });
});
