import type { TopSortState } from './top-sort';
import {
  calculateMaxTopComparisons,
  getCurrentTopItem,
  getUnrankedTopItems,
  stepTop
} from './top-sort';
import type { SortSessionContext } from '~/types/global-ranking';

export interface SortState<I> {
  arr: I[][];
  currentSize: number;
  leftStart: number;
  status?: 'done' | 'waiting' | 'end';
  mergeState?: MergeState<I>;
  ties?: I[][];
  preservedOrder?: I[][];
  context?: SortSessionContext;
  top?: TopSortState<I>;
}
interface MergeState<I> {
  start: number;
  mid: number;
  end: number;
  leftArr?: I[][];
  rightArr?: I[][];
  leftArrIdx?: number;
  rightArrIdx?: number;
  arrIdx?: number;
}

export const calculateMaxComparisons = (n: number): number => {
  if (n <= 1) return 0;
  let max = 0;
  for (let currentSize = 1; currentSize <= n - 1; currentSize *= 2) {
    for (let leftStart = 0; leftStart < n - 1; leftStart += 2 * currentSize) {
      const mid = Math.min(leftStart + currentSize - 1, n - 1);
      const end = Math.min(leftStart + 2 * currentSize - 1, n - 1);
      const n1 = mid - leftStart + 1;
      const n2 = end - mid;
      max += n1 + n2 - 1;
    }
  }
  return max;
};

export const isSortState = (value: unknown): value is SortState<string | number> =>
  !!value &&
  typeof value === 'object' &&
  Array.isArray((value as SortState<unknown>).arr) &&
  (value as SortState<unknown>).arr.every((group) => Array.isArray(group));

export const getSortItems = <I>(state: SortState<I>): I[] => [
  ...new Set([
    ...state.arr.flat(),
    ...getUnrankedTopItems(state),
    ...(state.mergeState?.leftArr?.flat() ?? []),
    ...(state.mergeState?.rightArr?.flat() ?? [])
  ])
];

export const isAwaitingChoice = <I>(state: SortState<I>) =>
  state.top ? state.top.pending !== undefined : !!state.mergeState;

export const getMaxComparisons = <I>(state: SortState<I> | undefined, itemCount: number) =>
  state?.top
    ? calculateMaxTopComparisons(getSortItems(state).length, state.top.limit)
    : calculateMaxComparisons(state?.arr.length ?? itemCount);

export const estimateComparisonsMade = <I>(state: SortState<I>): number => {
  if (state.top) return state.top.comparisons;
  const { currentSize, leftStart, mergeState, arr } = state;
  const n = arr.length;
  let count = 0;

  for (let size = 1; size < currentSize; size *= 2) {
    for (let ls = 0; ls < n - 1; ls += 2 * size) {
      const mid = Math.min(ls + size - 1, n - 1);
      const end = Math.min(ls + 2 * size - 1, n - 1);
      const n1 = mid - ls + 1;
      const n2 = end - mid;
      count += n1 + n2 - 1;
    }
  }

  for (let ls = 0; ls < leftStart; ls += 2 * currentSize) {
    const mid = Math.min(ls + currentSize - 1, n - 1);
    const end = Math.min(ls + 2 * currentSize - 1, n - 1);
    const n1 = mid - ls + 1;
    const n2 = end - mid;
    count += n1 + n2 - 1;
  }

  count += (mergeState?.leftArrIdx ?? 0) + (mergeState?.rightArrIdx ?? 0);

  return count;
};

export const initSort = <I>(arr: I[]): SortState<I> => {
  return mergeSort({
    arr: arr.map((a) => [a]),
    currentSize: 1,
    leftStart: 0,
    status: arr.length === 1 ? 'end' : 'waiting'
  });
};

