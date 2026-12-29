import { useTranslation } from 'react-i18next';
import { Text } from '../ui/text';
import type { StackProps } from 'styled-system/jsx';
import { Center, Box, HStack, Stack } from 'styled-system/jsx';
import { token } from 'styled-system/tokens';
import type { Artist, Song } from '~/types/songs';
import { getSongColor } from '~/utils/song';
import { getArtistName, getSongName } from '~/utils/names';
import { useArtistsData } from '~/hooks/useArtistsData';
import { Heardle } from './Heardle';
import type { GuessResult } from '~/hooks/useHeardleState';
import type { SetlistOrderEntry } from '~/types/performance-sort';
import { PickName } from './PickName';
import { SongPerformanceContext } from './SongPerformanceContext';
import { getPerformanceDisplayPerformers } from '~/utils/performance-sort';

function formatArtistsWithVariants(
  songArtists: Song['artists'],
  artistsData: Artist[],
  lang: string
): string {
  const grouped = new Map<string, { artist: Artist; variants: (string | null)[] }>();

  for (const sa of songArtists) {
    const artist = artistsData.find((a) => a.id === sa.id);
    if (!artist) continue;

    const existing = grouped.get(sa.id);
    if (existing) {
      existing.variants.push(sa.variant);
    } else {
      grouped.set(sa.id, { artist, variants: [sa.variant] });
    }
  }

  return Array.from(grouped.values())
    .map(({ artist, variants }) => {
      const name = getArtistName(artist.name, lang);
      const nonNullVariants = variants.filter((v): v is string => v !== null);
      if (nonNullVariants.length > 0) {
        return `${name} (${nonNullVariants.join('/')})`;
      }
      return name;
    })
    .join(', ');
}

function MiniGuessIndicator({ result, maxAttempts }: { result: GuessResult; maxAttempts: number }) {
  return (
    <HStack gap="1">
      {Array.from({ length: maxAttempts }).map((_, i) => {
        const historyItem = result.guessHistory[i];
        const isCorrectSlot = i === result.attempts - 1 && result.result === 'correct';
        let bg = 'transparent';
        let border = `2px solid ${token('colors.border.default')}`;
        if (isCorrectSlot) {
          bg = '#16a34a';
          border = '2px solid #16a34a';
        } else if (historyItem === 'wrong') {
          bg = token('colors.red.9');
          border = `2px solid ${token('colors.red.9')}`;
        } else if (historyItem === 'pass') {
          bg = '#d97706';
          border = '2px solid #d97706';
        }
        return (
          <Box
            key={i}
            style={{ backgroundColor: bg, border }}
            borderRadius="full"
            w="8px"
            h="8px"
          />
        );
      })}
    </HStack>
  );
}

export interface SongCardProps extends StackProps {
  song?: Song;
  artists?: Artist[];
  heardleMode?: boolean;
  isRevealed?: boolean;
  isFailed?: boolean;
  songInventory?: Song[];
  attempts?: number;
  maxAttempts?: number;
  guessHistory?: ('wrong' | 'pass')[];
  audioDuration?: number;
  onGuess?: (guessedSongId: string) => void;
  onPass?: () => void;
  onNoAudio?: () => void;
  heardleInputRef?: React.RefObject<HTMLInputElement | null>;
  guessResult?: GuessResult;
  performanceEntries?: SetlistOrderEntry[];
}

