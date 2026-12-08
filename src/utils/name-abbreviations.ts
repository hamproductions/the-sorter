import nameData from '../../data/name-abbreviations.json';
import schools from '../../data/school.json';
import series from '../../data/series.json';
import units from '../../data/units.json';

const names = nameData as Record<string, { ja: string; en?: string }>;

export const nameKey = (name: string) => name.normalize('NFKC').replace(/\s/g, '');
const namesByKey = new Map(Object.entries(names).map(([name, short]) => [nameKey(name), short]));

for (const [name, english] of [
  ...Object.entries(series),
  ...Object.entries(schools),
  ...units.map((unit) => [unit.name, unit.englishName])
]) {
  const short = name ? namesByKey.get(nameKey(name)) : undefined;
  if (short && english && !namesByKey.has(nameKey(english))) {
    namesByKey.set(nameKey(english), short);
  }
}

export const getNameAbbreviation = (
  name: string,
  locale: string | undefined
): string | undefined => {
  const short = namesByKey.get(nameKey(name))?.[locale === 'en' ? 'en' : 'ja'];
  const members = name.split('、');
  if (short || members.length < 2) return short || undefined;
  const shortMembers = members.map((member) => getNameAbbreviation(member, locale));
  if (!shortMembers.some(Boolean)) return undefined;
  return members
    .map((member, index) => shortMembers[index] ?? member)
    .join(locale === 'en' ? ', ' : '、');
};