export const mergeSort = <I>(state: SortState<I>): SortState<I> => {
  const { arr, status } = state;
  let { currentSize, leftStart } = state;
  let currentStepDone = status === 'done';
  const n = arr.length;

  // console.log('MERGESORT', n, currentSize, leftStart);
  for (; currentSize <= n - 1; currentSize = 2 * currentSize, leftStart = 0) {
    // console.log('CURRENT SIZE', currentSize, leftStart, n - 1);
    for (; leftStart < n - 1; leftStart += 2 * currentSize) {
      // Find ending point of left
      // subarray. mid+1 is starting
      // point of right

      // Merge Subarrays arr[left_start...mid]
      // & arr[mid+1...right_end]
      if (currentStepDone) {
        currentStepDone = false;
        continue;
      }

      const mid = Math.min(leftStart + currentSize - 1, n - 1);

      const end = Math.min(leftStart + 2 * currentSize - 1, n - 1);

      const res = merge({
        arr,
        currentSize,
        leftStart,
        mergeState: {
          start: leftStart,
          mid,
          end
        },
        preservedOrder: state.preservedOrder
      });
      if (res.status !== 'done') {
        return res;
      }
    }
  }

  return {
    arr,
    currentSize: arr.length,
    leftStart: 0,
    status: 'end',
    preservedOrder: state.preservedOrder
  };
};

export const merge = <I>(state: SortState<I>): SortState<I> => {
  const { arr, currentSize, leftStart, mergeState } = state;
  if (!mergeState) return state;
  const { start, mid, end } = mergeState;
  let { leftArrIdx = 0, rightArrIdx = 0, arrIdx = start, leftArr, rightArr } = mergeState;

  const n1 = mid - start + 1;
  const n2 = end - mid;
  const oldRank = new Map(
    (state.preservedOrder ?? []).flatMap((group, rank) =>
      group.map((item) => [item, rank] as const)
    )
  );

  if (!leftArr || !rightArr) {
    // console.log('Init Merge', 'start', start, 'mid', mid, 'end', end);
    /* create temp arrays */
    leftArr = Array(n1).fill(0);
    rightArr = Array(n2).fill(0);

    /*
     * Copy data to temp arrays L and R
     */
    for (leftArrIdx = 0; leftArrIdx < n1; leftArrIdx++)
      leftArr[leftArrIdx] = arr[start + leftArrIdx];
    for (rightArrIdx = 0; rightArrIdx < n2; rightArrIdx++)
      rightArr[rightArrIdx] = arr[mid + 1 + rightArrIdx];

    /*
     * Merge the temp arrays back into arr[l..r]
     */
    leftArrIdx = 0;
    rightArrIdx = 0;
    arrIdx = start;
  }

  while (leftArrIdx < n1 && rightArrIdx < n2) {
    if (rightArr[rightArrIdx].length === 0) {
      arr[arrIdx] = rightArr[rightArrIdx];
      rightArrIdx++;
      arrIdx++;
    } else if (leftArr[leftArrIdx].length === 0) {
      arr[arrIdx] = leftArr[leftArrIdx];
      leftArrIdx++;
      arrIdx++;
    } else {
      const left = leftArr[leftArrIdx];
      const right = rightArr[rightArrIdx];
      const leftRank = left.map((item) => oldRank.get(item)).find((rank) => rank !== undefined);
      const rightRank = right.map((item) => oldRank.get(item)).find((rank) => rank !== undefined);
      if (leftRank !== undefined && rightRank !== undefined) {
        if (leftRank === rightRank) {
          arr[arrIdx] = [...left, ...right];
          rightArr[rightArrIdx] = [];
          leftArrIdx++;
        } else if (leftRank < rightRank) {
          arr[arrIdx] = left;
          leftArrIdx++;
        } else {
          arr[arrIdx] = right;
          rightArrIdx++;
        }
        arrIdx++;
        continue;
      }
      return {
        arr,
        currentSize,
        leftStart,
        mergeState: {
          start,
          mid,
          end,
          leftArr,
          leftArrIdx,
          rightArr,
          rightArrIdx,
          arrIdx
        },
        preservedOrder: state.preservedOrder
      };
    }
  }

  /*
   * Copy the remaining elements of L, if there are any
   */
  while (leftArrIdx < n1) {
    arr[arrIdx] = leftArr[leftArrIdx];
    leftArrIdx++;
    arrIdx++;
  }

  /*
   * Copy the remaining elements of R, if there are any
   */
  while (rightArrIdx < n2) {
    arr[arrIdx] = rightArr[rightArrIdx];
    rightArrIdx++;
    arrIdx++;
  }

  return {
    arr,
    currentSize,
    leftStart,
    status: 'done',
    preservedOrder: state.preservedOrder
  };
};

