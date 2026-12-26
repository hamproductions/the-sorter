import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useData } from './useData';
import { useGlobalRankingSubmission } from './useGlobalRankingSubmission';
import { useLocalStorage } from './useLocalStorage';
import { useSorter } from './useSorter';
import type { FilterType } from '~/components/sorter/CharacterFilters';
import { useToaster } from '~/context/ToasterContext';
import { getCharacterSortList } from '~/utils/character';
import { isValidFilter } from '~/utils/filter';
import { getAssetUrl } from '~/utils/assets';
import { TieToastContent } from '~/components/sorter/TieToastContent';
import { token } from 'styled-system/tokens';

export const useSortData = () => {
  const { t } = useTranslation();
  const characters = useData();
  const [seiyuu, setSeiyuu] = useLocalStorage('seiyuu-mode', false);
  const [noTieMode, setNoTieMode] = useLocalStorage('dd-mode', false);
  const [filters, setFilters] = useLocalStorage<FilterType>('filters', {
    series: [],
    school: [],
    units: []
  });
  const listToSort = useMemo(
    () => getCharacterSortList(characters, !!seiyuu, filters),
    [seiyuu, characters, filters]
  );

  const {
    init,
    left,
    right,
    state,
    comparisonsCount,
    isEstimatedCount,
    maxComparisons,
    tie,
    undo,
    progress,
    clear,
    isEnded,
    loadResumeState,
    getSnapshot,
    loadState,
    log,
    setLog,
    topLimit,
    setTopLimit,
    extendTop
  } = useSorter(
    listToSort.map((l) => l.id),
    undefined,
    {
      kind: 'character',
      mode: seiyuu ? 'seiyuu' : 'chara',
      filter: isValidFilter(filters) ? { ...filters } : null
    }
  );

  const resultContext = state?.context ?? log?.context;
  const updateList = useMemo(
    () =>
      resultContext?.kind === 'character'
        ? getCharacterSortList(
            characters,
            resultContext.mode === 'seiyuu',
            resultContext.filter as FilterType | null
          )
        : [],
    [characters, resultContext]
  );

  const globalRanking = useGlobalRankingSubmission({
    log,
    setLog,
    isEnded,
    context: {
      kind: 'character',
      mode: seiyuu ? 'seiyuu' : 'chara',
      filter: isValidFilter(filters) ? { ...filters } : null
    }
  });

  const { toast } = useToaster();

  // useEffect(() => {
  //   if (history === null) return;
  //   if (history === undefined || history.length === 0) {
  //     reset();
  //   }
  // }, [listToSort]);

  const handleTie = useCallback(() => {
    const isMobile = window.matchMedia(`(max-width: ${token('breakpoints.sm')})`).matches;
    if (!noTieMode) {
      toast?.({
        meta: { backgroundImage: getAssetUrl('/assets/bg.webp') },
        description: TieToastContent,
        duration: 1000,
        placement: isMobile ? 'top' : undefined
      });
      tie();
    } else {
      toast?.({ description: t('toast.tie_not_allowed'), type: 'error' });
    }
  }, [toast, tie, noTieMode, t]);

  useEffect(() => {
    const handleKeystroke = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!state || state.status === 'end') return;
      switch (e.key) {
        case 'ArrowLeft':
          left();
          e.preventDefault();
          break;
        case 'ArrowRight':
          right();
          e.preventDefault();
          break;
        case 'ArrowDown':
          handleTie();
          e.preventDefault();
          break;
        case 'ArrowUp':
          undo();
          e.preventDefault();
          break;
      }
    };
    document.addEventListener('keydown', handleKeystroke);

    return () => {
      document.removeEventListener('keydown', handleKeystroke);
    };
  }, [left, right, handleTie, undo, state]);

  return {
    seiyuu: seiyuu ?? false,
    setSeiyuu,
    noTieMode: noTieMode ?? false,
    setNoTieMode,
    init,
    left,
    right,
    state,
    comparisonsCount,
    isEstimatedCount,
    maxComparisons,
    tie: handleTie,
    undo,
    progress,
    isEnded,
    filters: isValidFilter(filters) ? filters : null,
    setFilters,
    listToSort,
    updateList,
    resultContext,
    listCount: listToSort.length,
    clear,
    loadResumeState,
    getSnapshot,
    loadState,
    globalRanking,
    topLimit,
    setTopLimit,
    extendTop
  };
};
