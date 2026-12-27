import i18n from '~/i18n';
import type { Json } from '~/lib/personal-sync';
import {
  entryCollection,
  groupCollection,
  listCollection,
  valueOf,
  whole,
  type TextStorage
} from '~/lib/personal-sync/stored';
import type { SavedSortState } from '~/types/save-state';
import {
  autoSaveName,
  CURRENT_SESSION_PREFIXES,
  getSortSaveIdentity,
  readCurrentSession,
  SAVED_STATES_KEY,
  toSavedSortStates
} from '~/utils/save-state';
import { appStorage, flushAppStorage } from '~/utils/storage';

const storage: TextStorage = {
  keys: () =>
    Array.from({ length: appStorage.length }, (_, index) => appStorage.key(index)).filter(
      (key) => key !== null
    ),
  get: (key) => appStorage.getItem(key),
  set(key, text) {
    if (text === null) appStorage.removeItem(key);
    else appStorage.setItem(key, text);
    window.dispatchEvent(new CustomEvent('sorter-storage', { detail: { key, value: text } }));
  },
  settled: flushAppStorage
};

/** Names under which "Clear data" removes them too, also in versions without the sync. */
const mark = (name: string) => `${SAVED_STATES_KEY}-synced-${name}`;

const RECORDS = new Set([
  'auto-saved-results',
  'dd-mode',
  'heardle-current-guesses',
  'heardle-failed-songs',
  'heardle-guess-results',
  'heardle-mode',
  'heardle-revealed-songs',
  'results-display-order',
  'setlist-prediction-drafts-v1',
  'setlist-predictions-v1',
  'setlist-save-slots-v1'
]);

/** What a sorter shows depends on these as much as on its picks, so they travel together. */
const SESSION_ENTRIES: Record<string, string[]> = {
  '': ['filters', 'seiyuu-mode'],
  'songs-': ['song-filters'],
  'perf-songs-': ['perf-songs-meta', 'perf-songs-ids'],
  'hasu-songs-': ['hasu-song-filters']
};
const SESSION_TITLES: Record<string, string> = {
  characters: 'Current character sort',
  songs: 'Current song sort',
  'perf-songs': 'Current sort of a live',
  'hasu-songs': 'Current Hasunosora sort'
};
const idOf = (prefix: string) => prefix.slice(0, -1) || 'characters';
const prefixOf = (id: string) => (id === 'characters' ? '' : `${id}-`);

const readSaves = () => {
  try {
    return toSavedSortStates(JSON.parse(storage.get(SAVED_STATES_KEY) ?? '[]'));
  } catch {
    return [];
  }
};

const sessionOf = (id: string, entries: Json) => {
  const getItem = (key: string) => {
    const value = valueOf(entries, key);
    return value === undefined ? null : JSON.stringify(value);
  };
  return readCurrentSession({ getItem }, prefixOf(id), (sorterType, _isCompleted, details) =>
    autoSaveName(i18n.t, sorterType, details.itemCount, details.filterSummary)
  );
};

/** A sort that has to make room for another device's sort goes to the saved sessions. */
const keepAside = (session: SavedSortState | undefined, winner: SavedSortState | undefined) => {
  if (!session || session.isCompleted || session.comparisonsCount <= 1) return;
  if (session.log && session.log.sessionId === winner?.log?.sessionId) return;
  const saves = readSaves();
  const identity = getSortSaveIdentity(session);
  if (saves.some((save) => getSortSaveIdentity(save) === identity)) return;
  storage.set(SAVED_STATES_KEY, JSON.stringify([session, ...saves]));
};

const farther = (id: string) => (base: Json, mine: Json, theirs: Json) => {
  const [here, there] = [sessionOf(id, mine), sessionOf(id, theirs)];
  const difference = (there?.comparisonsCount ?? 0) - (here?.comparisonsCount ?? 0);
  const winner = difference === 0 ? whole(base, mine, theirs) : difference > 0 ? theirs : mine;
  if (winner === mine) keepAside(there, here);
  else keepAside(here, there);
  return winner;
};

const isNewer = (left: Json, right: Json) =>
  (right as SavedSortState).date.localeCompare((left as SavedSortState).date);

export const collections = {
  saves: listCollection({
    key: SAVED_STATES_KEY,
    mark: mark('saves'),
    live: true,
    storage,
    order: isNewer,
    rule: (path) => (path.length === 0 ? whole : undefined),
    title: (save) => (save as SavedSortState).name
  }),
  sessions: groupCollection({
    mark: mark('sessions'),
    live: true,
    storage,
    groups: Object.fromEntries(
      CURRENT_SESSION_PREFIXES.map(({ prefix }) => [
        idOf(prefix),
        {
          first: `${prefix}sort-state`,
          others: [
            `${prefix}comparisons-count`,
            `${prefix}sort-log`,
            `${prefix}sort-timing`,
            ...SESSION_ENTRIES[prefix]
          ],
          local: [`${prefix}sort-state-history`]
        }
      ])
    ),
    rule: farther,
    title: (id) => SESSION_TITLES[id]
  }),
  records: entryCollection({
    mark: mark('records'),
    live: true,
    storage,
    includes: (key) => RECORDS.has(key),
    titles: {
      'setlist-predictions-v1': 'Setlist predictions',
      'heardle-guess-results': 'Quiz results'
    },
    rules: {
      'auto-saved-results': () => 'set',
      'heardle-failed-songs': () => 'set',
      'heardle-revealed-songs': () => 'set',
      'results-display-order': () => whole
    }
  })
};