export function SongCard({
  song,
  artists: _artists,
  heardleMode,
  isRevealed,
  isFailed,
  songInventory,
  attempts = 0,
  maxAttempts = 5,
  guessHistory = [],
  audioDuration = 1,
  onGuess,
  onPass,
  onNoAudio,
  heardleInputRef,
  guessResult,
  performanceEntries,
  ...rest
}: SongCardProps) {
  const { t, i18n } = useTranslation();
  const artistsData = useArtistsData();

  const lang = i18n.language;

  if (!song) return null;

  // Determine if we should show Heardle or revealed content
  const showHeardle = heardleMode && !isRevealed && songInventory && onGuess && onPass && onNoAudio;
  const showInfo = !heardleMode || isRevealed;
  const hasLineupChange = performanceEntries?.some(
    (entry) =>
      entry.songId === song.id && getPerformanceDisplayPerformers(song, entry.performers).length > 0
  );

  return (
    <Stack
      style={{
        ['--color' as 'color']: getSongColor(song) ?? undefined,
        borderColor: isFailed && heardleMode ? 'var(--colors-red-300)' : undefined,
        borderWidth: isFailed && heardleMode ? '2px' : undefined
      }}
      position="relative"
      gap={1}
      alignItems="center"
      rounded="l1"
      w="full"
      p={2}
      py={4}
      backgroundColor={{ base: 'bg.default', _hover: 'bg.muted' }}
      shadow="md"
      transition="background-color"
      {...rest}
    >
      {isFailed && heardleMode && (
        <Box
          zIndex={1}
          position="absolute"
          top="2"
          right="2"
          borderRadius="md"
          py="1"
          px="2"
          color="white"
          fontSize="xs"
          fontWeight="bold"
          bg="red.500"
        >
          {t('heardle.failed_badge', { defaultValue: 'FAILED' })}
        </Box>
      )}
      {heardleMode &&
        isRevealed &&
        !isFailed &&
        guessResult &&
        guessResult.result !== 'no-audio' && (
          <Box zIndex={1} position="absolute" top="2" right="2">
            <MiniGuessIndicator result={guessResult} maxAttempts={maxAttempts} />
          </Box>
        )}
      {/* <SchoolBadge character={character} locale={lang} /> */}
      {showHeardle && (
        <Stack flex={1} justifyContent="center" alignItems="center" w="full">
          <Heardle
            song={song}
            songInventory={songInventory}
            attempts={attempts}
            maxAttempts={maxAttempts}
            guessHistory={guessHistory}
            audioDuration={audioDuration}
            onGuess={onGuess}
            onPass={onPass}
            onNoAudio={onNoAudio}
            inputRef={heardleInputRef}
          />
        </Stack>
      )}
      {!showHeardle && (
        <Stack
          position="relative"
          flex={1}
          alignItems="center"
          w="full"
          minH="240px"
          overflow="hidden"
        >
          <Center position="absolute" flex={1} w="full" h="full" overflow="hidden">
            <Center w="full" maxW="full" h="full">
              {showInfo && song.musicVideo && (
                <iframe
                  style={{ maxWidth: '100%' }}
                  height="240"
                  src={`https://www.youtube-nocookie.com/embed/${song.musicVideo.videoId}/?start=${song.musicVideo.videoOffset}&html5=1`}
                  title="YouTube video player"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  // oxlint-disable-next-line iframe-missing-sandbox shut up linter
                  sandbox="allow-scripts allow-same-origin"
                  allowFullScreen
                ></iframe>
              )}
            </Center>
          </Center>
        </Stack>
      )}
      <Stack gap={0} alignItems="center">
        <PickName
          name={showInfo && getSongName(song.name, song.englishName, lang)}
          canPick={!!showInfo && !!rest.onClick}
        />
        {showInfo && lang === 'en' && song.englishName && (
          <Text color="fg.muted" fontSize="xs">
            {song.name}
          </Text>
        )}
        <Text fontSize="sm" textAlign="center">
          {showInfo && hasLineupChange && `${t('performance.original_recording')}: `}
          {showInfo && formatArtistsWithVariants(song.artists, artistsData, lang)}
        </Text>
        {showInfo && performanceEntries && (
          <SongPerformanceContext song={song} entries={performanceEntries} />
        )}
        {heardleMode && isRevealed && !song.wikiAudioUrl && (
          <Text mt={1} color="fg.muted" fontSize="xs">
            {t('heardle.no_audio_badge', { defaultValue: 'No audio available' })}
          </Text>
        )}
      </Stack>
    </Stack>
  );
}
