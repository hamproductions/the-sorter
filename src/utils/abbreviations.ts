import { toHiragana } from 'wanakana';
import songData from '../../data/song-abbreviations.json';
import englishSongData from '../../data/song-abbreviations-en.json';
import eventData from '../../data/event-abbreviations.json';
import { getNameAbbreviation } from './name-abbreviations';
import { shortPerformanceLabel } from './performance-label';

export { getNameAbbreviation, nameKey } from './name-abbreviations';

export interface EventAbbreviation {
  name: string;
  ja: string;
  en: string;
  aliases: string[];
}

const songs = songData as Record<string, string[]>;
const englishSongs = englishSongData as Record<string, string>;
const events = eventData as Record<string, EventAbbreviation>;

const eventsByName = new Map<string, EventAbbreviation | null>();
for (const event of Object.values(events)) {
  eventsByName.set(event.name, eventsByName.has(event.name) ? null : event);
}

export const getSongAliases = (id: string | number, englishName?: string) => {
  const aliases = songs[id] ?? [];
  const english = englishSongs[id];
  return !english || english === englishName || aliases.includes(english)
    ? aliases
    : [...aliases, english];
};

const japanese = /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u;

export const getSongAbbreviation = (
  id: string | number,
  name: string,
  locale: string | undefined
) => {
  const alias = locale === 'en' ? englishSongs[id] : songs[id]?.[0];
  if (!alias || alias === name) return undefined;
  const isRomanization = locale === 'en' && japanese.test(name) && !japanese.test(alias);
  return isRomanization || alias.length < name.length ? alias : undefined;
};

export const getEventAbbreviation = (tourName: string, locale: string | undefined) => {
  const alias = eventsByName.get(tourName)?.[locale === 'en' ? 'en' : 'ja'];
  return alias && alias.length < tourName.length ? alias : undefined;
};

export const foldText = (text: string) =>
  toHiragana(text.normalize('NFKC').toLowerCase(), {
    passRomaji: true,
    convertLongVowelMark: false
  }).replace(/[^\p{L}\p{N}]/gu, '');

export const getPerformanceAbbreviation = (label: string, locale: string | undefined) =>
  shortPerformanceLabel(label, locale === 'en' ? 'en' : 'ja', (name) =>
    getNameAbbreviation(name, locale)
  );

export const abbreviatePerformanceTitle = (
  label: string,
  tourName: string,
  locale: string | undefined
) => {
  const eventName = getEventAbbreviation(tourName, locale) ?? tourName;
  const prefix = `${tourName} - `;
  if (!label.startsWith(prefix)) return label.replace(tourName, eventName);
  const [, leg, count = ''] = label.slice(prefix.length).match(/^(.*?)( \(\d+ performances\))?$/)!;
  return `${eventName} ${getPerformanceAbbreviation(leg, locale)}${count}`;
};

export const getAliasScore = (aliases: string[], query: string) => {
  const q = foldText(query);
  if (!q) return 0;
  return Math.max(
    0,
    ...aliases.map((alias) => {
      const text = foldText(alias);
      if (text === q) return 98;
      if (text.startsWith(q)) return 88;
      return text.includes(q) ? 78 : 0;
    })
  );
};

export const matchesEventAlias = (eventId: string | undefined, query: string) => {
  const event = eventId ? events[eventId] : undefined;
  return !!event && getAliasScore([event.ja, event.en, ...event.aliases], query) > 0;
};
