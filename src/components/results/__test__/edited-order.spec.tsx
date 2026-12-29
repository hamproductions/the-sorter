import { describe, expect, it } from 'vitest';
import { ResultsView } from '../ResultsView';
import { render } from '~/__test__/utils';
import type { Character } from '~/types';
import { getFullName } from '~/utils/character';
import characters from '../../../../data/character-info.json';

const data = (characters as unknown as Character[]).slice(0, 4);
const [first, second, third, last] = data.map(({ id }) => id);

describe('a ranking changed by hand', () => {
  it.each([
    ['with a tie, which leaves an empty place behind', [[first, second], [], [third], [last]]],
    ['without a tie', [[first], [second], [third], [last]]]
  ])('stays changed %s', async (_label, order) => {
    const edited = [[last], ...order.filter((group) => group.length > 0 && !group.includes(last))];
    localStorage.setItem('results-display-order', JSON.stringify(edited));
    const [{ findAllByText, container }] = await render(
      <ResultsView charactersData={data} isSeiyuu={false} order={order} />
    );
    const names = data.map((character) => getFullName(character, 'en'));
    await findAllByText(names[3]);
    const text = container.textContent ?? '';
    const places = names.map((name) => text.indexOf(name));
    expect(Math.min(...places)).toBe(places[3]);
  });
});
