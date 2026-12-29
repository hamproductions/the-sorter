import { describe, expect, it } from 'vitest';
import { generateShareUrl, parseShareUrl } from '../compression';
import type { SetlistPrediction } from '~/types/setlist-prediction';

const prediction: SetlistPrediction = {
  id: 'prediction',
  performanceId: '830',
  name: 'New Year',
  setlist: {
    id: 'setlist',
    performanceId: '830',
    items: [
      { id: '1', type: 'song', songId: '12', position: 0 },
      { id: '2', type: 'mc', title: 'MC', position: 1 },
      {
        id: '3',
        type: 'song',
        songId: '',
        isCustomSong: true,
        customSongName: 'Snow halation',
        position: 2
      }
    ],
    sections: []
  },
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z'
};

describe('share link of a prediction', () => {
  it('stays inside the folder the site lives in', () => {
    const { origin, pathname } = new URL(
      generateShareUrl(prediction, 'https://example.github.io/the-sorter')
    );
    expect(origin + pathname).toBe('https://example.github.io/the-sorter/setlist-prediction/view');
  });

  it('brings every item along, also a song that was typed in', () => {
    const shared = parseShareUrl(
      generateShareUrl(prediction, 'https://example.github.io/the-sorter')
    );
    expect(shared.setlist.items).toMatchObject([
      { type: 'song', songId: '12' },
      { type: 'mc', title: 'MC' },
      { type: 'song', songId: '', customSongName: 'Snow halation' }
    ]);
  });
});
