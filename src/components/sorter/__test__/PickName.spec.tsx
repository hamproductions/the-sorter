import { describe, expect, it, vi } from 'vitest';
import { CharacterCard } from '../CharacterCard';
import { HasuSongCard } from '../HasuSongCard';
import { NextPair } from '../PickName';
import { SongCard } from '../SongCard';
import { render } from '~/__test__/utils';
import type { Character } from '~/types';
import type { HasuSong, Song } from '~/types/songs';
import characters from '../../../../data/character-info.json';
import hasuSongs from '../../../../data/hasu-songs.json';
import songs from '../../../../data/song-info.json';

const character = characters[0] as unknown as Character;
const song = songs[0] as unknown as Song;
const hasuSong = hasuSongs.data[0] as unknown as HasuSong;

describe('cards to pick from', () => {
  it.each([
    [
      'character',
      (onClick?: () => void) => (
        <CharacterCard character={character} isSeiyuu={false} onClick={onClick} />
      )
    ],
    ['song', (onClick?: () => void) => <SongCard song={song} onClick={onClick} />],
    [
      'Hasunosora song',
      (onClick?: () => void) => <HasuSongCard song={hasuSong} onClick={onClick} />
    ]
  ])('a %s can be picked with the keyboard, once per press', async (_kind, card) => {
    const pick = vi.fn();
    const [{ getByRole }, user] = await render(card(pick));
    const button = getByRole('button', { name: /^Pick ./ });
    button.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(pick).toHaveBeenCalledTimes(2);
    await user.click(button);
    expect(pick).toHaveBeenCalledTimes(3);
  });

  it('a card that cannot be picked has no button', async () => {
    const [{ queryByRole }] = await render(<SongCard song={song} />);
    expect(queryByRole('button', { name: /^Pick/ })).toBeNull();
  });

  it('the quiz does not give the name away', async () => {
    const [{ queryByRole, queryByText }] = await render(
      <SongCard
        song={song}
        heardleMode
        isRevealed={false}
        songInventory={[song]}
        onClick={() => {}}
        onGuess={() => {}}
        onPass={() => {}}
        onNoAudio={() => {}}
      />
    );
    expect(queryByRole('button', { name: /^Pick/ })).toBeNull();
    expect(queryByText(song.name)).toBeNull();
  });

  it('says the next two', async () => {
    const [{ getByText }] = await render(<NextPair left="Honoka" right="Kotori" />);
    expect(getByText('Honoka or Kotori')).toHaveAttribute('role', 'status');
  });
});
