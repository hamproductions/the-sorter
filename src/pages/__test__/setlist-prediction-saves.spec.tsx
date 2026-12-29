import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPerformance, SetlistPrediction } from '~/types/setlist-prediction';
import { appStorage } from '~/utils/storage';
import { usePredictionStorage } from '~/hooks/setlist-prediction/usePredictionStorage';
import { Page } from '../setlist-prediction/builder/+Page';

type NewOptions = { performanceId?: string; customPerformance?: CustomPerformance };
const page = vi.hoisted(() => ({
  addSong: (_songId: string, _title: string) => {},
  createNew: (_options: NewOptions) => {},
  load: (_prediction: SetlistPrediction) => {},
  remove: (_id: string) => {},
  offered: [] as SetlistPrediction[]
}));

vi.mock('~/components/layout/Metadata', () => ({ Metadata: () => null }));
vi.mock('~/hooks/useSongData', () => ({ useSongData: () => [] }));
vi.mock('~/hooks/setlist-prediction/usePerformanceData', () => ({
  usePerformance: () => undefined
}));
vi.mock('~/components/setlist-prediction/builder/SetlistEditorPanel', () => ({
  SetlistEditorPanel: () => null
}));
vi.mock('~/components/setlist-prediction/builder/BuilderActionsPanel', () => ({
  BuilderActionsPanel: () => null
}));
vi.mock('~/components/setlist-prediction/builder/ImportDialog', () => ({
  ImportDialog: () => null
}));
vi.mock('~/components/setlist-prediction/builder/PerformancePickerDialog', () => ({
  PerformancePickerDialog: () => null
}));
vi.mock('~/components/setlist-prediction/builder/SongSearchPanel', () => ({
  SongSearchPanel: ({ onAddSong }: { onAddSong: typeof page.addSong }) => {
    page.addSong = onAddSong;
    return null;
  }
}));
vi.mock('~/components/setlist-prediction/builder/NewPredictionDialog', () => ({
  NewPredictionDialog: ({ onCreateNew }: { onCreateNew: typeof page.createNew }) => {
    page.createNew = onCreateNew;
    return null;
  }
}));
vi.mock('~/components/setlist-prediction/builder/LoadPredictionDialog', () => ({
  LoadPredictionDialog: ({
    onSelectLoadPrediction,
    onDeletePrediction
  }: {
    onSelectLoadPrediction: typeof page.load;
    onDeletePrediction: typeof page.remove;
  }) => {
    page.load = onSelectLoadPrediction;
    page.remove = onDeletePrediction;
    page.offered = usePredictionStorage().predictions;
    return null;
  }
}));

const saved = () =>
  Object.values(
    JSON.parse(appStorage.getItem('setlist-predictions-v1') ?? '{}') as Record<
      string,
      SetlistPrediction
    >
  );
const songsOf = (prediction: SetlistPrediction) =>
  prediction.setlist.items.map((item) => ('songId' in item ? item.songId : item.type)).join(',');
const summary = () =>
  saved()
    .map(
      (prediction) =>
        `${prediction.performanceId ?? prediction.customPerformance?.name}: ${songsOf(prediction)}`
    )
    .sort();
const add = (songId: string) => act(async () => page.addSong(songId, ''));
const stored = (id: string, performanceId: string, songs: string[]): SetlistPrediction => ({
  id,
  performanceId,
  name: `Prediction ${performanceId}`,
  setlist: {
    id: `setlist-${id}`,
    performanceId,
    items: songs.map((songId, position) => ({
      id: `${id}-${position}`,
      type: 'song',
      songId,
      position
    })),
    sections: []
  },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z'
});
const open = async (performance: string, ...predictions: SetlistPrediction[]) => {
  appStorage.setItem(
    'setlist-predictions-v1',
    JSON.stringify(Object.fromEntries(predictions.map((prediction) => [prediction.id, prediction])))
  );
  // The test setup puts a plain address in place of the page's location.
  Object.assign(window, {
    location: new URL(`http://localhost/setlist-prediction/builder?performance=${performance}`)
  });
  await act(async () => void render(<Page />));
};

describe('setlist builder', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('leaves what is saved untouched when it is only opened', async () => {
    const before = [stored('a', 'A', ['1', '2', '3']), stored('b', 'B', ['7'])];
    await open('A', ...before);
    expect(saved()).toEqual(before);
  });

  it.each([
    ['another concert', { performanceId: 'B' }, 'B: 9'],
    ['the same concert', { performanceId: 'A' }, 'A: 9'],
    ['a concert of your own', { customPerformance: { name: 'Mine' } }, 'Mine: 9']
  ])('"New" for %s keeps the prediction that was open', async (_label, options, added) => {
    await open('A', stored('a', 'A', ['1', '2', '3']));
    await act(async () => page.createNew(options));
    await add('9');
    expect(summary()).toEqual(['A: 1,2,3', added].sort());
  });

  it('"New" also keeps a prediction that was started in this visit', async () => {
    await open('A');
    await add('1');
    await act(async () => page.createNew({ performanceId: 'B' }));
    await add('9');
    expect(summary()).toEqual(['A: 1', 'B: 9']);
  });

  it('"Load" moves nothing to another concert', async () => {
    const before = [stored('a', 'A', ['1', '2', '3']), stored('b', 'B', ['7', '8'])];
    await open('A', ...before);
    await act(async () => page.load(page.offered.find((prediction) => prediction.id === 'b')!));
    expect(summary()).toEqual(['A: 1,2,3', 'B: 7,8']);
    await add('9');
    expect(summary()).toEqual(['A: 1,2,3', 'B: 7,8,9']);
  });

  it('"Load" offers what was changed in this visit', async () => {
    await open('A', stored('a', 'A', ['1']), stored('b', 'B', ['7']));
    await add('2');
    await act(async () => page.load(page.offered.find((prediction) => prediction.id === 'b')!));
    await act(async () => page.load(page.offered.find((prediction) => prediction.id === 'a')!));
    await add('3');
    expect(summary()).toEqual(['A: 1,2,3', 'B: 7']);
  });

  it('a prediction started in this visit stays deleted', async () => {
    await open('A');
    await add('1');
    await act(async () => page.remove(saved()[0].id));
    await add('2');
    expect(summary()).toEqual([]);
  });
});
