import school from '../../data/school.json';
import series from '../../data/series.json';
import units from '../../data/units.json';
import type { FilterType } from '~/components/sorter/CharacterFilters';

const KEYS = ['series', 'school', 'units'] as const;

export const hasPresetFilter = (params: URLSearchParams): boolean =>
  KEYS.some((key) => params.has(key));

export const readPresetFilter = (params: URLSearchParams): Required<FilterType> => ({
  series: params.getAll('series').filter((name) => name in series),
  school: params.getAll('school').filter((name) => name in school),
  units: params.getAll('units').filter((id) => units.some((unit) => unit.id === id))
});
