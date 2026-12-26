import { describe, expect, it } from 'vitest';
import shuffle from 'lodash-es/shuffle';
import type { SortState } from '../sort';
import { getCurrentItem, getSortItems, initSort, step } from '../sort';
import {
  calculateMaxTopComparisons,
  extendTopSort,
  getUnrankedTopItems,
  initTopSort
} from '../top-sort';

const createNumberArray = (n: number) => [...Array(n).keys()];
const scoreByThree = (i: number) => Math.floor(i / 3);

const runSort = (initial: SortState<number>, score: (item: number) => number) => {
  let state = initial;
  let comparisons = 0;
  while (state.status !== 'end') {
    const current = getCurrentItem(state);
    const left = score(current!.left![0]);
    const right = score(current!.right![0]);
    state = step(left === right ? 'tie' : left < right ? 'left' : 'right', state);
    comparisons++;
  }
  return { state, comparisons };
};

describe('Top sort', () => {
  it('ranks exactly the top items of a shuffled list', () => {
    const { state } = runSort(initTopSort(shuffle(createNumberArray(100)), 10), (i) => i);
    expect(state.arr).toEqual(createNumberArray(10).map((i) => [i]));
    expect(getUnrankedTopItems(state).sort((a, b) => a - b)).toEqual(
      createNumberArray(100).slice(10)
    );
    expect(getSortItems(state)).toHaveLength(100);
  });

  it('needs far fewer comparisons than a full sort', () => {
    const items = shuffle(createNumberArray(200));
    const top = runSort(initTopSort(items, 10), (i) => i).comparisons;
    const full = runSort(initSort(items), (i) => i).comparisons;
    expect(top).toBeLessThanOrEqual(calculateMaxTopComparisons(200, 10));
    expect(top * 3).toBeLessThan(full);
  });

  it('keeps tied items in one group', () => {
    const { state } = runSort(initTopSort(shuffle(createNumberArray(30)), 5), scoreByThree);
    expect(state.arr.map((group) => group.map(scoreByThree))).toEqual([
      [0, 0, 0],
      [1, 1, 1]
    ]);
  });

  it('ranks more items after extending a finished sort', () => {
    const { state } = runSort(initTopSort(shuffle(createNumberArray(50)), 10), (i) => i);
    const extended = runSort(extendTopSort(state, 10), (i) => i).state;
    expect(extended.arr).toEqual(createNumberArray(20).map((i) => [i]));
  });

  it('ends immediately for lists smaller than two', () => {
    expect(initTopSort([7], 10)).toMatchObject({ arr: [[7]], status: 'end' });
    expect(initTopSort([], 10)).toMatchObject({ arr: [], status: 'end' });
  });
});