export const step = <I>(option: 'left' | 'right' | 'tie', state: SortState<I>): SortState<I> => {
  if (state.top) return stepTop(option, state);
  const { arr: a, currentSize, leftStart, mergeState } = state;
  const arr = [...a];
  if (!mergeState) return state;
  let { leftArrIdx, rightArrIdx, arrIdx } = mergeState;
  const { start, mid, end, leftArr, rightArr } = mergeState;

  if (
    leftArr !== undefined &&
    rightArr !== undefined &&
    leftArrIdx !== undefined &&
    rightArrIdx !== undefined &&
    arrIdx !== undefined
  ) {
    if (option === 'tie') {
      arr[arrIdx] = [...leftArr[leftArrIdx], ...rightArr[rightArrIdx]];
      rightArr[rightArrIdx] = [];
      leftArrIdx++;
    } else if (option === 'left') {
      arr[arrIdx] = leftArr[leftArrIdx];
      leftArrIdx++;
    } else {
      arr[arrIdx] = rightArr[rightArrIdx];
      rightArrIdx++;
    }

    arrIdx++;

    const nextState = merge({
      arr,
      currentSize,
      leftStart,
      mergeState: { start, mid, end, leftArrIdx, rightArrIdx, arrIdx, leftArr, rightArr },
      preservedOrder: state.preservedOrder
    });

    if (!nextState.mergeState) {
      return mergeSort(nextState);
    } else {
      return nextState;
    }
  }
  return state;
};

export const getCurrentItem = <T>(state: SortState<T>) => {
  if (state.top) return getCurrentTopItem(state);
  if (
    !state.mergeState ||
    state.mergeState.leftArrIdx === undefined ||
    state.mergeState.rightArrIdx === undefined
  )
    return undefined;
  const left = state.mergeState?.leftArr?.[state.mergeState.leftArrIdx];
  const right = state.mergeState?.rightArr?.[state.mergeState.rightArrIdx];

  return {
    left,
    right
  };
};

export const resumeSort = <I>(results: I[][]): SortState<I> => {
  const filteredResults = results.filter((r) => r.length > 0);
  if (filteredResults.length <= 1) {
    return {
      arr: results,
      currentSize: 1,
      leftStart: 0,
      status: 'end'
    };
  }

  const n = results.length;
  const mid = Math.min(0 + 1 - 1, n - 1);
  const end = Math.min(0 + 2 * 1 - 1, n - 1);

  const leftArr = [results[0]];
  const rightArr = [results[1]];

  return {
    arr: results,
    currentSize: 1,
    leftStart: 0,
    status: 'waiting',
    mergeState: {
      start: 0,
      mid,
      end,
      leftArr,
      rightArr,
      leftArrIdx: 0,
      rightArrIdx: 0,
      arrIdx: 0
    }
  };
};

export const extendSort = <I>(results: I[][], items: I[]): SortState<I> => {
  const seen = new Set<I>();
  const preservedOrder = results
    .map((group) => group.filter((item) => !seen.has(item) && !!seen.add(item)))
    .filter((group) => group.length > 0);
  const arr = preservedOrder.map((group) => [...group]);
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      arr.push([item]);
    }
  }
  return mergeSort({
    arr,
    currentSize: 1,
    leftStart: 0,
    status: arr.length <= 1 ? 'done' : 'waiting',
    preservedOrder
  });
};
