import { appStorage } from '~/utils/storage';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { preload } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FaShare } from 'react-icons/fa6';
import { isEqual } from 'lodash-es';
import { ComparisonInfo } from '../../components/sorter/ComparisonInfo';
import { SortTimer } from '../../components/sorter/SortTimer';
import { KeyboardShortcuts } from '../../components/sorter/KeyboardShortcuts';
import series from '../../../data/series-info.json';
import { Button } from '../../components/ui/styled/button';
import { Kbd } from '../../components/ui/styled/kbd';
import { Progress } from '../../components/ui/progress';
import { Switch } from '../../components/ui/switch';
import { Text } from '../../components/ui/styled/text';
import { useClipboard } from '~/hooks/useClipboard';
import { useHydrated } from '~/hooks/useHydrated';
import { getCurrentItem, getSortItems } from '../../utils/sort';
import { getNextItems } from '~/utils/preloading';
import { LoadingCharacterFilters } from '~/components/sorter/LoadingCharacterFilters';
import { Metadata } from '~/components/layout/Metadata';
import { useFilterNameLookup } from '~/hooks/useFilterNameLookup';
import { describeFilter } from '~/utils/filter-summary';
import type { RankingFilter } from '~/types/global-ranking';
import { GlobalRankingSection } from '~/components/results/GlobalRankingSection';
import { GlobalRankingToggle } from '~/components/results/GlobalRankingToggle';
import { Box, HStack, Stack, Wrap } from 'styled-system/jsx';
import { SongCard } from '~/components/sorter/SongCard';
import { LeavingFocus } from '~/components/sorter/FocusHandOver';
import { NextPair } from '~/components/sorter/PickName';
import { useSongsSortData } from '~/hooks/useSongsSortData';
import { useHeardleState } from '~/hooks/useHeardleState';
import { useSortSaves } from '~/hooks/useSortSaves';
import { SongResultsView } from '~/components/results/songs/SongResultsView';
import { HeardleStats } from '~/components/sorter/HeardleStats';
import { preloadAudioBlob } from '~/components/sorter/Heardle';
import { useSongData } from '~/hooks/useSongData';
import { useArtistsData } from '~/hooks/useArtistsData';
import { isValidSongFilter } from '~/utils/song-filter';
import {
  addSongPerformanceParams,
  addSongPresetParams,
  getAllCommaSeparated,
  getSongPerformanceParams,
  serializeData
} from '~/utils/share';
import { getSongName } from '~/utils/names';
import type { Song } from '~/types/songs';
import type { PerformanceSortMeta } from '~/types/performance-sort';
import type { Performance, PerformanceSetlist } from '~/types/setlist-prediction';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { buildPerformanceSortSelection } from '~/utils/performance-sort';
import { usePerformanceSortMeta } from '~/hooks/usePerformanceSortMeta';
import { getSavedPerformanceMeta } from '~/utils/save-state';
import type { SongFilterType } from '~/components/sorter/SongFilters';
import { ExportCurrentSessionButton } from '~/components/dialog/ExportCurrentSessionButton';

const ConfirmMidSortDialog = lazy(() =>
  import('../../components/dialog/ConfirmDialog').then((m) => ({
    default: m.ConfirmMidSortDialog
  }))
);

const ConfirmEndedDialog = lazy(() =>
  import('../../components/dialog/ConfirmDialog').then((m) => ({
    default: m.ConfirmEndedDialog
  }))
);

const ConfirmNewSessionDialog = lazy(() =>
  import('../../components/dialog/ConfirmDialog').then((m) => ({
    default: m.ConfirmNewSessionDialog
  }))
);

const SongFilters = lazy(() =>
  import('../../components/sorter/SongFilters').then((m) => ({
    default: m.SongFilters
  }))
);

const SortingPreviewDialog = lazy(() =>
  import('../../components/sorter/SortingPreviewDialog').then((m) => ({
    default: m.SortingPreviewDialog
  }))
);

const PerformancePickerForSortDialog = lazy(() =>
  import('../../components/sorter/PerformancePickerForSortDialog').then((m) => ({
    default: m.PerformancePickerForSortDialog
  }))
);

