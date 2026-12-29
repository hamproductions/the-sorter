import { describe, expect, it, vi } from 'vitest';
import { render } from '../../__test__/utils';
import { Page } from '../songs/+Page';
import songs from '../../../data/song-info.json';

vi.mock('~/components/sorter/Heardle', () => ({
  Heardle: () => null,
  preloadAudioBlob: () => {}
}));

describe('song quiz', () => {
  it('starts with every song again, also with those missed last time', async () => {
    const ids = songs.slice(0, 6).map(({ id }) => id);
    localStorage.setItem('heardle-mode', 'true');
    localStorage.setItem('heardle-failed-songs', JSON.stringify([ids[0]]));
    localStorage.setItem(
      'song-filters',
      JSON.stringify({
        series: [],
        artists: [],
        types: [],
        characters: [],
        discographies: [],
        songs: ids.map(Number),
        years: []
      })
    );
    const [{ findByText }, user] = await render(<Page />);
    await user.click(await findByText('Start', {}, { timeout: 5000 }));
    await findByText('Tie');
    expect(await findByText(/^6 /)).toBeInTheDocument();
  });
});
