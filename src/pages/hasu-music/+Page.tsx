import { Suspense, lazy, useEffect, useState } from 'react';
import { preload } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FaShare } from 'react-icons/fa6';
import { ComparisonInfo } from '../../components/sorter/ComparisonInfo';
import { KeyboardShortcuts } from '../../components/sorter/KeyboardShortcuts';
import { Progress } from '../../components/ui/progress';
import { Button } from '../../components/ui/styled/button';
import { Kbd } from '../../components/ui/styled/kbd';
import { Text } from '../../components/ui/styled/text';
import { Switch } from '../../components/ui/switch';
import { useClipboard } from '~/hooks/useClipboard';
import { useHydrated } from '~/hooks/useHydrated';
import { getCurrentItem, getSortItems } from '../../utils/sort';
import { getUnrankedTopItems } from '../../utils/top-sort';
import { TopLimitSelect, TopSortSummary } from '~/components/sorter/TopSortControls';
import { Box, HStack, Stack, Wrap } from 'styled-system/jsx';
import { Metadata } from '~/components/layout/Metadata';
import { HasuSongResultsView } from '~/components/results/songs/HasuSongResultsView';
import { LoadingCharacterFilters } from '~/components/sorter/LoadingCharacterFilters';
import { useHasuSongData } from '~/hooks/useHasuSongData';
import { useHasuSongsSortData } from '~/hooks/useHasuSongsSortData';
import { useSortSaves } from '~/hooks/useSortSaves';
import { getPicUrl } from '~/utils/assets';
import { getNextItems } from '~/utils/preloading';
import { HasuSongCard } from '~/components/sorter/HasuSongCard';
import { isValidSongFilter } from '~/utils/hasu-song-filter';
import type { HasuSongFilterType } from '~/components/sorter/HasuSongFilters';
import { addHasuSongPresetParams } from '~/utils/share';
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

