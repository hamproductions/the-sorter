import type { SortState } from './sort';

export interface TopSortState<I> {
  limit: number;
  heads: (I[] | null)[];
  pending?: number;
  comparisons: number;
}

type Heads<I> = TopSortState<I>['heads'];

export const TOP_SORT_LIMITS = [10, 20, 50] as const;

const isLeaf = <I>(heads: Heads<I>, node: number) => node >= (heads.length - 1) / 2;

const take = <I>(heads: Heads<I>, node: number): I[] => {
  const group = heads[node] ?? [];
  if (group.length > 0) heads[node] = isLeaf(heads, node) ? [] : null;
  return group;
};

const resolve = <I>(heads: Heads<I>, node: number): number | undefined => {
  if (heads[node] !== null) return undefined;
  const left = 2 * node + 1;
  const right = left + 1;
  const pending = resolve(heads, left) ?? resolve(heads, right);
  if (pending !== undefined) return pending;
  if (heads[left]?.length === 0) heads[node] = take(heads, right);
  else if (heads[right]?.length === 0) heads[node] = take(heads, left);
  else return node;
  return undefined;
};

const advance = <I>(state: SortState<I>, top: TopSortState<I>): SortState<I> => {
  const heads = [...top.heads];
  const arr = [...state.arr];
  let ranked = arr.reduce((count, group) => count + group.length, 0);
  while (ranked < top.limit && heads.length > 0) {
    const pending = resolve(heads, 0);
    if (pending !== undefined) {
      return { ...state, arr, status: 'waiting', top: { ...top, heads, pending } };
    }
    const group = take(heads, 0);
    if (group.length === 0) break;
    arr.push(group);
    ranked += group.length;
  }
  return { ...state, arr, status: 'end', top: { ...top, heads, pending: undefined } };
};

export const initTopSort = <I>(items: I[], limit: number): SortState<I> =>
  advance(
    { arr: [], currentSize: 0, leftStart: 0 },
    {
      limit,
      heads: [...Array<null>(Math.max(0, items.length - 1)).fill(null), ...items.map((i) => [i])],
      comparisons: 0
    }
  );

export const stepTop = <I>(option: 'left' | 'right' | 'tie', state: SortState<I>): SortState<I> => {
  const { top } = state;
  if (top?.pending === undefined) return state;
  const heads = [...top.heads];
  const left = 2 * top.pending + 1;
  heads[top.pending] =
    option === 'left'
      ? take(heads, left)
      : option === 'right'
        ? take(heads, left + 1)
        : [...take(heads, left), ...take(heads, left + 1)];
  return advance(state, { ...top, heads, comparisons: top.comparisons + 1 });
};

export const extendTopSort = <I>(state: SortState<I>, count: number): SortState<I> =>
  state.top ? advance(state, { ...state.top, limit: state.top.limit + count }) : state;

export const getCurrentTopItem = <I>({ top }: SortState<I>) =>
  top?.pending === undefined
    ? undefined
    : {
        left: top.heads[2 * top.pending + 1] ?? undefined,
        right: top.heads[2 * top.pending + 2] ?? undefined
      };

export const getUnrankedTopItems = <I>({ top }: SortState<I>): I[] =>
  top?.heads.flatMap((group) => group ?? []) ?? [];

export const calculateMaxTopComparisons = (itemCount: number, limit: number) =>
  itemCount <= 1
    ? 0
    : itemCount - 1 + (Math.min(limit, itemCount) - 1) * Math.ceil(Math.log2(itemCount));
