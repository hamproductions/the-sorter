const OWN_KEYS = new Set([
  'auto-saved-results',
  'color-mode',
  'comparisons-count',
  'dd-mode',
  'existing',
  'filters',
  'hasu-song-filters',
  'i18nextLng',
  'quota-session',
  'results-display-order',
  'seiyuu-mode',
  'shared',
  'song-filters',
  'use-abbreviations'
]);
const OWN_PREFIXES = [
  'global-ranking-',
  'hasu-songs-',
  'heardle-',
  'perf-songs-',
  'personal-sync:the-sorter',
  'saved-sort-states',
  'songs-',
  'setlist-',
  'sort-log',
  'sort-state',
  'sort-timing'
];

/** Other apps on hamproductions.github.io keep their data in the same localStorage. */
export const isOwnKey = (key: string) =>
  OWN_KEYS.has(key) || OWN_PREFIXES.some((prefix) => key.startsWith(prefix));