const HasuSongFilters = lazy(() =>
  import('../../components/sorter/HasuSongFilters').then((m) => ({
    default: m.HasuSongFilters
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
  const songs = useHasuSongData();
  const { copyText } = useClipboard();
  const { t, i18n: _i18n } = useTranslation();
  const {
    noTieMode,
    setNoTieMode,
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
    topLimit,
    setTopLimit,
    extendTop
  } = useHasuSongsSortData();
  const sortCount = state ? getSortItems(state).length : listCount;
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showLoadDialog, setShowLoadDialog] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState<{
    type: 'mid-sort' | 'ended' | 'new-session';
    action: 'reset' | 'clear';
  }>();

  useEffect(() => {
    if (state && state.status !== 'end') {
      const params = new URLSearchParams(location.search);
      const hasFilterParams =
        params.has('generations') || params.has('units') || params.has('types');
      if (hasFilterParams) {
        setShowConfirmDialog({
          type: 'new-session',
          action: 'reset'
        });
      }
    }
  }, [state]);

  const { left: leftItem, right: rightItem } =
    (state && getCurrentItem(state)) || ({} as { left: string[]; right: string[] });

  const currentLeft =
    leftItem &&
    (listToSort.find((l) => l.id === leftItem[0]) ?? songs.find((l) => l.id === leftItem[0]));
  const currentRight =
    rightItem &&
    (listToSort.find((l) => l.id === rightItem[0]) ?? songs.find((l) => l.id === rightItem[0]));

  // const titlePrefix = getFilterTitle(filters, data, i18n.language) ?? t('defaultTitlePrefix');
  const title = t('title', {
    titlePrefix: t('hasu-songs')
  });

  const shareUrl = async () => {
    if (!songFilters || !isValidSongFilter(songFilters)) return;
    const params = addHasuSongPresetParams(new URLSearchParams(), songFilters);
    const url = `${location.origin}${location.pathname}?${params.toString()}`;
    await copyText(url, 'toast.url_copied');
  };

  // Preload Assets
  useEffect(() => {
    if (!state) return;
    const nextItems = getNextItems(state);
    for (const item of nextItems) {
      const url = getPicUrl(`${item}`, 'thumbnail');
      if (url) preload(url, { as: 'image' });
    }
  }, [state]);

  const isSorting = !!state;

  const handleStart = () => {
    if (isSorting) {
      setShowConfirmDialog({
        type: state.status === 'end' ? 'ended' : 'mid-sort',
        action: 'reset'
      });
    } else {
      init();
    }
  };

  const handleClear = () => {
    if (isSorting) {
      setShowConfirmDialog({
        type: state.status === 'end' ? 'ended' : 'mid-sort',
        action: 'clear'
      });
    } else {
      clear();
    }
  };

  const defaultSaveName = `${t('hasu-songs')} - ${new Date().toLocaleDateString()}`;

  const getFilterSummary = () => {
    if (!songFilters) return undefined;
    const parts: string[] = [];
    if (songFilters.generations?.length)
      parts.push(
        t('dialog.saved_states.filter_summary.generations', {
          count: songFilters.generations.length
        })
      );
    if (songFilters.units?.length)
      parts.push(
        t('dialog.saved_states.filter_summary.units', { count: songFilters.units.length })
      );
    if (songFilters.types?.length)
      parts.push(
        t('dialog.saved_states.filter_summary.types', { count: songFilters.types.length })
      );
    return parts.length > 0 ? parts.join(', ') : undefined;
  };

  const {
    saves,
    saveCurrent,
    getCurrentSave,
    overwrite,
    loadById,
    remove: removeSave
  } = useSortSaves({
    sorterType: 'hasu-songs',
    getSnapshot,
    loadState,
    itemCount: sortCount,
    progress,
    isEnded,
    filterSummary: getFilterSummary()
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
                <HasuSongFilters filters={songFilters} setFilters={setSongFilters} />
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
            </Wrap>
            <TopLimitSelect value={topLimit} onChange={setTopLimit} itemCount={listCount} />
          </>
        )}
        <Text fontSize="sm" fontWeight="bold">
          {t('settings.song_sort_count', { count: sortCount })}
        </Text>
        <Wrap justifyContent="center">
          <Button onClick={() => void shareUrl()} variant="subtle">
            <FaShare /> {t('settings.share')}
          </Button>
          {!isSorting && saves.length > 0 && (
            <Button variant="outline" onClick={() => setShowLoadDialog(true)}>
              {t('sort.load_save')}
            </Button>
          )}
          <Button variant="solid" onClick={() => handleStart()}>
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
        </Wrap>
        {state && (
          <Stack alignItems="center" w="full">
            {state.status !== 'end' && (
              <Stack w="full" h={{ base: '100vh', md: 'auto' }} p="4">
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
                        <HasuSongCard onClick={() => left()} song={currentLeft} flex={1} />
                        <Box hideBelow="sm">
                          <Kbd>←</Kbd>
                        </Box>
                      </Stack>
                      <Stack flex="1" alignItems="center" w="full">
                        <HasuSongCard onClick={() => right()} song={currentRight} flex={1} />
                        <Box hideBelow="sm">
                          <Kbd>→</Kbd>
                        </Box>
                      </Stack>
                    </HStack>
                  )}
                  <HStack justifyContent="center" w="full">
                    <Button
                      size={{ base: '2xl', md: 'lg' }}
                      onClick={() => tie()}
                      disabled={noTieMode}
                      flex={{ base: 1, md: 'unset' }}
                    >
                      {t('sort.tie')}
                    </Button>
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
                <Progress
                  translations={{ value: (details) => `${details.percent}%` }}
                  value={progress}
                  min={0}
                  max={1}
                  defaultValue={0}
                />
              </Stack>
            )}
            {state.top && isEnded && (
              <TopSortSummary
                limit={state.top.limit}
                unrankedCount={getUnrankedTopItems(state).length}
                onExtend={extendTop}
              />
            )}
            {state.arr && isEnded && (
              <Suspense>
                <HasuSongResultsView songsData={songs} w="full" order={state.arr} />
              </Suspense>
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
              clear();
            } else {
              init();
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
            clear();
            // We need to parse URL params and set them as filters
            const params = new URLSearchParams(location.search);
            const newFilters = {
              generations: params.getAll('generations'),
              units: params.getAll('units'),
              types: params.getAll('types') as HasuSongFilterType['types']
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
        <ConfirmMidSortDialog
          open={showConfirmDialog?.type === 'mid-sort'}
          lazyMount
          unmountOnExit
          onConfirm={() => {
            if (showConfirmDialog?.action === 'clear') {
              clear();
            } else {
              init();
            }
            setShowConfirmDialog(undefined);
          }}
          onOpenChange={({ open }) => {
            if (!open) {
              setShowConfirmDialog(undefined);
            }
          }}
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