const SaveStateDialog = lazy(() =>
  import('../../components/dialog/SaveStateDialog').then((m) => ({
    default: m.SaveStateDialog
  }))
);

const SavedStatesListDialog = lazy(() =>
  import('../../components/dialog/SavedStatesListDialog').then((m) => ({
    default: m.SavedStatesListDialog
  }))
);

export function Page() {
  const isClient = useHydrated();
  const songs = useSongData();
  const artists = useArtistsData();
  const { copyText } = useClipboard();
  const { t, i18n } = useTranslation();

  // Heardle state management
  const {
    isSongRevealed,
    isSongFailed,
    getAttemptCount,
    getGuessHistory,
    getAudioDuration,
    makeGuess,
    passGuess,
    autoReveal,
    clearAllHeardleState,
    failedSongIds,
    guessResults,
    maxAttempts
  } = useHeardleState();

  // Performance mode state
  const [performanceMeta, setPerformanceMeta] =
    useLocalStorage<PerformanceSortMeta>('perf-songs-meta');
  const [performanceSongIds, setPerformanceSongIds] = useLocalStorage<string[]>('perf-songs-ids');
  const [showPerformancePicker, setShowPerformancePicker] = useState(false);
  const resolvedPerformanceMeta = usePerformanceSortMeta(performanceMeta);

  useEffect(() => {
    if (resolvedPerformanceMeta && resolvedPerformanceMeta !== performanceMeta) {
      setPerformanceMeta(resolvedPerformanceMeta);
    }
  }, [resolvedPerformanceMeta, performanceMeta, setPerformanceMeta]);

  const isPerformanceMode = !!(performanceSongIds && performanceSongIds.length > 0);

  const disableShortcutsRef = useRef(false);
  const {
    noTieMode,
    setNoTieMode,
    heardleMode,
    setHeardleMode,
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
    songFilters,
    setSongFilters,
    listToSort,
    listCount,
    clear,
    isEnded,
    getSnapshot,
    loadState,
    globalRanking,
    timing,
    timingStats,
    getElapsedMs,
    addNewSongs,
    newSongCount
  } = useSongsSortData(failedSongIds.size > 0 ? failedSongIds : undefined, {
    disableShortcutsRef,
    performanceSongIds: isPerformanceMode ? performanceSongIds : undefined,
    performanceIds: isPerformanceMode ? performanceMeta?.performanceIds : undefined,
    storagePrefix: isPerformanceMode ? 'perf-songs' : undefined
  });
  const sortCount = state ? getSortItems(state).length : listCount;
  const [pendingSave, setPendingSave] = useState<Parameters<typeof loadState>[0]>();
  useEffect(() => {
    if (!pendingSave) return;
    loadState(pendingSave);
    setPendingSave(undefined);
  }, [pendingSave, loadState, isPerformanceMode]);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showLoadDialog, setShowLoadDialog] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState<{
    type: 'mid-sort' | 'ended' | 'preview' | 'new-session';
    action: 'reset' | 'clear';
  }>();

  useEffect(() => {
    if (state) return;
    let cancelled = false;
    const params = new URLSearchParams(location.search);
    if (params.get('heardle') === 'true' && !heardleMode) setHeardleMode(true);
    if (params.get('noTie') === 'true' && !noTieMode) setNoTieMode(true);
    const performanceParams = getSongPerformanceParams(params);
    if (performanceParams) {
      const restoreLegacySongParams = () => {
        if (!performanceParams.songIds?.length) return;
        setPerformanceSongIds(performanceParams.songIds);
        setPerformanceMeta(performanceParams.meta);
      };

      if (performanceParams.performanceIds.length > 0) {
        Promise.all([
          import('../../../data/performance-info.json'),
          import('../../../data/performance-setlists.json')
        ])
          .then(([performanceData, setlistsData]) => {
            if (cancelled) return undefined;
            const setlists = setlistsData.default as unknown as Record<string, PerformanceSetlist>;
            const setlistsByPerformanceId = new Map(
              performanceParams.performanceIds.flatMap((id) => {
                const setlist = setlists[id];
                return setlist ? ([[id, setlist]] as const) : [];
              })
            );
            const selection = buildPerformanceSortSelection(
              performanceParams.performanceIds,
              performanceData.default as unknown as Performance[],
              setlistsByPerformanceId,
              songs
            );
            if (selection) {
              setPerformanceSongIds(selection.songIds);
              setPerformanceMeta(selection.meta);
            } else {
              restoreLegacySongParams();
            }
            return undefined;
          })
          .catch(restoreLegacySongParams);
      } else {
        restoreLegacySongParams();
      }
    }
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line exhaustive-deps
  }, []);

  useEffect(() => {
    if (state && state.status !== 'end') {
      const params = new URLSearchParams(location.search);
      const hasFilterParams =
        params.has('series') ||
        params.has('artists') ||
        params.has('types') ||
        params.has('characters') ||
        params.has('characters') ||
        params.has('discographies') ||
        params.has('songs');

      if (hasFilterParams) {
        const newFilters = {
          series: getAllCommaSeparated(params, 'series'),
          artists: getAllCommaSeparated(params, 'artists'),
          types: getAllCommaSeparated(params, 'types') as ('group' | 'solo' | 'unit')[],
          characters: getAllCommaSeparated(params, 'characters').map(Number),
          discographies: getAllCommaSeparated(params, 'discographies').map(Number),
          songs: getAllCommaSeparated(params, 'songs').map(Number),
          years: getAllCommaSeparated(params, 'years').map(Number)
        };

        // Only show dialog if the filters are actually different
        // And if we haven't already shown the dialog (to prevent infinite loop)
        const isDialogAlreadyShown =
          showConfirmDialog?.type === 'new-session' && showConfirmDialog?.action === 'reset';

        if (!isEqual(newFilters, songFilters) && !isDialogAlreadyShown) {
          setShowConfirmDialog({
            type: 'new-session',
            action: 'reset'
          });
        }
      }
    }
  }, [songFilters, state, showConfirmDialog]);

  const { left: leftItem, right: rightItem } =
    (state && getCurrentItem(state)) || ({} as { left: string[]; right: string[] });

  // Fall back to full songs array so failed heardle songs still render for the current comparison
  const currentLeft =
    leftItem &&
    (listToSort.find((l) => l.id === leftItem[0]) ?? songs.find((l) => l.id === leftItem[0]));
  const artistLeft =
    currentLeft?.artists
      .map((i) => artists.find((a) => a.id === i.id))
      .filter((i) => i !== undefined) ?? [];
  const currentRight =
    rightItem &&
    (listToSort.find((l) => l.id === rightItem[0]) ?? songs.find((l) => l.id === rightItem[0]));
  const artistRight =
    currentRight?.artists
      .map((i) => artists.find((a) => a.id === i.id))
      .filter((i) => i !== undefined) ?? [];

  // Heardle mode state for current comparison — failed songs are also treated as revealed
  const isLeftRevealed = currentLeft
    ? isSongRevealed(currentLeft.id) || isSongFailed(currentLeft.id)
    : false;
  const isRightRevealed = currentRight
    ? isSongRevealed(currentRight.id) || isSongFailed(currentRight.id)
    : false;
  const isLeftFailed = currentLeft ? isSongFailed(currentLeft.id) : false;
  const isRightFailed = currentRight ? isSongFailed(currentRight.id) : false;
  const eitherFailed = heardleMode && (isLeftFailed || isRightFailed);
  const bothRevealed = !heardleMode || (isLeftRevealed && isRightRevealed && !eitherFailed);
  disableShortcutsRef.current = heardleMode && !bothRevealed;
  // In the quiz the names would give the answer away
  const nameOf = (song?: Song) =>
    song && !isEnded && bothRevealed
      ? getSongName(song.name, song.englishName, i18n.language)
      : undefined;

  // Auto-skip future comparisons involving previously-failed songs
  const prevCompRef = useRef<string | null>(null);

  // Refs for focusing heardle inputs
  const leftInputRef = useRef<HTMLInputElement | null>(null);
  const rightInputRef = useRef<HTMLInputElement | null>(null);
  const continueRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!currentLeft || !currentRight || !heardleMode) return;
    if (!state || state.status === 'end') return;

    const compKey = `${currentLeft.id}-${currentRight.id}`;
    if (compKey === prevCompRef.current) return; // Same comparison — don't auto-skip
    prevCompRef.current = compKey;

    const lf = isSongFailed(currentLeft.id);
    const rf = isSongFailed(currentRight.id);
    if (lf && rf) tie();
    else if (lf) right();
    else if (rf) left();
  }, [currentLeft, currentRight, isSongFailed, heardleMode, state, left, right, tie]);

  // Auto-focus heardle inputs on new pair or after left reveal
  useEffect(() => {
    if (!heardleMode) return;
    if (!isLeftRevealed) {
      leftInputRef.current?.focus();
    } else if (!isRightRevealed) {
      rightInputRef.current?.focus();
    }
  }, [heardleMode, currentLeft?.id, currentRight?.id, isLeftRevealed, isRightRevealed]);

  useEffect(() => {
    if (eitherFailed && isLeftRevealed && isRightRevealed) {
      requestAnimationFrame(() => continueRef.current?.focus());
    }
  }, [eitherFailed, isLeftRevealed, isRightRevealed]);

  // Get failed songs for results display
  const failedSongsForResults = useMemo(() => {
    return songs.filter((s) => failedSongIds.has(s.id));
  }, [songs, failedSongIds]);

  // Heardle handlers for left song
  const handleLeftGuess = useCallback(
    (guessedId: string) => {
      if (currentLeft) {
        makeGuess(currentLeft.id, guessedId);
      }
    },
    [currentLeft, makeGuess]
  );

  const handleLeftPass = useCallback(() => {
    if (currentLeft) {
      passGuess(currentLeft.id);
    }
  }, [currentLeft, passGuess]);

  const handleLeftNoAudio = useCallback(() => {
    if (currentLeft) {
      autoReveal(currentLeft.id);
    }
  }, [currentLeft, autoReveal]);

  // Heardle handlers for right song
  const handleRightGuess = useCallback(
    (guessedId: string) => {
      if (currentRight) {
        makeGuess(currentRight.id, guessedId);
      }
    },
    [currentRight, makeGuess]
  );

  const handleRightPass = useCallback(() => {
    if (currentRight) {
      passGuess(currentRight.id);
    }
  }, [currentRight, passGuess]);

  const handleRightNoAudio = useCallback(() => {
    if (currentRight) {
      autoReveal(currentRight.id);
    }
  }, [currentRight, autoReveal]);

  // const titlePrefix = getFilterTitle(filters, data, i18n.language) ?? t('defaultTitlePrefix');
  const title = t('title', {
    titlePrefix: t('songs')
  });

  const shareUrl = async () => {
    if (!songFilters || !isValidSongFilter(songFilters)) return;
    const params = addSongPresetParams(new URLSearchParams(), songFilters);
    addSongPerformanceParams(params, performanceMeta);
    if (heardleMode) params.append('heardle', 'true');
    if (noTieMode) params.append('noTie', 'true');
    const url = `${location.origin}${location.pathname}?${params.toString()}`;
    await copyText(url, 'toast.url_copied');
  };

  const shareResultsUrl = async () => {
    if (!songFilters || !state?.arr) return;
    const params = addSongPresetParams(new URLSearchParams(), songFilters);
    addSongPerformanceParams(params, performanceMeta);
    const url = serializeData({
      results: state.arr,
      guessResults: heardleMode ? guessResults : undefined,
      performanceMeta: isPerformanceMode ? performanceMeta : undefined
    }).then((data) => {
      params.append('data', data);
      return `${location.origin}${import.meta.env.PUBLIC_ENV__BASE_URL ?? ''}/songs/share?${params.toString()}`;
    });
    await copyText(url, 'toast.url_copied');
  };

  // Preload Assets
  useEffect(() => {
    if (!state) return;
    const nextItems = getNextItems(state);
    for (const item of nextItems) {
      const song = listToSort.find((l) => l.id === item);
      if (!song) continue;
      if (heardleMode) {
        if (song.wikiAudioUrl) {
          preloadAudioBlob(song.wikiAudioUrl);
        }
      } else {
        const url =
          song.musicVideo &&
          `https://www.youtube-nocookie.com/embed/${song.musicVideo.videoId}/?start=${song.musicVideo.videoOffset}&html5=1`;
        if (url) preload(url, { as: 'document' });
      }
    }
  }, [state, listToSort, heardleMode]);

  const isSorting = !!state;

  // Songs missed in the last quiz are left out of the list until they are forgotten, so the start waits for that.
  const [isStartPending, setIsStartPending] = useState(false);
  useEffect(() => {
    if (!isStartPending || failedSongIds.size > 0) return;
    setIsStartPending(false);
    init();
  }, [isStartPending, failedSongIds, init]);
  const startFresh = () => {
    clearAllHeardleState();
    prevCompRef.current = null;
    setIsStartPending(true);
  };

  const handleStart = () => {
    if (isSorting) {
      setShowConfirmDialog({
        type: state.status === 'end' ? 'ended' : 'mid-sort',
        action: 'reset'
      });
    } else {
      startFresh();
    }
  };

  const handleClear = () => {
    if (isSorting) {
      setShowConfirmDialog({
        type: state.status === 'end' ? 'ended' : 'mid-sort',
        action: 'clear'
      });
    } else {
      // Reset Heardle session state when clearing
      clearAllHeardleState();
      prevCompRef.current = null;
      clear();
    }
  };

  const handleSelectPerformance = (songIds: string[], meta: PerformanceSortMeta) => {
    setPerformanceSongIds(songIds);
    setPerformanceMeta(meta);
  };

  const clearPerformanceMode = () => {
    setPerformanceMeta(undefined);
    setPerformanceSongIds(undefined);
    // Clear performance sort state from localStorage
    const keys = Array.from({ length: appStorage.length }, (_, index) => appStorage.key(index));
    for (const key of keys) {
      if (key?.startsWith('perf-songs-')) appStorage.removeItem(key);
    }
  };

  const defaultSaveName = `${t('songs')} - ${new Date().toLocaleDateString()}`;

  const filterNames = useFilterNameLookup();
  const getFilterSummary = () =>
    describeFilter('song', songFilters as RankingFilter | undefined, i18n.language, t, filterNames);

  const {
    saves,
    saveCurrent,
    getCurrentSave,
    overwrite,
    loadById,
    remove: removeSave
  } = useSortSaves({
    sorterType: 'songs',
    getSnapshot,
    loadState: setPendingSave,
    itemCount: sortCount,
    progress,
    isEnded: isEnded && !pendingSave,
    filterSummary: getFilterSummary(),
    metadata: {
      performanceMeta: isPerformanceMode ? resolvedPerformanceMeta : undefined,
      songFilters: songFilters ?? undefined
    },
    onApply: (saved) => {
      const context = saved.state.context ?? saved.log?.context;
      const meta = getSavedPerformanceMeta(saved);
      const ids = new Set(
        meta?.setlistOrder.map((entry) => (typeof entry === 'string' ? entry : entry.songId))
      );
      setPerformanceMeta(meta);
      setPerformanceSongIds(
        meta ? (ids.size ? [...ids] : getSortItems(saved.state).map(String)) : undefined
      );
      setSongFilters(context ? (context.filter as SongFilterType | null) : saved.songFilters);
      setHeardleMode(context?.mode === 'heardle');
    }
  });

  return (
    <>
      <Metadata title={title} helmet />
      <Stack alignItems="center" w="full">
        <Text fontSize="3xl" fontWeight="bold" textAlign="center">
          {title}
        </Text>
        <Text textAlign="center">{t('description')}</Text>
        {!isSorting && (
          <>
            <Suspense fallback={<LoadingCharacterFilters />}>
              {!isClient ? (
                <LoadingCharacterFilters />
              ) : (
                <SongFilters
                  filters={songFilters}
                  setFilters={setSongFilters}
                  performanceMeta={performanceMeta}
                  onOpenPerformancePicker={() => setShowPerformancePicker(true)}
                  onClearPerformance={clearPerformanceMode}
                />
              )}
            </Suspense>
            <Wrap>
              <Switch
                checked={noTieMode}
                disabled={isSorting}
                onCheckedChange={(e) => setNoTieMode(e.checked)}
              >
                {t('settings.no_tie_mode')}
              </Switch>
              <Switch
                checked={heardleMode}
                disabled={isSorting}
                onCheckedChange={(e) => setHeardleMode(e.checked)}
              >
                {t('settings.heardle_mode')}
              </Switch>
            </Wrap>
          </>
        )}
        <Wrap justifyContent="center" alignItems="center">
          <Text fontSize="sm" fontWeight="bold">
            {t('settings.song_sort_count', { count: sortCount })}
          </Text>
          <Button
            size="sm"
            variant="outline"
            disabled={listCount === 0}
            onClick={() => setShowConfirmDialog({ type: 'preview', action: 'reset' })}
          >
            {t('sort.preview')}
          </Button>
        </Wrap>
        <Wrap justifyContent="center">
          <Button onClick={() => void shareUrl()} variant="subtle">
            <FaShare /> {t('settings.share')}
          </Button>
          {!isSorting && saves.length > 0 && (
            <Button variant="outline" onClick={() => setShowLoadDialog(true)}>
              {t('sort.load_save')}
            </Button>
          )}
          <Button
            variant="solid"
            onClick={() => handleStart()}
            disabled={!isSorting && listCount < 2}
          >
            {!isSorting ? t('sort.start') : t('sort.start_over')}
          </Button>
          {isSorting && (
            <Button variant="outline" onClick={() => setShowSaveDialog(true)}>
              {t('sort.save')}
            </Button>
          )}
          {isSorting && <ExportCurrentSessionButton getCurrentSave={getCurrentSave} />}
          {isSorting && (
            <Button variant="subtle" onClick={() => handleClear()}>
              {state?.status !== 'end' ? t('sort.stop') : t('sort.new_settings')}
            </Button>
          )}
          {isEnded && !heardleMode && newSongCount > 0 && (
            <Button variant="outline" onClick={addNewSongs}>
              {t('sort.add_new_songs', { count: newSongCount })}
            </Button>
          )}
        </Wrap>
        {isPerformanceMode && resolvedPerformanceMeta && (
          <Stack gap="1" alignItems="center">
            <Text fontWeight="bold">
              {resolvedPerformanceMeta.selectionLabel ?? resolvedPerformanceMeta.tourName}
            </Text>
            <Text fontSize="sm">
              {[resolvedPerformanceMeta.date, resolvedPerformanceMeta.venue]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Stack>
        )}
        <NextPair left={nameOf(currentLeft)} right={nameOf(currentRight)} />
        {state && (
          <Stack alignItems="center" w="full">
            {state.status !== 'end' && (
              <Stack w="full" minH={{ base: '100vh', md: 'auto' }} p="4">
                <LeavingFocus />
                <Stack flex="1" alignItems="center" w="full">
                  {currentLeft && currentRight && (
                    <HStack
                      flex={1}
                      flexDirection={{ base: 'column', sm: 'row' }}
                      justifyContent="stretch"
                      alignItems="stretch"
                      width="full"
                    >
                      <Stack flex="1" alignItems="center" w="full">
                        <SongCard
                          onClick={bothRevealed ? () => left() : undefined}
                          song={currentLeft}
                          performanceEntries={
                            isPerformanceMode ? resolvedPerformanceMeta?.setlistOrder : undefined
                          }
                          artists={artistLeft}
                          heardleMode={heardleMode}
                          isRevealed={isLeftRevealed}
                          isFailed={isLeftFailed}
                          songInventory={listToSort}
                          attempts={getAttemptCount(currentLeft.id)}
                          maxAttempts={maxAttempts}
                          guessHistory={getGuessHistory(currentLeft.id)}
                          audioDuration={getAudioDuration(getAttemptCount(currentLeft.id))}
                          onGuess={handleLeftGuess}
                          onPass={handleLeftPass}
                          onNoAudio={handleLeftNoAudio}
                          heardleInputRef={leftInputRef}
                          guessResult={guessResults[currentLeft.id]}
                          flex={1}
                        />
                        <Box hideBelow="sm">
                          <Kbd>←</Kbd>
                        </Box>
                      </Stack>
                      <Stack flex="1" alignItems="center" w="full">
                        <SongCard
                          onClick={bothRevealed ? () => right() : undefined}
                          song={currentRight}
                          performanceEntries={
                            isPerformanceMode ? resolvedPerformanceMeta?.setlistOrder : undefined
                          }
                          artists={artistRight}
                          heardleMode={heardleMode}
                          isRevealed={isRightRevealed}
                          isFailed={isRightFailed}
                          songInventory={listToSort}
                          attempts={getAttemptCount(currentRight.id)}
                          maxAttempts={maxAttempts}
                          guessHistory={getGuessHistory(currentRight.id)}
                          audioDuration={getAudioDuration(getAttemptCount(currentRight.id))}
                          onGuess={handleRightGuess}
                          onPass={handleRightPass}
                          onNoAudio={handleRightNoAudio}
                          heardleInputRef={rightInputRef}
                          guessResult={guessResults[currentRight.id]}
                          flex={1}
                        />
                        <Box hideBelow="sm">
                          <Kbd>→</Kbd>
                        </Box>
                      </Stack>
                    </HStack>
                  )}
                  {/* Show message when ranking is disabled in Heardle mode */}
                  {heardleMode && !bothRevealed && !eitherFailed && (
                    <Text color="fg.muted" fontSize="sm" textAlign="center">
                      {t('heardle.guess_both_songs')}
                    </Text>
                  )}
                  {eitherFailed && (
                    <Text color="red.500" fontSize="sm" fontWeight="bold" textAlign="center">
                      {isLeftFailed && isRightFailed
                        ? t('heardle.both_failed')
                        : t('heardle.song_failed')}
                    </Text>
                  )}
                  <HStack justifyContent="center" w="full">
                    {eitherFailed ? (
                      <Button
                        ref={continueRef}
                        size={{ base: '2xl', md: 'lg' }}
                        variant="solid"
                        onClick={() => {
                          if (isLeftFailed && isRightFailed) tie();
                          else if (isLeftFailed) right();
                          else left();
                        }}
                        flex={{ base: 1, md: 'unset' }}
                      >
                        {t('heardle.continue')}
                      </Button>
                    ) : (
                      <Button
                        size={{ base: '2xl', md: 'lg' }}
                        onClick={() => tie()}
                        disabled={noTieMode || !bothRevealed}
                        flex={{ base: 1, md: 'unset' }}
                      >
                        {t('sort.tie')}
                      </Button>
                    )}
                    <Button
                      size={{ base: '2xl', md: 'lg' }}
                      variant="subtle"
                      onClick={() => undo()}
                      flex={{ base: 1, md: 'unset' }}
                    >
                      {t('sort.undo')}
                    </Button>
                  </HStack>
                  <KeyboardShortcuts noTieMode={noTieMode} />
                </Stack>
                <ComparisonInfo
                  comparisonsCount={comparisonsCount}
                  isEstimatedCount={isEstimatedCount}
                  maxComparisons={maxComparisons}
                />
                <SortTimer active={!!timing} getElapsedMs={getElapsedMs} frozen={isEnded} />
                <Progress
                  translations={{ value: (details) => `${details.percent}%` }}
                  value={progress}
                  min={0}
                  max={1}
                  defaultValue={0}
                />
                {globalRanking.isAvailable && (
                  <GlobalRankingToggle
                    contribute={globalRanking.contribute}
                    setContribute={globalRanking.setContribute}
                    status={globalRanking.status}
                  />
                )}
              </Stack>
            )}
            {heardleMode && state.status !== 'end' && (
              <HeardleStats
                guessResults={guessResults}
                songs={[...listToSort, ...failedSongsForResults]}
                lang={i18n.language}
                maxAttempts={maxAttempts}
              />
            )}
            {state.arr && isEnded && (
              <Suspense>
                <SongResultsView
                  songsData={songs}
                  timingStats={timingStats}
                  performanceMeta={
                    isPerformanceMode && performanceMeta ? performanceMeta : undefined
                  }
                  failedSongs={heardleMode ? failedSongsForResults : undefined}
                  guessResults={heardleMode ? guessResults : undefined}
                  maxAttempts={heardleMode ? maxAttempts : undefined}
                  onShareResults={() => void shareResultsUrl()}
                  w="full"
                  order={state.arr}
                />
              </Suspense>
            )}
            {state.arr && isEnded && (
              <GlobalRankingSection globalRanking={globalRanking} ranking={state.arr} />
            )}
          </Stack>
        )}
      </Stack>
      <Suspense>
        <ConfirmEndedDialog
          open={showConfirmDialog?.type === 'ended'}
          lazyMount
          unmountOnExit
          onConfirm={() => {
            if (showConfirmDialog?.action === 'clear') {
              clearAllHeardleState();
              prevCompRef.current = null;
              clear();
            } else {
              startFresh();
            }
            setShowConfirmDialog(undefined);
          }}
          onOpenChange={({ open }) => {
            if (!open) {
              setShowConfirmDialog(undefined);
            }
          }}
        />
        <ConfirmNewSessionDialog
          open={showConfirmDialog?.type === 'new-session'}
          lazyMount
          unmountOnExit
          onConfirm={() => {
            // User chose to accept the new link (reset current session and use new params)
            clearAllHeardleState();
            prevCompRef.current = null;
            clear();
            // We need to parse URL params and set them as filters
            const params = new URLSearchParams(location.search);
            const newFilters = {
              series: getAllCommaSeparated(params, 'series'),
              artists: getAllCommaSeparated(params, 'artists'),
              types: getAllCommaSeparated(params, 'types') as ('group' | 'solo' | 'unit')[],
              characters: getAllCommaSeparated(params, 'characters').map(Number),
              discographies: getAllCommaSeparated(params, 'discographies').map(Number),
              songs: getAllCommaSeparated(params, 'songs').map(Number),
              years: getAllCommaSeparated(params, 'years').map(Number)
            };
            setSongFilters(newFilters);
            setShowConfirmDialog(undefined);
          }}
          onOpenChange={({ open }) => {
            if (!open) {
              // User dismissed/cancelled (keep current session, remove URL params)
              const url = new URL(window.location.href);
              url.search = '';
              window.history.replaceState({}, '', url.toString());
              setShowConfirmDialog(undefined);
            }
          }}
        />
        <SortingPreviewDialog
          open={showConfirmDialog?.type === 'preview'}
          lazyMount
          unmountOnExit
          items={listToSort}
          getItemName={(item) =>
            getSongName((item as Song).name, (item as Song).englishName, i18n.language)
          }
          getItemColor={(item) => {
            const song = item as Song;
            const seriesId = song.seriesIds?.[0];
            const seriesInfo = series.find(
              (s: { id: string | number; color: string }) => s.id == seriesId
            );
            return seriesInfo?.color;
          }}
          onOpenChange={({ open }) => {
            if (!open) {
              setShowConfirmDialog(undefined);
            }
          }}
        />
        <ConfirmMidSortDialog
          open={showConfirmDialog?.type === 'mid-sort'}
          lazyMount
          unmountOnExit
          onConfirm={() => {
            if (showConfirmDialog?.action === 'clear') {
              clearAllHeardleState();
              prevCompRef.current = null;
              clear();
            } else {
              startFresh();
            }
            setShowConfirmDialog(undefined);
          }}
          onOpenChange={({ open }) => {
            if (!open) {
              setShowConfirmDialog(undefined);
            }
          }}
        />
        <PerformancePickerForSortDialog
          open={showPerformancePicker}
          onOpenChange={({ open }) => setShowPerformancePicker(open)}
          onSelectPerformance={handleSelectPerformance}
        />
        <SaveStateDialog
          open={showSaveDialog}
          lazyMount
          unmountOnExit
          defaultName={defaultSaveName}
          onSave={(name) => {
            if (saveCurrent(name)) setShowSaveDialog(false);
          }}
          existingSaves={saves}
          onOverwrite={(id) => {
            if (overwrite(id)) setShowSaveDialog(false);
          }}
          onOpenChange={({ open }) => {
            if (!open) setShowSaveDialog(false);
          }}
        />
        <SavedStatesListDialog
          open={showLoadDialog}
          lazyMount
          unmountOnExit
          saves={saves}
          onLoad={(id) => {
            if (loadById(id)) setShowLoadDialog(false);
          }}
          onDelete={(id) => removeSave(id)}
          onOpenChange={({ open }) => {
            if (!open) setShowLoadDialog(false);
          }}
        />
      </Suspense>
    </>
  );
}
